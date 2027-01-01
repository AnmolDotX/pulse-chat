<div align="center">
  <img src="./assets/logo/pulse-logo-clean.png" alt="Pulse logo" width="84" height="84" />
  <h1>Pulse</h1>
  <p>
    <strong>Offline-First Peer-to-Peer Messaging, Group Chat &amp; Resumable File Sharing for Android</strong><br />
    <em>No internet. No SIM card. No accounts. No servers. Just nearby devices communicating directly.</em>
  </p>
  <p>
    <a href="https://pulse.zarasana.com"><strong>Website (pulse.zarasana.com)</strong></a>
    &nbsp;·&nbsp;
    <a href="./docs/README.mdx"><strong>Architecture &amp; Docs</strong></a>
    &nbsp;·&nbsp;
    <a href="./docs/roadmap/todo.mdx"><strong>Roadmap</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/AnmolDotX/pulse-chat/releases"><strong>Releases</strong></a>
  </p>
</div>

<p align="center">
  <img src="./website/public/images/og-cover.jpg" alt="Pulse landing page preview showcasing offline peer-to-peer radar and messaging" width="100%" />
</p>

---

## Overview

**Pulse** lets nearby Android phones discover each other, establish encrypted direct peer-to-peer links over **Bluetooth, BLE, and Wi-Fi Direct** (via Google Nearby Connections `Strategy.P2P_CLUSTER`), exchange **1-to-1 and offline group messages**, send **voice notes**, and transfer files in resumable **256 KB SHA-256 verified chunks** — with zero internet connectivity, cellular signal, phone numbers, or cloud chat servers.

---

## Engineering Highlights

- **Custom Kotlin Expo Native Module (`modules/native-pulse-apis/`):** Wraps `play-services-nearby:19.3.0`, hardware-backed **Android Keystore EC P-256** (`KeystoreIdentityManager.kt`), OS radio/permission probes (`getRadioStatus`, Bluetooth/Wi-Fi/Location prompts), `PulseTransferForegroundService` (`dataSync` with `FOREGROUND_SERVICE_IMMEDIATE`), and streaming chunk I/O (`NativeFileStorage.kt`).
- **Offline Group Chat (`Strategy.P2P_CLUSTER`):** Leaderless multi-device rooms with hybrid causal ordering `(lamportTs, senderSeq, originSenderId)`, hardware-backed **ECDSA origin signatures** on membership and message events, gossip delta sync across reconnecting subsets, and peer-assisted group file transfers.
- **Zero-OOM Streaming File Transfers:** `NativeFileStorage.kt` slices 256 KB chunks via `RandomAccessFile`, verifies per-chunk and full-file **SHA-256** checksums, streams over Nearby `Payload.fromFile`, and persists SQLite checkpoints (`file_chunks`) for automatic resume across disconnects.
- **Local-First SQLite + Serialized Transaction Queue:** `expo-sqlite` (`WAL` mode + `foreign_keys = ON`) is the single source of truth. `DatabaseManager.runInTransaction()` serializes async writes so concurrent network ACKs, typing events, group gossip syncs, and chunk commits never collide.
- **TOFU Security & Symmetric Unpair:** Every peer pins its EC P-256 public key on first handshake (`HELLO` / `HELLO_ACK`) with key-mismatch warnings. `Forget Device` sends `PEER_UNPAIRED` for a clean symmetric wipe on both devices.
- **Dark-Only GPU Skia UI (60–120fps):** Custom **Skia SkSL RuntimeEffect shader orbs** (`@shopify/react-native-skia`) and themes, single-canvas GPU Skia splash screen, Reanimated + Gesture Handler UI-thread navigation and Radar sheet, WhatsApp-grade chat bubbles, real-time `TYPING` indicators, and configurable `expo-haptics` feedback.
- **Self-Hosted Code-Signed Expo Updates OTA & Play Store CI/CD:** Zero-dependency Node 24 Docker manifest server (`ota-server/`) behind Cloudflare Origin CA 443-only Nginx, immutable bundle assets on GitHub Releases, RSA-SHA256 SFV code signing (`plugins/withOtaCodeSigning.js`), `@expo/fingerprint` runtime versions, and GitHub Actions `.aab` / OTA / rollback workflows.

---

## Key Features

- **100% Offline & Accountless:** Generates a local UUID + Android Keystore EC P-256 keypair offline — no phone number, email, or OTP.
- **Radar Discovery & Alerts:** Real-time animated radar with GPU shader orbs, explicit top-right **Alerts** consent with verification digits, and a draggable **Connected devices** drawer with live in-range status and one-tap **Reconnect** or **Open Chat**.
- **1-to-1 & Offline Group Messaging:** Offline outbox, 3-state delivery ticks (`PENDING` / `DELIVERED` / `READ`), live typing indicators, search, causal group ordering, and automatic delta/gossip sync when peers come back in range.
- **In-Chat Media, Voice Notes & Resumable Files:**
  - **Voice Notes** (`expo-audio`) with inline waveform playback and receiver Accept / Decline.
  - **Gallery & Camera** (`expo-image-picker`) with inline thumbnails and fullscreen lightbox.
  - **Full-Quality Files** (`expo-document-picker`) + **Contact** cards with live `%` and `KB/s` / `MB/s` speed, Pause / Resume / Cancel, and foreground transfer notifications.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Mobile App** | React Native `0.88.1` · Expo SDK `58` · Expo Router `~58.0` · TypeScript `6` |
