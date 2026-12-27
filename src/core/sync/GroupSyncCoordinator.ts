import * as Crypto from "expo-crypto";
import { GroupFileRepository } from "@/core/database/repositories/GroupFileRepository";
import { GroupRepository } from "@/core/database/repositories/GroupRepository";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import {
  createEnvelope,
  type PulseEnvelope,
} from "@/core/networking/protocol/envelope";
import { isAudioFile, isImageFile } from "@/core/networking/protocol/files";
import {
  buildCanonicalGroupEventSignString,
  buildCanonicalGroupMessageSignString,
  groupEventPayloadSchema,
  groupInvitePayloadSchema,
  groupInviteResponsePayloadSchema,
  groupMessageAckPayloadSchema,
  groupMessagePayloadSchema,
  groupReadReceiptPayloadSchema,
  groupStateSyncPayloadSchema,
  groupSyncRequestPayloadSchema,
  groupSyncResponsePayloadSchema,
  packGroupSyncMessageBatches,
  type GroupInvitePayload,
  type GroupMessageAckPayload,
  type GroupMessagePayload,
  type GroupStateSyncPayload,
  type GroupSyncRequestPayload,
  type GroupSyncResponsePayload,
  type SignedGroupEvent,
} from "@/core/networking/protocol/groups";
import { useAppStore } from "@/core/state/appStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useGroupStore } from "@/core/state/groupStore";
import { useNotificationStore } from "@/core/state/notificationStore";
import { useTypingStore } from "@/core/state/typingStore";
import type {
  GroupInvitePolicy,
  GroupMemberRecord,
  GroupRecord,
  GroupRole,
} from "@/core/types/models";
import NativePulseApisModule from "../../../modules/native-pulse-apis/src/NativePulseApisModule";
import {
  getEffectiveRole,
  GroupMessagingService,
  toGroupMemberSnapshot,
  toGroupMetadataSnapshot,
} from "./GroupMessagingService";

const SYNC_COOLDOWN_MS = 2_000;
const GOSSIP_DEBOUNCE_MS = 750;

class GroupSyncCoordinatorImpl {
  private started = false;
  private unsubEnvelope: (() => void) | null = null;
  private unsubReady: (() => void) | null = null;
  private lastSyncAt = new Map<string, number>();
  private gossipTimers = new Map<string, ReturnType<typeof setTimeout>>();

  start(): void {
    if (this.started) return;
    this.started = true;

    this.unsubEnvelope = NetworkingCoordinator.onApplicationEnvelope(
      (_endpointId, envelope) => {
        void this.handleEnvelope(envelope);
      }
    );

    this.unsubReady = NetworkingCoordinator.onPeerSessionReady((peerUserId) => {
      void this.onPeerConnected(peerUserId);
    });

    void useGroupStore.getState().refreshAll();
  }

  stop(): void {
    this.unsubEnvelope?.();
    this.unsubReady?.();
    this.unsubEnvelope = null;
    this.unsubReady = null;
    for (const timer of this.gossipTimers.values()) {
      clearTimeout(timer);
    }
    this.gossipTimers.clear();
    this.started = false;
  }

  async syncGroupWithConnectedPeers(groupId: string): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    const members = await GroupRepository.getActiveMembers(groupId);
    const userIdToEndpoint = useConnectionStore.getState().userIdToEndpoint;

