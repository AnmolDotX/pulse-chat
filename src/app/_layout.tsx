import { useEffect } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useAppStore } from "@/core/state/appStore";
import { Colors } from "@/theme/colors";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const isBootstrapped = useAppStore((s) => s.isBootstrapped);
  const bootstrapError = useAppStore((s) => s.bootstrapError);
  const onboardingCompleted = useAppStore((s) => s.onboardingCompleted);
  const bootstrap = useAppStore((s) => s.bootstrap);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    if (isBootstrapped) {
      void SplashScreen.hideAsync();
    }
  }, [isBootstrapped]);

  if (!isBootstrapped) {
    return null;
  }

  if (bootstrapError) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorTitle}>Unable to start Pulse</Text>
        <Text style={styles.errorMessage}>{bootstrapError}</Text>
        <Pressable style={styles.retryButton} onPress={() => void bootstrap()}>
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={!onboardingCompleted}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>

        <Stack.Protected guard={onboardingCompleted}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="dev-nearby"
            options={{
              headerShown: true,
              title: "Stage 0 Nearby Bench",
            }}
          />
        </Stack.Protected>
      </Stack>
    </>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    backgroundColor: Colors.light.background,
    gap: 12,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: Colors.light.textPrimary,
  },
  errorMessage: {
    fontSize: 14,
    color: Colors.light.textSecondary,
    textAlign: "center",
  },
  retryButton: {
    marginTop: 8,
    backgroundColor: Colors.light.accent,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
  },
  retryText: {
    color: Colors.light.accentText,
    fontWeight: "600",
    fontSize: 15,
  },
});
