import { useEffect, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import NativePulseApisModule from "../../modules/native-pulse-apis/src/NativePulseApisModule";
import type {
  ConnectionInitiatedEvent,
  EndpointFoundEvent,
} from "../../modules/native-pulse-apis/src/NativePulseApis.types";
import { PermissionManager } from "../core/permissions/PermissionManager";

const SERVICE_ID = "com.zarasana.pulsechat";

export default function Stage0FeasibilityScreen() {
  const [localName, setLocalName] = useState(
    () => `Pulse-${Math.floor(100 + Math.random() * 900)}`
  );
  const [permissionsGranted, setPermissionsGranted] = useState(false);
  const [isAdvertising, setIsAdvertising] = useState(false);
  const [isDiscovering, setIsDiscovering] = useState(false);
  const [endpoints, setEndpoints] = useState<EndpointFoundEvent[]>([]);
  const [pendingRequest, setPendingRequest] =
    useState<ConnectionInitiatedEvent | null>(null);
  const [connectedIds, setConnectedIds] = useState<string[]>([]);
  const [messageText, setMessageText] = useState("Hello offline from Pulse!");
  const [logs, setLogs] = useState<string[]>([]);

  const addLog = (msg: string) => {
    const time = new Date().toLocaleTimeString();
    setLogs((prev) => [`[${time}] ${msg}`, ...prev].slice(0, 30));
  };

  useEffect(() => {
    NativePulseApisModule.initialize(SERVICE_ID)
      .then(() => addLog(`Initialized Nearby (${SERVICE_ID})`))
      .catch((e) => addLog(`Init error: ${e.message}`));

    const subs = [
      NativePulseApisModule.addListener("onEndpointFound", (ev) => {
        addLog(`Found: ${ev.endpointName} (${ev.endpointId})`);
        setEndpoints((prev) =>
          prev.some((p) => p.endpointId === ev.endpointId) ? prev : [...prev, ev]
        );
      }),
      NativePulseApisModule.addListener("onEndpointLost", (ev) => {
        addLog(`Lost: ${ev.endpointId}`);
        setEndpoints((prev) =>
          prev.filter((p) => p.endpointId !== ev.endpointId)
        );
      }),
      NativePulseApisModule.addListener("onConnectionInitiated", (ev) => {
        if (!ev.isIncomingConnection) {
          addLog(
            `Initiated outgoing to ${ev.endpointName} (code ${ev.authenticationDigits}) — auto-accepting...`
          );
          NativePulseApisModule.acceptConnection(ev.endpointId).catch((e) =>
            addLog(`Auto-accept failed: ${e.message}`)
          );
          return;
        }
        addLog(
          `Incoming request from ${ev.endpointName} (code ${ev.authenticationDigits})`
        );
        setPendingRequest(ev);
      }),
      NativePulseApisModule.addListener("onConnectionResult", (ev) => {
        addLog(`Connection result (${ev.endpointId}): ${ev.status}`);
        setPendingRequest(null);
        if (ev.status === "CONNECTED") {
          setConnectedIds((prev) =>
            prev.includes(ev.endpointId) ? prev : [...prev, ev.endpointId]
          );
        }
      }),
      NativePulseApisModule.addListener("onDisconnected", (ev) => {
        addLog(`Disconnected: ${ev.endpointId}`);
        setConnectedIds((prev) => prev.filter((id) => id !== ev.endpointId));
      }),
      NativePulseApisModule.addListener("onPayloadReceived", (ev) => {
        addLog(`RX from ${ev.endpointId}: "${ev.data}"`);
      }),
      NativePulseApisModule.addListener("onNetworkError", (ev) => {
        addLog(`Error [${ev.code}]: ${ev.message}`);
        if (ev.message?.includes("8007")) {
          Alert.alert(
            "Bluetooth / Wi-Fi Required",
            "Please turn on Bluetooth and Wi-Fi in your device settings to discover and connect to nearby devices."
          );
        }
      }),
    ];

    return () => {
      subs.forEach((s) => s.remove());
      NativePulseApisModule.stopAllEndpoints().catch(() => {});
    };
  }, []);

  const handlePermissions = async () => {
    const { granted, denied, permanentlyDenied } =
      await PermissionManager.requestAllPermissions();

    if (!granted) {
      setPermissionsGranted(false);
      addLog(`Denied: ${denied.join(", ")}`);
      if (permanentlyDenied) {
        Alert.alert(
          "Permissions Required",
          "Bluetooth, Nearby Wi-Fi, and Location permissions are needed to discover nearby peers. Open Settings to grant them.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Open Settings", onPress: () => PermissionManager.openAppSettings() },
          ]
        );
      }
      return;
    }

    const radios = await PermissionManager.getRadioStatus();
    if (!radios.bluetoothEnabled) {
      addLog("Bluetooth is OFF — requesting enable...");
      await PermissionManager.requestEnableBluetooth();
    }
    if (!radios.wifiEnabled) {
      addLog("Wi-Fi is OFF — opening Wi-Fi panel...");
      Alert.alert("Enable Wi-Fi", "Pulse uses Wi-Fi Direct for fast peer discovery.", [
        { text: "Later", style: "cancel" },
        { text: "Turn On Wi-Fi", onPress: () => PermissionManager.openWifiSettings() },
      ]);
    }
    if (!radios.locationEnabled) {
      addLog("Location service is OFF — opening Location settings...");
      Alert.alert("Enable Location", "Android requires Location services for Nearby discovery.", [
        { text: "Later", style: "cancel" },
        { text: "Open Settings", onPress: () => PermissionManager.openLocationSettings() },
      ]);
    }

    const ready = granted && radios.bluetoothEnabled && radios.wifiEnabled;
    setPermissionsGranted(ready);
    addLog(
      ready
        ? "All permissions & radios ready"
        : `Radios — BT:${radios.bluetoothEnabled} WiFi:${radios.wifiEnabled} Loc:${radios.locationEnabled}`
    );
  };

  const toggleAdvertising = async () => {
    try {
      if (isAdvertising) {
        await NativePulseApisModule.stopAdvertising();
        setIsAdvertising(false);
        addLog("Stopped advertising");
      } else {
        await NativePulseApisModule.startAdvertising(localName);
        setIsAdvertising(true);
        addLog(`Advertising as "${localName}"`);
      }
    } catch (e: any) {
      addLog(`Advertising error: ${e.message}`);
    }
  };

  const toggleDiscovery = async () => {
    try {
      if (isDiscovering) {
        await NativePulseApisModule.stopDiscovery();
        setIsDiscovering(false);
        addLog("Stopped discovery");
      } else {
        await NativePulseApisModule.startDiscovery();
        setIsDiscovering(true);
        addLog("Started discovery...");
      }
    } catch (e: any) {
      addLog(`Discovery error: ${e.message}`);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.heading}>Stage 0 — Nearby P2P Feasibility</Text>

      <View style={styles.card}>
        <Text style={styles.label}>Local Endpoint Name</Text>
        <TextInput
          style={styles.input}
          value={localName}
          onChangeText={setLocalName}
          editable={!isAdvertising}
        />

        <View style={styles.row}>
          <Pressable style={styles.btn} onPress={handlePermissions}>
            <Text style={styles.btnText}>
              {permissionsGranted ? "Permissions OK" : "1. Grant Permissions"}
            </Text>
          </Pressable>
        </View>

        <View style={styles.row}>
          <Pressable
            style={[styles.btn, isAdvertising && styles.activeBtn]}
            onPress={toggleAdvertising}
          >
            <Text style={styles.btnText}>
              {isAdvertising ? "Stop Advertising" : "2. Start Advertising"}
            </Text>
          </Pressable>

          <Pressable
            style={[styles.btn, isDiscovering && styles.activeBtn]}
            onPress={toggleDiscovery}
          >
            <Text style={styles.btnText}>
              {isDiscovering ? "Stop Discovery" : "3. Start Discovery"}
            </Text>
          </Pressable>
        </View>
      </View>

      {pendingRequest && (
        <View style={[styles.card, styles.alertCard]}>
          <Text style={styles.sectionTitle}>
            Connection Request: {pendingRequest.endpointName}
          </Text>
          <Text style={styles.sub}>
            Auth code: {pendingRequest.authenticationDigits}
          </Text>
          <View style={styles.row}>
            <Pressable
              style={[styles.btn, styles.acceptBtn]}
              onPress={() => {
                const id = pendingRequest.endpointId;
                setPendingRequest(null);
                addLog(`Accepting ${pendingRequest.endpointName}...`);
                NativePulseApisModule.acceptConnection(id).catch((e) =>
                  addLog(`Accept failed: ${e.message}`)
                );
              }}
            >
              <Text style={styles.btnText}>Accept</Text>
            </Pressable>
            <Pressable
              style={[styles.btn, styles.rejectBtn]}
              onPress={() => {
                const id = pendingRequest.endpointId;
                setPendingRequest(null);
                addLog(`Rejecting ${pendingRequest.endpointName}...`);
                NativePulseApisModule.rejectConnection(id).catch((e) =>
                  addLog(`Reject failed: ${e.message}`)
                );
              }}
            >
              <Text style={styles.btnText}>Reject</Text>
            </Pressable>
          </View>
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Discovered Endpoints ({endpoints.length})
        </Text>
        {endpoints.map((ep) => (
          <View key={ep.endpointId} style={styles.peerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.peerName}>{ep.endpointName}</Text>
              <Text style={styles.sub}>{ep.endpointId}</Text>
            </View>
            <Pressable
              style={styles.smallBtn}
              onPress={() => {
                addLog(`Requesting connection to ${ep.endpointName}...`);
                NativePulseApisModule.requestConnection(
                  ep.endpointId,
                  localName
                ).catch((e) => addLog(`Request failed: ${e.message}`));
              }}
            >
              <Text style={styles.btnText}>Connect</Text>
            </Pressable>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>
          Connected Peers ({connectedIds.length})
        </Text>
        <TextInput
          style={styles.input}
          value={messageText}
          onChangeText={setMessageText}
          placeholder="Message to send..."
        />
        {connectedIds.map((id) => (
          <View key={id} style={styles.peerRow}>
            <Text style={[styles.peerName, { flex: 1 }]}>{id}</Text>
            <Pressable
              style={styles.smallBtn}
              onPress={() => {
                NativePulseApisModule.sendBytes(id, messageText)
                  .then(() => addLog(`TX to ${id}: "${messageText}"`))
                  .catch((e) => addLog(`Send failed: ${e.message}`));
              }}
            >
              <Text style={styles.btnText}>Send</Text>
            </Pressable>
            <Pressable
              style={[styles.smallBtn, styles.rejectBtn]}
              onPress={() => NativePulseApisModule.disconnect(id)}
            >
              <Text style={styles.btnText}>Disconnect</Text>
            </Pressable>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Event Log</Text>
        {logs.map((line, idx) => (
          <Text key={idx} style={styles.logLine}>
            {line}
          </Text>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#0f172a" },
  content: { padding: 16, gap: 12 },
  heading: { fontSize: 20, fontWeight: "700", color: "#f8fafc" },
  card: {
    backgroundColor: "#1e293b",
    padding: 14,
    borderRadius: 12,
    gap: 10,
  },
  alertCard: { borderWidth: 1, borderColor: "#22c55e" },
  label: { fontSize: 13, color: "#94a3b8", fontWeight: "600" },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: "#f8fafc" },
  sub: { fontSize: 12, color: "#94a3b8" },
  input: {
    backgroundColor: "#0f172a",
    color: "#f8fafc",
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#334155",
  },
  row: { flexDirection: "row", gap: 8 },
  btn: {
    flex: 1,
    backgroundColor: "#2563eb",
    padding: 12,
    borderRadius: 8,
    alignItems: "center",
  },
  activeBtn: { backgroundColor: "#16a34a" },
  acceptBtn: { backgroundColor: "#16a34a" },
  rejectBtn: { backgroundColor: "#dc2626" },
  smallBtn: {
    backgroundColor: "#2563eb",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  btnText: { color: "#ffffff", fontWeight: "600", fontSize: 13 },
  peerRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  peerName: { color: "#f8fafc", fontWeight: "600", fontSize: 14 },
  logLine: { color: "#cbd5e1", fontSize: 12, fontFamily: "monospace" },
});