    for (const member of members) {
      if (member.userId === selfId || member.keyMismatchWarning) continue;
      if (!userIdToEndpoint[member.userId]) continue;
      if (!NetworkingCoordinator.peerSupportsFeature(member.userId, "GROUP_CHAT_V1")) {
        continue;
      }
      await this.sendSyncRequest(groupId, member.userId, true);
    }
  }

  private scheduleGossipCatchup(groupId: string, excludePeerId: string): void {
    const existing = this.gossipTimers.get(groupId);
    if (existing) clearTimeout(existing);

    const timer = setTimeout(() => {
      this.gossipTimers.delete(groupId);
      void (async () => {
        const selfId = useAppStore.getState().profile?.id;
        if (!selfId) return;
        const members = await GroupRepository.getActiveMembers(groupId);
        const userIdToEndpoint = useConnectionStore.getState().userIdToEndpoint;
        for (const member of members) {
          if (member.userId === selfId || member.userId === excludePeerId) continue;
          if (!userIdToEndpoint[member.userId]) continue;
          if (
            !NetworkingCoordinator.peerSupportsFeature(
              member.userId,
              "GROUP_CHAT_V1"
            )
          ) {
            continue;
          }
          await this.sendSyncRequest(groupId, member.userId, false);
        }
      })();
    }, GOSSIP_DEBOUNCE_MS);

    this.gossipTimers.set(groupId, timer);
  }

  private async onPeerConnected(peerUserId: string): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;
    if (!NetworkingCoordinator.peerSupportsFeature(peerUserId, "GROUP_CHAT_V1")) {
      return;
    }

    // 1. Flush queued offline invites targeting this peer
    const queuedInvites = await GroupRepository.getPendingInvitesForPeer(peerUserId);
    for (const group of queuedInvites) {
      await this.sendGroupInvite(group, peerUserId, selfId);
    }

    // 2. Flush pending leave tombstones so offline departures propagate safely
    const leftGroups = await GroupRepository.getGroupsByStatus(["LEFT"]);
    for (const group of leftGroups) {
      const peerMember = await GroupRepository.getMember(group.id, peerUserId);
      if (!peerMember || peerMember.state !== "ACTIVE") continue;
      const selfMember = await GroupRepository.getMember(group.id, selfId);
      if (!selfMember) continue;
      const events = await GroupRepository.getGroupEvents(group.id, 100);
      const leaveEvent = [...events]
        .reverse()
        .find(
          (e) =>
            e.eventType === "GROUP_MEMBER_LEAVE" &&
            e.actorId === selfId
        );
      if (!leaveEvent) continue;
      await NetworkingCoordinator.sendEnvelopeToPeer(
        peerUserId,
        createEnvelope({
          type: "GROUP_MEMBER_LEAVE",
          senderId: selfId,
          recipientId: peerUserId,
          conversationId: group.id,
          payload: {
            groupId: group.id,
            event: leaveEvent,
            targetMember: toGroupMemberSnapshot(selfMember),
          },
        })
      );
    }

    // 3. Trigger pairwise vector-clock gossip for all shared active groups
    const sharedGroups =
      await GroupRepository.getSharedActiveGroupsWithPeer(peerUserId);
    for (const group of sharedGroups) {
      await this.sendSyncRequest(group.id, peerUserId, false);
    }

    await useGroupStore.getState().refreshAll();
  }

  private async sendGroupInvite(
    group: GroupRecord,
    peerUserId: string,
    selfId: string
  ): Promise<void> {
    const members = await GroupRepository.getMembers(group.id);
    const events = await GroupRepository.getGroupEvents(group.id, 100);
    const inviteEvent =
      [...events]
        .reverse()
        .find(
          (e) =>
            (e.eventType === "GROUP_MEMBER_ADD" &&
              e.targetUserId === peerUserId) ||
            e.eventType === "GROUP_CREATE"
        ) ?? events[0];
    if (!inviteEvent) return;

    const payload: GroupInvitePayload = {
      group: toGroupMetadataSnapshot(group),
      members: members.map(toGroupMemberSnapshot),
      inviteEvent,
    };
    const sent = await NetworkingCoordinator.sendEnvelopeToPeer(
      peerUserId,
      createEnvelope({
        type: "GROUP_INVITE",
        senderId: selfId,
        recipientId: peerUserId,
        conversationId: group.id,
        payload,
      })
    );
    if (sent) {
      await GroupRepository.markInviteDelivered(group.id, peerUserId);
    }
  }

  private async sendStateSync(groupId: string, peerUserId: string): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    const group = await GroupRepository.getGroupById(groupId);
    if (!group) return;
    const members = await GroupRepository.getMembers(groupId);
    const events = await GroupRepository.getGroupEvents(groupId, 32);

    const payload: GroupStateSyncPayload = {
      group: toGroupMetadataSnapshot(group),
      members: members.map(toGroupMemberSnapshot),
      events,
      batchIndex: 0,
      hasMore: false,
    };

    await NetworkingCoordinator.sendEnvelopeToPeer(
      peerUserId,
      createEnvelope({
        type: "GROUP_STATE_SYNC",
        senderId: selfId,
        recipientId: peerUserId,
        conversationId: groupId,
        payload,
      })
    );
  }

  private async sendSyncRequest(
    groupId: string,
    peerUserId: string,
    bypassCooldown: boolean
  ): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    const key = `${peerUserId}:${groupId}`;
    const now = Date.now();
    if (!bypassCooldown && now - (this.lastSyncAt.get(key) ?? 0) < SYNC_COOLDOWN_MS) {
      return;
    }
    this.lastSyncAt.set(key, now);

    const group = await GroupRepository.getGroupById(groupId);
    if (!group || group.localStatus !== "ACTIVE") return;

    const [{ vectorClock, missingSeqs }, localReadWatermarks] =
      await Promise.all([
        GroupRepository.computeVectorClock(groupId),
        this.getLocalReadWatermarksReadOnly(groupId),
      ]);

    const payload: GroupSyncRequestPayload = {
      groupId,
      syncSessionId: Crypto.randomUUID(),
      membershipEpoch: group.membershipEpoch,
      metaLamportTs: group.metaLamportTs,
      vectorClock,
      missingSeqs,
      localReadWatermarks,
    };

    await NetworkingCoordinator.sendEnvelopeToPeer(
      peerUserId,
      createEnvelope({
        type: "GROUP_SYNC_REQUEST",
        senderId: selfId,
        recipientId: peerUserId,
        conversationId: groupId,
        payload,
      })
    );
  }

  private async getLocalReadWatermarksReadOnly(
    groupId: string
  ): Promise<Record<string, number>> {
    const messages = await GroupRepository.getGroupMessages(groupId, 500);
    const bySender = new Map<string, Set<number>>();
    for (const m of messages) {
      if (m.localReadAt === null) continue;
      let s = bySender.get(m.senderId);
      if (!s) {
        s = new Set();
        bySender.set(m.senderId, s);
      }
      s.add(m.senderSeq);
    }
    const watermarks: Record<string, number> = {};
    for (const [senderId, set] of bySender.entries()) {
      let c = 0;
      while (set.has(c + 1)) c += 1;
      if (c > 0) watermarks[senderId] = c;
    }
    return watermarks;
  }

  private async verifyMessageSignature(
    groupId: string,
    msg: GroupMessagePayload
  ): Promise<boolean> {
    if (msg.messageType === "system") return true;
    const sender = await GroupRepository.getMember(groupId, msg.originSenderId);
    if (!sender?.publicKey || sender.keyMismatchWarning) return false;
    const canonical = await buildCanonicalGroupMessageSignString({
      groupId: msg.groupId,
      messageId: msg.messageId,
      originSenderId: msg.originSenderId,
      senderSeq: msg.senderSeq,
      lamportTs: msg.lamportTs,
      createdAt: msg.createdAt,
      messageType: msg.messageType,
      content: msg.content,
      fileChecksumSha256: msg.fileMeta?.checksumSha256,
    });
    return NativePulseApisModule.verifySignature(
      sender.publicKey,
      canonical,
      msg.originSignature
    );
  }

  private async verifyEventSignature(
    event: SignedGroupEvent,
    publicKey: string | null | undefined
  ): Promise<boolean> {
    if (!publicKey) return false;
    const canonical = await buildCanonicalGroupEventSignString({
      groupId: event.groupId,
      eventId: event.eventId,
      eventType: event.eventType,
      actorId: event.actorId,
      targetUserId: event.targetUserId,
      memberEpoch: event.memberEpoch,
      lamportTs: event.lamportTs,
      dataJson: event.dataJson,
    });
    return NativePulseApisModule.verifySignature(
      publicKey,
      canonical,
      event.originSignature
    );
  }

  private async sendMessageAck(
    groupId: string,
    peerUserId: string,
    messageIds: string[]
  ): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId || messageIds.length === 0) return;

    const payload: GroupMessageAckPayload = {
      groupId,
      messageIds: messageIds.slice(0, 64),
      deliveredAt: Date.now(),
    };
    await NetworkingCoordinator.sendEnvelopeToPeer(
      peerUserId,
      createEnvelope({
        type: "GROUP_MESSAGE_ACK",
        senderId: selfId,
        recipientId: peerUserId,
        conversationId: groupId,
        payload,
      })
    );
  }

  private async refreshUi(groupId: string): Promise<void> {
    const store = useGroupStore.getState();
    await store.refreshGroups();
    await store.refreshPendingInvites();
    if (store.activeGroupId === groupId || store.messagesByGroup[groupId]) {
      await store.loadGroupDetail(groupId);
    }
  }

  private async handleEnvelope(envelope: PulseEnvelope<unknown>): Promise<void> {
    const selfId = useAppStore.getState().profile?.id;
    if (!selfId) return;

    switch (envelope.type) {
      case "GROUP_INVITE": {
        const parsed = groupInvitePayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        const { group: meta, members, inviteEvent } = parsed.data;
        const inviterSnap = members.find((m) => m.userId === inviteEvent.actorId);
        const validSig = await this.verifyEventSignature(
          inviteEvent,
          inviterSnap?.publicKey
        );
        if (!validSig) return;

        const existingGroup = await GroupRepository.getGroupById(meta.groupId);
        const now = Date.now();
        const trustedPeerIds = new Set(
          useConnectionStore.getState().trustedPeers.map((p) => p.id)
        );

        const mappedMembers: GroupMemberRecord[] = members.map((m) => ({
          groupId: meta.groupId,
          userId: m.userId,
          displayName: m.displayName,
          avatarType: m.avatarType,
          avatarValue: m.avatarValue,
          publicKey: m.publicKey,
          trustSource:
            m.userId === selfId
              ? "SELF"
              : trustedPeerIds.has(m.userId)
                ? "DIRECT_TOFU"
                : "GROUP_INTRODUCED",
          keyMismatchWarning: false,
          role: m.role,
          state: m.state,
          stateEpoch: m.stateEpoch,
          stateLamportTs: m.stateLamportTs,
          updatedBy: m.updatedBy,
          lastEventId: m.lastEventId,
          inviteDelivered: m.userId === selfId,
          joinedAt: m.joinedAt,
          updatedAt: now,
        }));

        if (!existingGroup) {
          await GroupRepository.createGroupWithMembers({
            group: {
              id: meta.groupId,
              name: meta.name,
              avatarType: meta.avatarType,
              avatarValue: meta.avatarValue,
              creatorId: meta.creatorId,
              invitePolicy: meta.invitePolicy,
              localStatus: "INVITED",
              invitedBy: inviteEvent.actorId,
              membershipEpoch: 1,
              metaLamportTs: meta.metaLamportTs,
              metaUpdatedBy: meta.metaUpdatedBy,
              lamportClock: inviteEvent.lamportTs,
              isMuted: false,
              createdAt: meta.createdAt,
              updatedAt: now,
            },
            members: mappedMembers,
            createEvent: inviteEvent,
          });
        } else {
          await GroupRepository.recordGroupEvent(inviteEvent);
          for (const m of mappedMembers) {
            await GroupRepository.upsertMemberWithCrdt(m);
          }
          if (
            existingGroup.localStatus === "DECLINED" ||
            existingGroup.localStatus === "LEFT" ||
            existingGroup.localStatus === "REMOVED"
          ) {
            await GroupRepository.setGroupLocalStatus(
              meta.groupId,
              "INVITED",
              now
            );
          }
        }

        await this.refreshUi(meta.groupId);
        const inviterName =
          members.find((m) => m.userId === inviteEvent.actorId)?.displayName ??
          "A peer";
        useNotificationStore.getState().notify({
          title: `Group invite · ${meta.name}`,
          body: `${inviterName} invited you to join`,
          avatarEmoji: meta.avatarValue ?? "👥",
          route: "/alerts",
          actionLabel: "View",
        });
        break;
      }

      case "GROUP_INVITE_ACCEPT":
      case "GROUP_INVITE_DECLINE": {
        const parsed = groupInviteResponsePayloadSchema.safeParse(
          envelope.payload
        );
        if (!parsed.success) return;

        const { groupId, event, responderProfile } = parsed.data;
        const validSig = await this.verifyEventSignature(
          event,
          responderProfile.publicKey
        );
        if (!validSig) return;

        const existingMember = await GroupRepository.getMember(
          groupId,
          event.actorId
        );
        if (!existingMember) return;
        if (existingMember.publicKey !== responderProfile.publicKey) {
          await GroupRepository.setMemberKeyMismatchWarning(
            groupId,
            event.actorId,
            true
          );
          return;
        }

        const isAccept = envelope.type === "GROUP_INVITE_ACCEPT";
        const now = Date.now();

        await GroupRepository.recordGroupEvent(event);
        const changed = await GroupRepository.upsertMemberWithCrdt({
          ...existingMember,
          displayName: responderProfile.displayName,
          avatarType: responderProfile.avatarType,
          avatarValue: responderProfile.avatarValue,
          state: isAccept ? "ACTIVE" : "DECLINED",
          stateEpoch: event.memberEpoch,
          stateLamportTs: event.lamportTs,
          updatedBy: event.actorId,
          lastEventId: event.eventId,
          joinedAt: isAccept ? now : existingMember.joinedAt,
          updatedAt: now,
        });

        if (changed && isAccept) {
          await GroupMessagingService.appendSystemMessage(
            groupId,
            event.actorId,
            `${responderProfile.displayName} joined`
          );
          await this.sendStateSync(groupId, event.actorId);
          await this.sendSyncRequest(groupId, event.actorId, true);
        }

        await this.refreshUi(groupId);
        if (changed && isAccept) {
          const grp = await GroupRepository.getGroupById(groupId);
          if (
            grp &&
            !grp.isMuted &&
            useGroupStore.getState().activeGroupId !== groupId
          ) {
            useNotificationStore.getState().notify({
              title: grp.name,
              body: `${responderProfile.displayName} joined the group`,
              avatarEmoji: grp.avatarValue ?? "👥",
              route: `/group/${groupId}`,
            });
          }
        }
        break;
      }

      case "GROUP_STATE_SYNC": {
        const parsed = groupStateSyncPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        const { group: meta, members, events } = parsed.data;
        const localGroup = await GroupRepository.getGroupById(meta.groupId);
        if (!localGroup) return;

        await GroupRepository.updateGroupMetadataLww({
          groupId: meta.groupId,
          name: meta.name,
          avatarType: meta.avatarType,
          avatarValue: meta.avatarValue,
          invitePolicy: meta.invitePolicy,
          metaLamportTs: meta.metaLamportTs,
          metaUpdatedBy: meta.metaUpdatedBy,
          updatedAt: Date.now(),
        });

        const trustedPeerIds = new Set(
          useConnectionStore.getState().trustedPeers.map((p) => p.id)
        );
        for (const ev of events) {
          const actor = members.find((m) => m.userId === ev.actorId);
          if (await this.verifyEventSignature(ev, actor?.publicKey)) {
            await GroupRepository.recordGroupEvent(ev);
          }
        }

        const now = Date.now();
        for (const m of members) {
          const changed = await GroupRepository.upsertMemberWithCrdt({
            groupId: meta.groupId,
            userId: m.userId,
            displayName: m.displayName,
            avatarType: m.avatarType,
            avatarValue: m.avatarValue,
            publicKey: m.publicKey,
            trustSource:
              m.userId === selfId
                ? "SELF"
                : trustedPeerIds.has(m.userId)
                  ? "DIRECT_TOFU"
                  : "GROUP_INTRODUCED",
            keyMismatchWarning: false,
            role: m.role,
            state: m.state,
            stateEpoch: m.stateEpoch,
            stateLamportTs: m.stateLamportTs,
            updatedBy: m.updatedBy,
            lastEventId: m.lastEventId,
            inviteDelivered: m.userId === selfId,
            joinedAt: m.joinedAt,
            updatedAt: now,
          });

          if (changed && m.userId === selfId && m.state === "REMOVED") {
            await GroupRepository.setGroupLocalStatus(
              meta.groupId,
              "REMOVED",
              now
            );
          }
        }

        await this.refreshUi(meta.groupId);
        break;
      }

      case "GROUP_MEMBER_ADD":
      case "GROUP_MEMBER_LEAVE":
      case "GROUP_MEMBER_REMOVE":
      case "GROUP_META_UPDATE": {
        const parsed = groupEventPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        const { groupId, event, targetMember } = parsed.data;
        const group = await GroupRepository.getGroupById(groupId);
        if (!group) return;

        const members = await GroupRepository.getMembers(groupId);
        const actor = members.find((m) => m.userId === event.actorId);
        if (!actor || !(await this.verifyEventSignature(event, actor.publicKey))) {
          return;
        }

        const actorRole = getEffectiveRole(members, event.actorId);
        const now = Date.now();

        if (event.eventType === "GROUP_META_UPDATE") {
          if (
            !actorRole ||
            (group.invitePolicy === "ADMIN_ONLY" && actorRole === "MEMBER")
          ) {
            return;
          }
          try {
            const meta = JSON.parse(event.dataJson) as {
              name?: string;
              avatarType?: "emoji" | "image";
              avatarValue?: string | null;
              invitePolicy?: GroupInvitePolicy;
            };
            if (!meta.name) return;
            await GroupRepository.recordGroupEvent(event);
            await GroupRepository.updateGroupMetadataLww({
              groupId,
              name: meta.name,
              avatarType: meta.avatarType ?? "emoji",
              avatarValue: meta.avatarValue ?? null,
              invitePolicy: meta.invitePolicy ?? group.invitePolicy,
              metaLamportTs: event.lamportTs,
              metaUpdatedBy: event.actorId,
              updatedAt: now,
            });
          } catch {
            return;
          }
        } else if (event.eventType === "GROUP_MEMBER_LEAVE") {
          if (event.actorId !== event.targetUserId) return;
          await GroupRepository.recordGroupEvent(event);
          const changed = await GroupRepository.upsertMemberWithCrdt({
            ...actor,
            state: "LEFT",
            stateEpoch: event.memberEpoch,
            stateLamportTs: event.lamportTs,
            updatedBy: event.actorId,
            lastEventId: event.eventId,
            updatedAt: now,
          });
          if (changed) {
            await GroupMessagingService.appendSystemMessage(
              groupId,
              actor.userId,
              `${actor.displayName} left the group`
            );
          }
        } else if (event.eventType === "GROUP_MEMBER_REMOVE") {
          if (!event.targetUserId) return;
          const target = members.find((m) => m.userId === event.targetUserId);
          if (!target) return;
          const authorized =
            actorRole === "CREATOR" ||
            (actorRole === "ADMIN" && target.role === "MEMBER");
          if (!authorized) return;

          await GroupRepository.recordGroupEvent(event);
          const changed = await GroupRepository.upsertMemberWithCrdt({
            ...target,
            state: "REMOVED",
            stateEpoch: event.memberEpoch,
            stateLamportTs: event.lamportTs,
            updatedBy: event.actorId,
            lastEventId: event.eventId,
            updatedAt: now,
          });
          if (changed) {
            if (target.userId === selfId) {
              await GroupRepository.setGroupLocalStatus(groupId, "REMOVED", now);
            }
            await GroupMessagingService.appendSystemMessage(
              groupId,
              actor.userId,
              `${actor.displayName} removed ${target.displayName}`
            );
          }
        } else if (event.eventType === "GROUP_MEMBER_ADD" && targetMember) {
          if (
            !actorRole ||
            (group.invitePolicy === "ADMIN_ONLY" && actorRole === "MEMBER")
          ) {
            return;
          }
          const trustedPeerIds = new Set(
            useConnectionStore.getState().trustedPeers.map((p) => p.id)
          );
          await GroupRepository.recordGroupEvent(event);
          await GroupRepository.upsertMemberWithCrdt({
            groupId,
            userId: targetMember.userId,
            displayName: targetMember.displayName,
            avatarType: targetMember.avatarType,
            avatarValue: targetMember.avatarValue,
            publicKey: targetMember.publicKey,
            trustSource:
              targetMember.userId === selfId
                ? "SELF"
                : trustedPeerIds.has(targetMember.userId)
                  ? "DIRECT_TOFU"
                  : "GROUP_INTRODUCED",
            keyMismatchWarning: false,
            role: targetMember.role as GroupRole,
            state: targetMember.state,
            stateEpoch: targetMember.stateEpoch,
            stateLamportTs: targetMember.stateLamportTs,
            updatedBy: targetMember.updatedBy,
            lastEventId: targetMember.lastEventId,
            inviteDelivered: false,
            joinedAt: targetMember.joinedAt,
            updatedAt: now,
          });
        }

        await this.refreshUi(groupId);
        break;
      }

      case "GROUP_MESSAGE": {
        const parsed = groupMessagePayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        const msg = parsed.data;
        const group = await GroupRepository.getGroupById(msg.groupId);
        if (!group || group.localStatus !== "ACTIVE") return;

        const valid = await this.verifyMessageSignature(msg.groupId, msg);
        if (!valid) {
          // Relay might have sent message from a newly added member before GROUP_STATE_SYNC
          await this.sendSyncRequest(msg.groupId, envelope.senderId, true);
          return;
        }

        useTypingStore
          .getState()
          .setGroupTyping(msg.groupId, envelope.senderId, false);
        if (msg.originSenderId !== envelope.senderId) {
          useTypingStore
            .getState()
            .setGroupTyping(msg.groupId, msg.originSenderId, false);
        }

        const now = Date.now();
        const isViewing = useGroupStore.getState().activeGroupId === msg.groupId;

        const { inserted } = await GroupRepository.insertGroupMessageIdempotent({
          id: msg.messageId,
          groupId: msg.groupId,
          senderId: msg.originSenderId,
          senderSeq: msg.senderSeq,
          lamportTs: msg.lamportTs,
          messageType: msg.messageType,
          content: msg.content,
          fileId: msg.fileMeta?.fileId ?? null,
          originSignature: msg.originSignature,
          receivedViaRelay: envelope.senderId !== msg.originSenderId,
          localReadAt: isViewing ? now : null,
          createdAt: msg.createdAt,
          receivedAt: now,
        });

        // Always ACK even on duplicates so lost ACKs self-heal
        await this.sendMessageAck(msg.groupId, envelope.senderId, [msg.messageId]);

        if (isViewing && inserted) {
          void GroupMessagingService.markGroupRead(msg.groupId);
        }

        if (msg.messageType === "file" && msg.fileMeta) {
          await GroupFileRepository.createAsset({
            fileId: msg.fileMeta.fileId,
            groupId: msg.groupId,
            messageId: msg.messageId,
            ownerId: msg.originSenderId,
            fileName: msg.fileMeta.fileName,
            mimeType: msg.fileMeta.mimeType,
            fileSize: msg.fileMeta.fileSize,
            checksumSha256: msg.fileMeta.checksumSha256,
            chunkSize: msg.fileMeta.chunkSize,
            totalChunks: msg.fileMeta.totalChunks,
            transferredChunks: 0,
            localUri: null,
            localStatus: "AVAILABLE_REMOTE",
            durationMs: msg.fileMeta.durationMs ?? null,
            thumbnailBase64: msg.fileMeta.thumbnailBase64 ?? null,
            createdAt: msg.createdAt,
            updatedAt: now,
            completedAt: null,
          });
        }

        if (inserted) {
          this.scheduleGossipCatchup(msg.groupId, envelope.senderId);
        }
        await this.refreshUi(msg.groupId);
        if (
          inserted &&
          !isViewing &&
          !group.isMuted &&
          msg.originSenderId !== selfId
        ) {
          const sender = await GroupRepository.getMember(
            msg.groupId,
            msg.originSenderId
          );
          const senderName = sender?.displayName ?? "Member";
          const preview =
            msg.messageType === "file" && msg.fileMeta
              ? isAudioFile(msg.fileMeta.mimeType, msg.fileMeta.fileName)
                ? "Sent a voice note"
                : isImageFile(msg.fileMeta.mimeType, msg.fileMeta.fileName)
                  ? "Sent a photo"
                  : `Sent ${msg.fileMeta.fileName}`
              : (msg.content ?? "New message");
          useNotificationStore.getState().notify({
            title: group.name,
            body: `${senderName}: ${preview}`,
            avatarEmoji: group.avatarValue ?? "👥",
            route: `/group/${group.id}`,
          });
        }
        break;
      }

      case "GROUP_MESSAGE_ACK": {
        const parsed = groupMessageAckPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        await GroupRepository.markReceiptsDelivered(
          parsed.data.groupId,
          envelope.senderId,
          parsed.data.messageIds,
          parsed.data.deliveredAt
        );
        await this.refreshUi(parsed.data.groupId);
        break;
      }

      case "GROUP_READ_RECEIPT": {
        const parsed = groupReadReceiptPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        await GroupRepository.markReceiptsReadUpToWatermarks(
          parsed.data.groupId,
          parsed.data.readerId,
          parsed.data.readWatermarks,
          parsed.data.readAt
        );
        await this.refreshUi(parsed.data.groupId);
        break;
      }

      case "GROUP_SYNC_REQUEST": {
        const parsed = groupSyncRequestPayloadSchema.safeParse(envelope.payload);
        if (!parsed.success) return;

        const req = parsed.data;
        const peerId = envelope.senderId;
        const group = await GroupRepository.getGroupById(req.groupId);
        if (!group || group.localStatus !== "ACTIVE") return;

        // 1. Always reconcile membership before sending deltas from newer members
        if (
          group.membershipEpoch !== req.membershipEpoch ||
          group.metaLamportTs > req.metaLamportTs
        ) {
          await this.sendStateSync(req.groupId, peerId);
        }

        // 2. Implicit delivery ACK from peer's contiguous vector clock
        const peerAckedSelfSeq = req.vectorClock[selfId] ?? 0;
        if (peerAckedSelfSeq > 0) {
          await GroupRepository.markReceiptsDeliveredUpToSeq(
            req.groupId,
            selfId,
            peerId,
            peerAckedSelfSeq,
            envelope.timestamp
          );
        }

        // 3. Apply piggybacked read watermarks
        if (Object.keys(req.localReadWatermarks).length > 0) {
          await GroupRepository.markReceiptsReadUpToWatermarks(
            req.groupId,
            peerId,
            req.localReadWatermarks,
            envelope.timestamp
          );
        }

        // 4. Compute delta across ALL senders (enables A -> B -> C relay!)
        const missing = await GroupRepository.getMissingMessagesForPeer(
          req.groupId,
          req.vectorClock,
          req.missingSeqs
        );

        const outbound: GroupMessagePayload[] = [];
        for (const m of missing) {
          if (m.messageType === "system") continue;
          let fileMeta: GroupMessagePayload["fileMeta"];
          if (m.messageType === "file" && m.fileId) {
            const asset = await GroupFileRepository.getAsset(m.fileId);
            if (asset) {
              fileMeta = {
                fileId: asset.fileId,
                fileName: asset.fileName,
                mimeType: asset.mimeType,
                fileSize: asset.fileSize,
                checksumSha256: asset.checksumSha256,
                chunkSize: asset.chunkSize,
                totalChunks: asset.totalChunks,
                ...(asset.durationMs !== null ? { durationMs: asset.durationMs } : {}),
                ...(asset.thumbnailBase64 !== null
                  ? { thumbnailBase64: asset.thumbnailBase64 }
                  : {}),
              };
            }
          }
          outbound.push({
            groupId: m.groupId,
            messageId: m.id,
            originSenderId: m.senderId,
            senderSeq: m.senderSeq,
            lamportTs: m.lamportTs,
            createdAt: m.createdAt,
            messageType: m.messageType,
            content: m.content ?? "",
            ...(fileMeta ? { fileMeta } : {}),
            originSignature: m.originSignature,
          });
        }

        if (outbound.length > 0) {
          const batches = packGroupSyncMessageBatches(outbound);
          for (let i = 0; i < batches.length; i++) {
            const resp: GroupSyncResponsePayload = {
              groupId: req.groupId,
              syncSessionId: req.syncSessionId,
              batchIndex: i,
              hasMore: i < batches.length - 1,
              messages: batches[i] ?? [],
            };
            const sent = await NetworkingCoordinator.sendEnvelopeToPeer(
              peerId,
              createEnvelope({
                type: "GROUP_SYNC_RESPONSE",
                senderId: selfId,
                recipientId: peerId,
                conversationId: req.groupId,
                payload: resp,
              })
            );
            if (!sent) break;
          }
        }

        await this.refreshUi(req.groupId);
        break;
      }

      case "GROUP_SYNC_RESPONSE": {
        const parsed = groupSyncResponsePayloadSchema.safeParse(
          envelope.payload
        );
        if (!parsed.success) return;

        const resp = parsed.data;
        const group = await GroupRepository.getGroupById(resp.groupId);
        if (!group || group.localStatus !== "ACTIVE") return;

        const now = Date.now();
        const isViewing = useGroupStore.getState().activeGroupId === resp.groupId;
        const ackIdsFromPeer: string[] = [];
        let insertedAny = false;

        for (const item of resp.messages) {
          const valid = await this.verifyMessageSignature(resp.groupId, item);
          if (!valid) continue;

          const { inserted } = await GroupRepository.insertGroupMessageIdempotent({
            id: item.messageId,
            groupId: item.groupId,
            senderId: item.originSenderId,
            senderSeq: item.senderSeq,
            lamportTs: item.lamportTs,
            messageType: item.messageType,
            content: item.content,
            fileId: item.fileMeta?.fileId ?? null,
            originSignature: item.originSignature,
            receivedViaRelay: envelope.senderId !== item.originSenderId,
            localReadAt: isViewing ? now : null,
            createdAt: item.createdAt,
            receivedAt: now,
          });

          if (inserted) insertedAny = true;
          if (item.messageType === "file" && item.fileMeta) {
            await GroupFileRepository.createAsset({
              fileId: item.fileMeta.fileId,
              groupId: item.groupId,
              messageId: item.messageId,
              ownerId: item.originSenderId,
              fileName: item.fileMeta.fileName,
              mimeType: item.fileMeta.mimeType,
              fileSize: item.fileMeta.fileSize,
              checksumSha256: item.fileMeta.checksumSha256,
              chunkSize: item.fileMeta.chunkSize,
              totalChunks: item.fileMeta.totalChunks,
              transferredChunks: 0,
              localUri: null,
              localStatus: "AVAILABLE_REMOTE",
              durationMs: item.fileMeta.durationMs ?? null,
              thumbnailBase64: item.fileMeta.thumbnailBase64 ?? null,
              createdAt: item.createdAt,
              updatedAt: now,
              completedAt: null,
            });
          }
          if (item.originSenderId === envelope.senderId) {
            ackIdsFromPeer.push(item.messageId);
          }
        }

        if (ackIdsFromPeer.length > 0) {
          for (let i = 0; i < ackIdsFromPeer.length; i += 64) {
            await this.sendMessageAck(
              resp.groupId,
              envelope.senderId,
              ackIdsFromPeer.slice(i, i + 64)
            );
          }
        }

        if (insertedAny) {
          this.scheduleGossipCatchup(resp.groupId, envelope.senderId);
        }

        if (!resp.hasMore) {
          await this.refreshUi(resp.groupId);
        }
        break;
      }

      default:
        break;
    }
  }
}

export const GroupSyncCoordinator = new GroupSyncCoordinatorImpl();