| **Native Android** | Kotlin Expo Module · Google Nearby Connections (`19.3.0`) · Android Keystore · `PulseTransferForegroundService` |
| **Graphics & Motion** | `@shopify/react-native-skia` (SkSL shaders) · Reanimated `4.7` · Gesture Handler `3.3` · `expo-haptics` |
| **Persistence & Validation** | `expo-sqlite` (WAL + FK + migrations) · Zod `4` protocol schemas · `expo-audio` |
| **State & Lists** | Zustand `5` · `@shopify/flash-list` v2 |
| **OTA & Release Pipeline** | `expo-updates` · `@expo/fingerprint` · Zero-dep Node 24 Docker (`ota-server/`) · RSA-SHA256 SFV signing · GitHub Actions + Releases |
| **Companion Website** | Astro `5` + React `19` SSG · WebGL2 hero shaders · Sharp AVIF/WebP pipeline · Vercel (`pulse.zarasana.com`) |

---

## Architecture & Documentation

```text
┌────────────────────────────────────────────────────────────────┐
│                       PRESENTATION LAYER                       │
│   Radar (Skia Orbs) • 1-to-1 & Group Chats • Media • Profile   │
│  Expo Router · Skia SkSL · Reanimated · Gesture Handler · List │
└───────────────────────────────┬────────────────────────────────┘
                                │
┌───────────────────────────────▼────────────────────────────────┐
│                       APPLICATION LAYER                        │
│  NetworkingCoordinator · SyncCoordinator · GroupMessaging      │
│  FileTransferService   · GroupFileTransfer · HapticsManager    │
└───────────────┬──────────────────────────────┬─────────────────┘
                │                              │
┌───────────────▼───────────────┐  ┌───────────▼─────────────────┐
│      SQLITE PERSISTENCE       │  │    P2P TRANSPORT BRIDGE     │
│ users · messages · groups     │  │   P2PTransport Interface    │
│ files · file_chunks · WAL     │  └───────────┬─────────────────┘
└───────────────────────────────┘              │
                                   ┌───────────▼─────────────────┐
                                   │    KOTLIN NATIVE MODULE     │
                                   │ Nearby Connections (Cluster)│
                                   │ Keystore · FileStorage · FGS│
                                   └─────────────────────────────┘
```

### Deep-Dive Documentation (`docs/`)

| Document | What's inside |
| --- | --- |
| [Documentation Index](./docs/README.mdx) | Full reading order, folder map, and stage-by-stage status |
| [Roadmap & Live Checklist](./docs/roadmap/todo.mdx) | Shipped milestones, active Play Store & IP tasks, and upcoming star features |
| [Transport Research](./docs/system-design/01-transport-research.mdx) | Why Google Nearby Connections beat raw BLE and Wi-Fi Direct |
| [Native Module Strategy](./docs/system-design/02-native-module-strategy.mdx) | Why a local Kotlin Expo Module instead of third-party wrappers |
| [High-Level Design (HLD)](./docs/system-design/03-hld.mdx) | End-to-end system boundaries, storage, group sync, OTA, and security model |
| [LLD: Resumable File Sharing](./docs/system-design/lld/stage-4-file-sharing.mdx) | 256 KB native chunking, SHA-256 verification, and checkpoint resume |
| [LLD: Offline Group Chat](./docs/system-design/lld/stage-6-group-chat.mdx) | `P2P_CLUSTER` membership, causal ordering, ECDSA signatures, and gossip sync |
| [LLD: Self-Hosted OTA & Release Pipeline](./docs/system-design/lld/stage-7-ota-and-release-pipeline.mdx) | Code-signed Expo Updates Protocol v1, Docker manifest server, and Play Store CI/CD |
| [Walkthrough: Stage 6 — Offline Group Chat](./docs/implementation-walkthrough/07-stage-6-offline-group-chat.mdx) | Schema, signed envelopes, gossip convergence, peer-assisted files, and bugs fixed |
| [Walkthrough: Stage 7 — Skia Shaders & Craft](./docs/implementation-walkthrough/08-stage-7-shaders-redesign-and-messaging-craft.mdx) | Dark-only SkSL orb shaders, 120fps motion, typing indicators, haptics, and chat bubbles |
| [Walkthrough: Stage 8 — OTA & Play Release](./docs/implementation-walkthrough/09-stage-8-self-hosted-ota-and-play-release.mdx) | Docker OTA server, SFV code signing, GitHub Actions `.aab` pipeline, and FGS compliance |
| [UI/UX Design Decisions](./docs/uiux-design-decisions/01-design-language.mdx) | Obsidian visual language, floating dock, and peer lifecycle UX |

---

## Getting Started

### Prerequisites
- Node.js `v20+` and `pnpm`
- Android SDK & **two physical Android devices** (Nearby Connections requires real Bluetooth + Wi-Fi hardware)

### Run locally (Dev Client + Metro)

```bash
git clone https://github.com/AnmolDotX/pulse-chat.git
cd pulse-chat
pnpm install

# Regenerate Android native project & build onto a connected device
pnpm exec expo prebuild --platform android --clean
pnpm run android:device
```

### Build a standalone release APK (`arm64-v8a`, no Metro required)

```bash
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
adb install -r app/build/outputs/apk/release/app-release.apk
```

### Run the companion website (`website/`)

```bash
pnpm --dir website install --ignore-workspace
pnpm --dir website run dev
```

---

## License

MIT License — see [`LICENSE`](./LICENSE) for details. Built by [Anmol Kumar](https://github.com/AnmolDotX) · Zarasana Labs.
