import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { AnimatedSplash } from "@/components/AnimatedSplash";
import { InAppNotificationBanner } from "@/components/InAppNotificationBanner";
import { NetworkingCoordinator } from "@/core/networking/NetworkingCoordinator";
import { useAppStore } from "@/core/state/appStore";
import { FileTransferService } from "@/core/sync/FileTransferService";
import { GroupFileTransferService } from "@/core/sync/GroupFileTransferService";
import { GroupSyncCoordinator } from "@/core/sync/GroupSyncCoordinator";
import { SyncCoordinator } from "@/core/sync/SyncCoordinator";
import { useTheme } from "@/theme/useTheme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const { colors, isDark } = useTheme();
  const [splashDone, setSplashDone] = useState(false);
  const isBootstrapped = useAppStore((s) => s.isBootstrapped);
  const bootstrapError = useAppStore((s) => s.bootstrapError);
  const onboardingCompleted = useAppStore((s) => s.onboardingCompleted);
  const bootstrap = useAppStore((s) => s.bootstrap);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    if (!onboardingCompleted) return;
    SyncCoordinator.start();
    GroupSyncCoordinator.start();
    FileTransferService.start();
    GroupFileTransferService.start();
    const detachLifecycle = NetworkingCoordinator.attachLifecycleListener(
      () =>
        FileTransferService.hasActiveTransfers() ||
        GroupFileTransferService.hasActiveTransfers()
    );
    return detachLifecycle;
  }, [onboardingCompleted]);

  if (!isBootstrapped) {
    return (
      <GestureHandlerRootView style={styles.flex}>
        <AnimatedSplash
          readyToDismiss={false}
          onFinish={() => setSplashDone(true)}
        />
      </GestureHandlerRootView>
    );
  }

  if (bootstrapError) {
    return (
      <GestureHandlerRootView style={styles.flex}>
        <View
          style={[
            styles.errorContainer,
            { backgroundColor: colors.background },
          ]}
        >
          <Text style={[styles.errorTitle, { color: colors.textPrimary }]}>
            Unable to start Pulse
          </Text>
          <Text style={[styles.errorMessage, { color: colors.textSecondary }]}>
            {bootstrapError}
          </Text>
          <Pressable
            style={[styles.retryButton, { backgroundColor: colors.accent }]}
            onPress={() => void bootstrap()}
          >
            <Text style={[styles.retryText, { color: colors.accentText }]}>
              Retry
            </Text>
          </Pressable>
        </View>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={styles.flex}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={!onboardingCompleted}>
          <Stack.Screen name="(onboarding)" />
        </Stack.Protected>

        <Stack.Protected guard={onboardingCompleted}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="alerts"
            options={{
              presentation: "modal",
              animation: "slide_from_bottom",
            }}
          />
          <Stack.Screen
            name="peer/[id]"
            options={{
              presentation: "formSheet",
              sheetAllowedDetents: [0.55, 0.85],
            }}
          />
          <Stack.Screen
            name="chat/[id]"
            options={{
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="group/create"
            options={{
              presentation: "modal",
              animation: "slide_from_bottom",
            }}
          />
          <Stack.Screen
            name="group/[id]/index"
            options={{
              animation: "slide_from_right",
            }}
          />
          <Stack.Screen
            name="group/[id]/info"
            options={{
              presentation: "formSheet",
              sheetAllowedDetents: [0.65, 0.92],
            }}
          />
        </Stack.Protected>
      </Stack>
      {onboardingCompleted ? <InAppNotificationBanner /> : null}
      {!splashDone ? (
        <AnimatedSplash
          readyToDismiss={isBootstrapped}
          onFinish={() => setSplashDone(true)}
        />
      ) : null}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  errorContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: "700",
  },
  errorMessage: {
    fontSize: 14,
    textAlign: "center",
  },
  retryButton: {
    marginTop: 8,
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 999,
  },
  retryText: {
    fontWeight: "600",
    fontSize: 15,
  },
});
