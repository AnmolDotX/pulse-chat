import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { GroupRepository } from "@/core/database/repositories/GroupRepository";
import type {
  GroupMemberRecord,
  GroupMessageRecord,
  GroupReceiptRecord,
} from "@/core/types/models";
import { useTheme } from "@/theme/useTheme";

interface Props {
  message: GroupMessageRecord | null;
  members: GroupMemberRecord[];
  onClose: () => void;
}

function formatTime(ts: number | null): string {
  if (!ts) return "";
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function GroupMessageInfoSheet({ message, members, onClose }: Props) {
  const { colors } = useTheme();
  const [receipts, setReceipts] = useState<GroupReceiptRecord[]>([]);

  useEffect(() => {
    if (!message) {
      setReceipts([]);
      return;
    }
    void GroupRepository.getReceiptsForMessage(message.id).then(setReceipts);
  }, [message]);

  if (!message) return null;

  const memberById = new Map(members.map((m) => [m.userId, m]));
  const readList = receipts.filter((r) => r.status === "READ");
  const deliveredList = receipts.filter((r) => r.status === "DELIVERED");
  const pendingList = receipts.filter((r) => r.status === "PENDING");

  const renderSection = (
    title: string,
    icon: "checkmark-done" | "checkmark" | "time-outline",
    list: GroupReceiptRecord[]
  ) => {
    if (list.length === 0) return null;
    return (
      <View style={styles.section}>
        <View style={styles.sectionHead}>
          <Ionicons name={icon} size={14} color={colors.textMuted} />
          <Text style={[styles.sectionTitle, { color: colors.textMuted }]}>
            {title} ({list.length})
          </Text>
        </View>
        {list.map((r) => {
          const member = memberById.get(r.recipientId);
          const time = r.readAt ?? r.deliveredAt;
          return (
            <View
              key={r.recipientId}
              style={[styles.row, { backgroundColor: colors.surfaceMuted }]}
            >
              <Text style={styles.emoji}>{member?.avatarValue ?? "👤"}</Text>
              <Text
                style={[styles.rowName, { color: colors.textPrimary }]}
                numberOfLines={1}
              >
                {member?.displayName ?? "Member"}
              </Text>
              {time ? (
                <Text style={[styles.rowTime, { color: colors.textMuted }]}>
                  {formatTime(time)}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
    );
  };

  return (
    <Modal
      visible={Boolean(message)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[styles.sheet, { backgroundColor: colors.surface }]}
          onPress={() => undefined}
        >
          <View style={styles.head}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>
              Message info
            </Text>
            <Pressable
              onPress={onClose}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.surfaceMuted },
              ]}
            >
              <Ionicons name="close" size={18} color={colors.textPrimary} />
            </Pressable>
          </View>

          <View
            style={[
              styles.previewBox,
              { backgroundColor: colors.surfaceMuted },
            ]}
          >
            <Text
              style={[styles.previewText, { color: colors.textPrimary }]}
              numberOfLines={3}
            >
              {message.content ?? ""}
            </Text>
            <View style={styles.metaLine}>
              <Text style={[styles.metaText, { color: colors.textMuted }]}>
                Sent {formatTime(message.createdAt)} · Seq #{message.senderSeq}
              </Text>
              {message.receivedViaRelay ? (
                <View
                  style={[styles.relayPill, { backgroundColor: colors.accent }]}
                >
                  <Text
                    style={[styles.relayText, { color: colors.accentText }]}
                  >
                    Synced via relay
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <ScrollView style={styles.scroll} contentContainerStyle={styles.list}>
            {receipts.length === 0 ? (
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                {message.receivedViaRelay
                  ? "This message arrived via another group member and was verified against the sender's security key."
                  : "Received directly from the sender and verified offline."}
              </Text>
            ) : (
              <>
                {renderSection("Read by", "checkmark-done", readList)}
                {renderSection("Delivered to", "checkmark", deliveredList)}
                {renderSection("Pending", "time-outline", pendingList)}
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
    padding: 16,
  },
  sheet: {
    borderRadius: 24,
    padding: 18,
    maxHeight: "72%",
    gap: 14,
  },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  previewBox: {
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
  previewText: {
    fontSize: 14,
    lineHeight: 20,
  },
  metaLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  metaText: {
    fontSize: 11,
    fontVariant: ["tabular-nums"],
  },
  relayPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  relayText: {
    fontSize: 10,
    fontWeight: "700",
  },
  scroll: {
    maxHeight: 260,
  },
  list: {
    gap: 12,
    paddingBottom: 6,
  },
  section: {
    gap: 6,
  },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    gap: 10,
  },
  emoji: {
    fontSize: 16,
  },
  rowName: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
  },
  rowTime: {
    fontSize: 12,
    fontVariant: ["tabular-nums"],
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
  },
});
