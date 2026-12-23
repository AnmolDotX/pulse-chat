import * as Crypto from "expo-crypto";
import { GroupRepository } from "@/core/database/repositories/GroupRepository";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import { createEnvelope } from "@/core/networking/protocol/envelope";
import {
  buildCanonicalGroupEventSignString,
  buildCanonicalGroupMessageSignString,
  MAX_GROUP_MEMBERS,
  type GroupEventPayload,
  type GroupInvitePayload,
  type GroupInviteResponsePayload,
  type GroupMemberSnapshot,
  type GroupMessagePayload,
  type GroupMetadataSnapshot,
  type GroupReadReceiptPayload,
  type SignedGroupEvent,
} from "@/core/networking/protocol/groups";
import { useAppStore } from "@/core/state/appStore";
import { useConnectionStore } from "@/core/state/connectionStore";
import { useGroupStore } from "@/core/state/groupStore";
import type {
  GroupEventRecord,
  GroupInvitePolicy,
  GroupMemberRecord,
  GroupMessageRecord,
  GroupRecord,
  GroupRole,
  PeerUser,
} from "@/core/types/models";
import NativePulseApisModule from "../../../modules/native-pulse-apis/src/NativePulseApisModule";

export function toGroupMemberSnapshot(m: GroupMemberRecord): GroupMemberSnapshot {
  return {
    userId: m.userId,
    displayName: m.displayName,
    avatarType: m.avatarType,
    avatarValue: m.avatarValue,
    publicKey: m.publicKey,
    role: m.role,
    state: m.state,
    stateEpoch: m.stateEpoch,
    stateLamportTs: m.stateLamportTs,
    updatedBy: m.updatedBy,
    lastEventId: m.lastEventId,
    joinedAt: m.joinedAt,
  };
}

export function toGroupMetadataSnapshot(g: GroupRecord): GroupMetadataSnapshot {
  return {
    groupId: g.id,
    name: g.name,
    avatarType: g.avatarType,
    avatarValue: g.avatarValue,
    creatorId: g.creatorId,
    invitePolicy: g.invitePolicy,
    metaLamportTs: g.metaLamportTs,
    metaUpdatedBy: g.metaUpdatedBy,
    createdAt: g.createdAt,
  };
}

/**
 * Deterministic role resolution without consensus rounds. If CREATOR leaves
 * and no ADMIN remains ACTIVE, the lexicographically smallest ACTIVE userId
 * acts as ADMIN identically on every device.
 */
export function getEffectiveRole(
  members: GroupMemberRecord[],
  userId: string
): GroupRole | null {
  const member = members.find((m) => m.userId === userId && m.state === "ACTIVE");
  if (!member) return null;
  if (member.role === "CREATOR" || member.role === "ADMIN") {
    return member.role;
  }

  const active = members.filter((m) => m.state === "ACTIVE");
  const hasLeader = active.some(
    (m) => m.role === "CREATOR" || m.role === "ADMIN"
  );
  if (!hasLeader) {
    const sorted = [...active].sort((a, b) => a.userId.localeCompare(b.userId));
    if (sorted[0]?.userId === userId) {
      return "ADMIN";
    }
  }
  return "MEMBER";
}

function getConnectedGroupPeerIds(
  members: GroupMemberRecord[],
  selfId: string
): string[] {
  const userIdToEndpoint = useConnectionStore.getState().userIdToEndpoint;
  return members
    .filter(
      (m) =>
        m.userId !== selfId &&
        m.state === "ACTIVE" &&
        !m.keyMismatchWarning &&
        Boolean(userIdToEndpoint[m.userId]) &&
        NetworkingCoordinator.peerSupportsFeature(m.userId, "GROUP_CHAT_V1")
    )
    .map((m) => m.userId);
}

