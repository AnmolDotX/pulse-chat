import { TopTabs } from "expo-router/js-top-tabs";
import { FloatingTabBar } from "@/components/FloatingTabBar";
import { useTheme } from "@/theme/useTheme";

export default function TabsLayout() {
  const { colors } = useTheme();

  return (
    <TopTabs
      tabBarPosition="bottom"
      screenOptions={{
        swipeEnabled: true,
        animationEnabled: true,
        sceneStyle: { backgroundColor: colors.background },
      }}
      tabBar={(props) => <FloatingTabBar {...props} />}
    >
      <TopTabs.Screen name="index" options={{ title: "Radar" }} />
      <TopTabs.Screen name="chats" options={{ title: "Chats" }} />
      <TopTabs.Screen name="alerts" options={{ title: "Requests" }} />
      <TopTabs.Screen name="profile" options={{ title: "Profile" }} />
    </TopTabs>
  );
}
