import { Platform, StyleSheet, Text, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "@/theme/useTheme";

export default function TransfersPlaceholderScreen() {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPadding = Math.max(insets.bottom + 8, 16) + 78;

  return (
    <SafeAreaView
      edges={["top"]}
      style={[styles.safeArea, { backgroundColor: colors.background }]}
    >
      <StatusBar style={isDark ? "light" : "dark"} />
      <View style={[styles.container, { paddingBottom: bottomPadding }]}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          Transfers
        </Text>
        <View
          style={[styles.card, { backgroundColor: colors.surface }]}
        >
          <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
            No file transfers yet
          </Text>
          <Text style={[styles.cardBody, { color: colors.textSecondary }]}>
            Resumable 256 KB chunked file transfers with SHA-256 verification
            will be built in Stage 4.
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  container: { flex: 1, paddingHorizontal: 20, paddingTop: 16, gap: 16 },
  title: { fontSize: 30, fontWeight: "800" },
  card: {
    borderRadius: 20,
    padding: 20,
    gap: 6,
    ...Platform.select({
      android: { elevation: 2 },
      ios: {
        shadowColor: "#000",
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
    }),
  },
  cardTitle: { fontSize: 16, fontWeight: "700" },
  cardBody: { fontSize: 14, lineHeight: 20 },
});