async function signGroupEvent(params: {
  groupId: string;
  eventId: string;
  eventType: SignedGroupEvent["eventType"];
  actorId: string;
  targetUserId: string | null;
  memberEpoch: number;
  lamportTs: number;
  createdAt: number;
  data: Record<string, unknown>;
}): Promise<SignedGroupEvent> {
  const dataJson = JSON.stringify(params.data);
  const canonical = await buildCanonicalGroupEventSignString({
    groupId: params.groupId,
    eventId: params.eventId,
    eventType: params.eventType,
    actorId: params.actorId,
    targetUserId: params.targetUserId,
    memberEpoch: params.memberEpoch,
    lamportTs: params.lamportTs,
    dataJson,
  });
  const originSignature = await NativePulseApisModule.signData(canonical);
  return {
    eventId: params.eventId,
    groupId: params.groupId,
    eventType: params.eventType,
    actorId: params.actorId,
    targetUserId: params.targetUserId,
    memberEpoch: params.memberEpoch,
    lamportTs: params.lamportTs,
    createdAt: params.createdAt,
    dataJson,
    originSignature,
  };
}

function toEventRecord(ev: SignedGroupEvent): GroupEventRecord {
  return {
    eventId: ev.eventId,
    groupId: ev.groupId,
    eventType: ev.eventType,
    actorId: ev.actorId,
    targetUserId: ev.targetUserId,
    memberEpoch: ev.memberEpoch,
    lamportTs: ev.lamportTs,
    createdAt: ev.createdAt,
    dataJson: ev.dataJson,
    originSignature: ev.originSignature,
  };
}

