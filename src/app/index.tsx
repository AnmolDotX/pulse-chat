import { Stack } from "expo-router";
import { StyleSheet, Text, View } from "react-native";

export default function Index() {
  return (
    <Stack.Screen options={{ title: "random test" }}>
      <View style={styles.container}>
        <Text>Coming Soon Darling 😘</Text>
      </View>
    </Stack.Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
