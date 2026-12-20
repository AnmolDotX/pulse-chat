import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Colors } from "@/theme/colors";

const theme = Colors.light;

export default function ChatsPlaceholderScreen() {
  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        <Text style={styles.title}>Messages</Text>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>No conversations yet</Text>
          <Text style={styles.cardBody}>
            Offline 1-to-1 messaging, delivery receipts, and reconnect sync will
            be built in Stage 3.
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.background },
  container: { flex: 1, paddingHorizontal: 20, paddingTop: 16, gap: 16 },
  title: { fontSize: 30, fontWeight: "800", color: theme.textPrimary },
  card: {
    backgroundColor: theme.surface,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: theme.border,
    gap: 6,
  },
  cardTitle: { fontSize: 16, fontWeight: "700", color: theme.textPrimary },
  cardBody: { fontSize: 14, lineHeight: 20, color: theme.textSecondary },
});