export const GroupMessagingService = {
  async createGroup(params: {
    name: string;
    avatarValue: string;
    invitePolicy: GroupInvitePolicy;
    memberPeers: PeerUser[];
  }): Promise<GroupRecord> {
    const profile = useAppStore.getState().profile;
    if (!profile) {
      throw new Error("Local profile is not ready.");
    }

    const trimmedName = params.name.trim().slice(0, 40);
    if (!trimmedName) {
      throw new Error("Group name is required.");
    }

    const uniquePeers = params.memberPeers
      .filter((p) => p.id !== profile.id && Boolean(p.publicKey))
      .slice(0, MAX_GROUP_MEMBERS - 1);

    const now = Date.now();
    const groupId = Crypto.randomUUID();
    const createEventId = Crypto.randomUUID();

    const createEvent = await signGroupEvent({
      groupId,
      eventId: createEventId,
      eventType: "GROUP_CREATE",
      actorId: profile.id,
      targetUserId: null,
      memberEpoch: 1,
      lamportTs: 1,
      createdAt: now,
      data: {
        name: trimmedName,
        avatarType: "emoji",
        avatarValue: params.avatarValue,
        invitePolicy: params.invitePolicy,
      },
    });

    const group: GroupRecord = {
      id: groupId,
      name: trimmedName,
      avatarType: "emoji",
      avatarValue: params.avatarValue,
      creatorId: profile.id,
      invitePolicy: params.invitePolicy,
      localStatus: "ACTIVE",
      invitedBy: null,
      membershipEpoch: 1,
      metaLamportTs: 1,
      metaUpdatedBy: profile.id,
      lamportClock: 1,
      isMuted: false,
      createdAt: now,
      updatedAt: now,
    };

    const selfMember: GroupMemberRecord = {
      groupId,
      userId: profile.id,
      displayName: profile.displayName,
      avatarType: profile.avatarType,
      avatarValue: profile.avatarValue,
      publicKey: profile.publicKey,
      trustSource: "SELF",
      keyMismatchWarning: false,
      role: "CREATOR",
      state: "ACTIVE",
      stateEpoch: 1,
      stateLamportTs: 1,
      updatedBy: profile.id,
      lastEventId: createEventId,
      inviteDelivered: true,
      joinedAt: now,
      updatedAt: now,
    };

    const invitedMembers: GroupMemberRecord[] = uniquePeers.map((peer) => ({
      groupId,
      userId: peer.id,
      displayName: peer.displayName,
      avatarType: peer.avatarType,
      avatarValue: peer.avatarValue,
      publicKey: peer.publicKey ?? "",
      trustSource: "DIRECT_TOFU",
      keyMismatchWarning: false,
      role: "MEMBER",
      state: "INVITED",
      stateEpoch: 1,
      stateLamportTs: 1,
      updatedBy: profile.id,
      lastEventId: createEventId,
      inviteDelivered: false,
      joinedAt: null,
      updatedAt: now,
    }));

    const allMembers = [selfMember, ...invitedMembers];
    await GroupRepository.createGroupWithMembers({
      group,
      members: allMembers,
      createEvent: toEventRecord(createEvent),
    });

    await this.appendSystemMessage(
      groupId,
      profile.id,
      `${profile.displayName} created the group`
    );

    // Send live GROUP_INVITE to currently connected invitees; offline stay queued.
    const metaSnap = toGroupMetadataSnapshot(group);
    const memberSnaps = allMembers.map(toGroupMemberSnapshot);

    await Promise.allSettled(
      uniquePeers.map(async (peer) => {
        if (!NetworkingCoordinator.peerSupportsFeature(peer.id, "GROUP_CHAT_V1")) {
          return;
        }
        const invitePayload: GroupInvitePayload = {
          group: metaSnap,
          members: memberSnaps,
          inviteEvent: createEvent,
        };
        const envelope = createEnvelope({
          type: "GROUP_INVITE",
          senderId: profile.id,
          recipientId: peer.id,
          conversationId: groupId,
          payload: invitePayload,
        });
        const sent = await NetworkingCoordinator.sendEnvelopeToPeer(
          peer.id,
          envelope
        );
        if (sent) {
          await GroupRepository.markInviteDelivered(groupId, peer.id);
        }
      })
    );

    await useGroupStore.getState().refreshAll();
    return group;
  },

  async acceptInvite(groupId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile) return;

    const group = await GroupRepository.getGroupById(groupId);
    const members = await GroupRepository.getMembers(groupId);
    const selfMember = members.find((m) => m.userId === profile.id);
    if (!group || !selfMember) return;

    const now = Date.now();
    const nextEpoch = selfMember.stateEpoch + 1;
    const nextLamport = group.lamportClock + 1;
    const eventId = Crypto.randomUUID();

    const event = await signGroupEvent({
      groupId,
      eventId,
      eventType: "GROUP_INVITE_ACCEPT",
      actorId: profile.id,
      targetUserId: profile.id,
      memberEpoch: nextEpoch,
      lamportTs: nextLamport,
      createdAt: now,
      data: {
        displayName: profile.displayName,
        avatarType: profile.avatarType,
        avatarValue: profile.avatarValue,
        publicKey: profile.publicKey,
      },
    });

    await GroupRepository.recordGroupEvent(toEventRecord(event));
    await GroupRepository.upsertMemberWithCrdt({
      ...selfMember,
      displayName: profile.displayName,
      avatarType: profile.avatarType,
      avatarValue: profile.avatarValue,
      publicKey: profile.publicKey,
      trustSource: "SELF",
      state: "ACTIVE",
      stateEpoch: nextEpoch,
      stateLamportTs: nextLamport,
      updatedBy: profile.id,
      lastEventId: eventId,
      inviteDelivered: true,
      joinedAt: now,
      updatedAt: now,
    });
    await GroupRepository.setGroupLocalStatus(groupId, "ACTIVE", now);
    await this.appendSystemMessage(
      groupId,
      profile.id,
      `${profile.displayName} joined`
    );

    const payload: GroupInviteResponsePayload = {
      groupId,
      event,
      responderProfile: {
        displayName: profile.displayName,
        avatarType: profile.avatarType,
        avatarValue: profile.avatarValue,
        publicKey: profile.publicKey,
      },
    };

    const targets = new Set<string>();
    if (group.invitedBy && group.invitedBy !== profile.id) {
      targets.add(group.invitedBy);
    }
    for (const m of members) {
      if (m.userId !== profile.id && m.state === "ACTIVE") {
        targets.add(m.userId);
      }
    }

    await Promise.allSettled(
      Array.from(targets).map(async (peerId) => {
        if (!NetworkingCoordinator.peerSupportsFeature(peerId, "GROUP_CHAT_V1")) {
          return;
        }
        const env = createEnvelope({
          type: "GROUP_INVITE_ACCEPT",
          senderId: profile.id,
          recipientId: peerId,
          conversationId: groupId,
          payload,
        });
        await NetworkingCoordinator.sendEnvelopeToPeer(peerId, env);
      })
    );

    await useGroupStore.getState().refreshAll();
    await useGroupStore.getState().loadGroupDetail(groupId);
  },

  async declineInvite(groupId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile) return;

    const group = await GroupRepository.getGroupById(groupId);
    const selfMember = await GroupRepository.getMember(groupId, profile.id);
    if (!group || !selfMember) return;

    const now = Date.now();
    const nextEpoch = selfMember.stateEpoch + 1;
    const nextLamport = group.lamportClock + 1;
    const eventId = Crypto.randomUUID();

    const event = await signGroupEvent({
      groupId,
      eventId,
      eventType: "GROUP_INVITE_DECLINE",
      actorId: profile.id,
      targetUserId: profile.id,
      memberEpoch: nextEpoch,
      lamportTs: nextLamport,
      createdAt: now,
      data: {},
    });

    await GroupRepository.recordGroupEvent(toEventRecord(event));
    await GroupRepository.upsertMemberWithCrdt({
      ...selfMember,
      state: "DECLINED",
      stateEpoch: nextEpoch,
      stateLamportTs: nextLamport,
      updatedBy: profile.id,
      lastEventId: eventId,
      updatedAt: now,
    });
    await GroupRepository.setGroupLocalStatus(groupId, "DECLINED", now);

    if (
      group.invitedBy &&
      NetworkingCoordinator.peerSupportsFeature(group.invitedBy, "GROUP_CHAT_V1")
    ) {
      const payload: GroupInviteResponsePayload = {
        groupId,
        event,
        responderProfile: {
          displayName: profile.displayName,
          avatarType: profile.avatarType,
          avatarValue: profile.avatarValue,
          publicKey: profile.publicKey,
        },
      };
      const env = createEnvelope({
        type: "GROUP_INVITE_DECLINE",
        senderId: profile.id,
        recipientId: group.invitedBy,
        conversationId: groupId,
        payload,
      });
      await NetworkingCoordinator.sendEnvelopeToPeer(group.invitedBy, env);
    }

    await useGroupStore.getState().refreshAll();
  },

  async addMembers(groupId: string, peers: PeerUser[]): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile) return;

    const group = await GroupRepository.getGroupById(groupId);
    const members = await GroupRepository.getMembers(groupId);
    if (!group || group.localStatus !== "ACTIVE") return;

    const role = getEffectiveRole(members, profile.id);
    if (!role) return;
    if (group.invitePolicy === "ADMIN_ONLY" && role === "MEMBER") {
      throw new Error("Only admins can add members to this group.");
    }

    const currentActiveOrInvited = members.filter(
      (m) => m.state === "ACTIVE" || m.state === "INVITED"
    ).length;
    const remainingSlots = Math.max(0, MAX_GROUP_MEMBERS - currentActiveOrInvited);
    const candidates = peers
      .filter((p) => p.id !== profile.id && Boolean(p.publicKey))
      .slice(0, remainingSlots);

    for (const peer of candidates) {
      const existing = await GroupRepository.getMember(groupId, peer.id);
      if (existing && (existing.state === "ACTIVE" || existing.state === "INVITED")) {
        continue;
      }

      const now = Date.now();
      const nextEpoch = (existing?.stateEpoch ?? 0) + 1;
      const latestGroup = await GroupRepository.getGroupById(groupId);
      const nextLamport = (latestGroup?.lamportClock ?? 0) + 1;
      const eventId = Crypto.randomUUID();

      const event = await signGroupEvent({
        groupId,
        eventId,
        eventType: "GROUP_MEMBER_ADD",
        actorId: profile.id,
        targetUserId: peer.id,
        memberEpoch: nextEpoch,
        lamportTs: nextLamport,
        createdAt: now,
        data: {
          displayName: peer.displayName,
          avatarType: peer.avatarType,
          avatarValue: peer.avatarValue,
          publicKey: peer.publicKey,
          role: "MEMBER",
        },
      });

      const targetMember: GroupMemberRecord = {
        groupId,
        userId: peer.id,
        displayName: peer.displayName,
        avatarType: peer.avatarType,
        avatarValue: peer.avatarValue,
        publicKey: peer.publicKey ?? "",
        trustSource: "DIRECT_TOFU",
        keyMismatchWarning: false,
        role: "MEMBER",
        state: "INVITED",
        stateEpoch: nextEpoch,
        stateLamportTs: nextLamport,
        updatedBy: profile.id,
        lastEventId: eventId,
        inviteDelivered: false,
        joinedAt: existing?.joinedAt ?? null,
        updatedAt: now,
      };

      await GroupRepository.recordGroupEvent(toEventRecord(event));
      await GroupRepository.upsertMemberWithCrdt(targetMember);
      await this.appendSystemMessage(
        groupId,
        profile.id,
        `${profile.displayName} invited ${peer.displayName}`
      );

      const freshGroup = await GroupRepository.getGroupById(groupId);
      const freshMembers = await GroupRepository.getMembers(groupId);

      // Deliver GROUP_INVITE to the added peer if online
      if (
        freshGroup &&
        NetworkingCoordinator.peerSupportsFeature(peer.id, "GROUP_CHAT_V1")
      ) {
        const invitePayload: GroupInvitePayload = {
          group: toGroupMetadataSnapshot(freshGroup),
          members: freshMembers.map(toGroupMemberSnapshot),
          inviteEvent: event,
        };
        const sent = await NetworkingCoordinator.sendEnvelopeToPeer(
          peer.id,
          createEnvelope({
            type: "GROUP_INVITE",
            senderId: profile.id,
            recipientId: peer.id,
            conversationId: groupId,
            payload: invitePayload,
          })
        );
        if (sent) {
          await GroupRepository.markInviteDelivered(groupId, peer.id);
        }
      }

      // Broadcast GROUP_MEMBER_ADD to currently connected active members
      const eventPayload: GroupEventPayload = {
        groupId,
        event,
        targetMember: toGroupMemberSnapshot(targetMember),
      };
      const connectedIds = getConnectedGroupPeerIds(freshMembers, profile.id);
      await Promise.allSettled(
        connectedIds.map((id) =>
          NetworkingCoordinator.sendEnvelopeToPeer(
            id,
            createEnvelope({
              type: "GROUP_MEMBER_ADD",
              senderId: profile.id,
              recipientId: id,
              conversationId: groupId,
              payload: eventPayload,
            })
          )
        )
      );
    }

    await useGroupStore.getState().refreshAll();
    await useGroupStore.getState().loadGroupDetail(groupId);
  },

  async removeMember(groupId: string, targetUserId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile || targetUserId === profile.id) return;

    const group = await GroupRepository.getGroupById(groupId);
    const members = await GroupRepository.getMembers(groupId);
    if (!group) return;

    const actorRole = getEffectiveRole(members, profile.id);
    const target = members.find((m) => m.userId === targetUserId);
    if (!actorRole || !target) return;

    const allowed =
      actorRole === "CREATOR" ||
      (actorRole === "ADMIN" && target.role === "MEMBER");
    if (!allowed) {
      throw new Error("You don't have permission to remove this member.");
    }

    const now = Date.now();
    const nextEpoch = target.stateEpoch + 1;
    const nextLamport = group.lamportClock + 1;
    const eventId = Crypto.randomUUID();

    const event = await signGroupEvent({
      groupId,
      eventId,
      eventType: "GROUP_MEMBER_REMOVE",
      actorId: profile.id,
      targetUserId,
      memberEpoch: nextEpoch,
      lamportTs: nextLamport,
      createdAt: now,
      data: {},
    });

    const updatedTarget: GroupMemberRecord = {
      ...target,
      state: "REMOVED",
      stateEpoch: nextEpoch,
      stateLamportTs: nextLamport,
      updatedBy: profile.id,
      lastEventId: eventId,
      updatedAt: now,
    };

    await GroupRepository.recordGroupEvent(toEventRecord(event));
    await GroupRepository.upsertMemberWithCrdt(updatedTarget);
    await this.appendSystemMessage(
      groupId,
      profile.id,
      `${profile.displayName} removed ${target.displayName}`
    );

    const payload: GroupEventPayload = {
      groupId,
      event,
      targetMember: toGroupMemberSnapshot(updatedTarget),
    };

    const notifyIds = new Set(getConnectedGroupPeerIds(members, profile.id));
    if (NetworkingCoordinator.peerSupportsFeature(targetUserId, "GROUP_CHAT_V1")) {
      notifyIds.add(targetUserId);
    }

    await Promise.allSettled(
      Array.from(notifyIds).map((peerId) =>
        NetworkingCoordinator.sendEnvelopeToPeer(
          peerId,
          createEnvelope({
            type: "GROUP_MEMBER_REMOVE",
            senderId: profile.id,
            recipientId: peerId,
            conversationId: groupId,
            payload,
          })
        )
      )
    );

    await useGroupStore.getState().refreshAll();
    await useGroupStore.getState().loadGroupDetail(groupId);
  },

  async leaveGroup(groupId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile) return;

    const group = await GroupRepository.getGroupById(groupId);
    const members = await GroupRepository.getMembers(groupId);
    const selfMember = members.find((m) => m.userId === profile.id);
    if (!group || !selfMember) return;

    const now = Date.now();
    const nextEpoch = selfMember.stateEpoch + 1;
    const nextLamport = group.lamportClock + 1;
    const eventId = Crypto.randomUUID();

    const event = await signGroupEvent({
      groupId,
      eventId,
      eventType: "GROUP_MEMBER_LEAVE",
      actorId: profile.id,
      targetUserId: profile.id,
      memberEpoch: nextEpoch,
      lamportTs: nextLamport,
      createdAt: now,
      data: {},
    });

    const updatedSelf: GroupMemberRecord = {
      ...selfMember,
      state: "LEFT",
      stateEpoch: nextEpoch,
      stateLamportTs: nextLamport,
      updatedBy: profile.id,
      lastEventId: eventId,
      updatedAt: now,
    };

    await GroupRepository.recordGroupEvent(toEventRecord(event));
    await GroupRepository.upsertMemberWithCrdt(updatedSelf);
    await GroupRepository.setGroupLocalStatus(groupId, "LEFT", now);
    await this.appendSystemMessage(
      groupId,
      profile.id,
      `${profile.displayName} left the group`
    );

    const payload: GroupEventPayload = {
      groupId,
      event,
      targetMember: toGroupMemberSnapshot(updatedSelf),
    };
    const connectedIds = getConnectedGroupPeerIds(members, profile.id);
    await Promise.allSettled(
      connectedIds.map((peerId) =>
        NetworkingCoordinator.sendEnvelopeToPeer(
          peerId,
          createEnvelope({
            type: "GROUP_MEMBER_LEAVE",
            senderId: profile.id,
            recipientId: peerId,
            conversationId: groupId,
            payload,
          })
        )
      )
    );

    await useGroupStore.getState().refreshAll();
    await useGroupStore.getState().loadGroupDetail(groupId);
  },

  async updateGroupMeta(
    groupId: string,
    updates: {
      name: string;
      avatarValue: string;
      invitePolicy: GroupInvitePolicy;
    }
  ): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile) return;

    const group = await GroupRepository.getGroupById(groupId);
    const members = await GroupRepository.getMembers(groupId);
    if (!group || group.localStatus !== "ACTIVE") return;

    const role = getEffectiveRole(members, profile.id);
    if (!role || (group.invitePolicy === "ADMIN_ONLY" && role === "MEMBER")) {
      throw new Error("Only admins can edit group details.");
    }

    const trimmedName = updates.name.trim().slice(0, 40);
    if (!trimmedName) return;

    const now = Date.now();
    const nextLamport = Math.max(group.lamportClock, group.metaLamportTs) + 1;
    const eventId = Crypto.randomUUID();

    const event = await signGroupEvent({
      groupId,
      eventId,
      eventType: "GROUP_META_UPDATE",
      actorId: profile.id,
      targetUserId: null,
      memberEpoch: 0,
      lamportTs: nextLamport,
      createdAt: now,
      data: {
        name: trimmedName,
        avatarType: "emoji",
        avatarValue: updates.avatarValue,
        invitePolicy: updates.invitePolicy,
      },
    });

    await GroupRepository.recordGroupEvent(toEventRecord(event));
    await GroupRepository.updateGroupMetadataLww({
      groupId,
      name: trimmedName,
      avatarType: "emoji",
      avatarValue: updates.avatarValue,
      invitePolicy: updates.invitePolicy,
      metaLamportTs: nextLamport,
      metaUpdatedBy: profile.id,
      updatedAt: now,
    });

    if (trimmedName !== group.name) {
      await this.appendSystemMessage(
        groupId,
        profile.id,
        `${profile.displayName} renamed group to ${trimmedName}`
      );
    }

    const payload: GroupEventPayload = { groupId, event };
    const connectedIds = getConnectedGroupPeerIds(members, profile.id);
    await Promise.allSettled(
      connectedIds.map((peerId) =>
        NetworkingCoordinator.sendEnvelopeToPeer(
          peerId,
          createEnvelope({
            type: "GROUP_META_UPDATE",
            senderId: profile.id,
            recipientId: peerId,
            conversationId: groupId,
            payload,
          })
        )
      )
    );

    await useGroupStore.getState().refreshAll();
    await useGroupStore.getState().loadGroupDetail(groupId);
  },

  async sendGroupTextMessage(
    groupId: string,
    rawContent: string
  ): Promise<GroupMessageRecord | null> {
    const profile = useAppStore.getState().profile;
    if (!profile) return null;

    const content = rawContent.trim();
    if (!content) return null;

    const group = await GroupRepository.getGroupById(groupId);
    if (!group || group.localStatus !== "ACTIVE") return null;

    const members = await GroupRepository.getActiveMembers(groupId);
    const recipientIds = members
      .filter((m) => m.userId !== profile.id)
      .map((m) => m.userId);

    const { lamportTs, senderSeq } =
      await GroupRepository.allocateLocalMessageMeta(groupId, profile.id);
    const messageId = Crypto.randomUUID();
    const now = Date.now();

    const canonical = await buildCanonicalGroupMessageSignString({
      groupId,
      messageId,
      originSenderId: profile.id,
      senderSeq,
      lamportTs,
      createdAt: now,
      messageType: "text",
      content,
    });
    const originSignature = await NativePulseApisModule.signData(canonical);

    const record: GroupMessageRecord = {
      id: messageId,
      groupId,
      senderId: profile.id,
      senderSeq,
      lamportTs,
      messageType: "text",
      content,
      fileId: null,
      originSignature,
      receivedViaRelay: false,
      localReadAt: now,
      createdAt: now,
      receivedAt: now,
    };

    await GroupRepository.insertGroupMessageIdempotent(record, recipientIds);

    const payload: GroupMessagePayload = {
      groupId,
      messageId,
      originSenderId: profile.id,
      senderSeq,
      lamportTs,
      createdAt: now,
      messageType: "text",
      content,
      originSignature,
    };

    // Refresh UI immediately before awaiting fan-out so local send feels instant.
    await useGroupStore.getState().loadGroupDetail(groupId);
    void useGroupStore.getState().refreshGroups();

    const connectedIds = getConnectedGroupPeerIds(members, profile.id);
    await Promise.allSettled(
      connectedIds.map((peerId) =>
        NetworkingCoordinator.sendEnvelopeToPeer(
          peerId,
          createEnvelope({
            type: "GROUP_MESSAGE",
            senderId: profile.id,
            recipientId: peerId,
            conversationId: groupId,
            payload,
          })
        )
      )
    );

    return record;
  },

  async appendSystemMessage(
    groupId: string,
    actorId: string,
    text: string
  ): Promise<void> {
    const { lamportTs, senderSeq } =
      await GroupRepository.allocateLocalMessageMeta(groupId, actorId);
    const now = Date.now();
    await GroupRepository.insertGroupMessageIdempotent({
      id: Crypto.randomUUID(),
      groupId,
      senderId: actorId,
      senderSeq,
      lamportTs,
      messageType: "system",
      content: text,
      fileId: null,
      originSignature: "local-system",
      receivedViaRelay: false,
      localReadAt: now,
      createdAt: now,
      receivedAt: now,
    });
  },

  async markGroupRead(groupId: string): Promise<void> {
    const profile = useAppStore.getState().profile;
    if (!profile) return;

    const now = Date.now();
    const readWatermarks = await GroupRepository.markGroupMessagesLocallyRead(
      groupId,
      now
    );
    await useGroupStore.getState().refreshGroups();

    if (Object.keys(readWatermarks).length === 0) return;

    const members = await GroupRepository.getActiveMembers(groupId);
    const connectedIds = getConnectedGroupPeerIds(members, profile.id);
    const payload: GroupReadReceiptPayload = {
      groupId,
      readerId: profile.id,
      readWatermarks,
      readAt: now,
    };

    await Promise.allSettled(
      connectedIds.map((peerId) =>
        NetworkingCoordinator.sendEnvelopeToPeer(
          peerId,
          createEnvelope({
            type: "GROUP_READ_RECEIPT",
            senderId: profile.id,
            recipientId: peerId,
            conversationId: groupId,
            payload,
          })
        )
      )
    );
  },
};
