<div align="center">
  <img src="./assets/logo/pulse-logo-clean.png" alt="Pulse logo" width="84" height="84" />
  <h1>Pulse</h1>
  <p>
    <strong>Offline-First Peer-to-Peer Messaging &amp; Resumable File Sharing for Android</strong><br />
    <em>No internet. No SIM card. No accounts. No servers. Just nearby devices communicating directly.</em>
  </p>
  <p>
    <a href="https://pulse.zarasana.com"><strong>🌐 Website (pulse.zarasana.com)</strong></a>
    &nbsp;·&nbsp;
    <a href="./docs/README.mdx"><strong>📚 Architecture &amp; Docs</strong></a>
    &nbsp;·&nbsp;
    <a href="./docs/roadmap/todo.mdx"><strong>🗺 Roadmap</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/AnmolDotX/pulse-chat/releases"><strong>📦 Releases</strong></a>
  </p>
</div>

<p align="center">
  <img src="./website/public/images/og-cover.jpg" alt="Pulse hero showcase with Android Radar discovery preview" width="100%" />
</p>

---

## 🌟 Overview

**Pulse** enables nearby Android phones to discover each other, establish encrypted direct peer-to-peer links over **Bluetooth, BLE, and Wi-Fi Direct** (via Google Nearby Connections), exchange 1-to-1 messages, and transfer files in resumable **256 KB SHA-256 verified chunks** — with zero internet connectivity, cellular signal, phone numbers, or cloud infrastructure.

---

## 🧠 Engineering Highlights (For Tech Leads & Reviewers)

- **Custom Expo Kotlin Native Module (`modules/native-pulse-apis/`):** Built an Expo Modules API bridge in Kotlin wrapping `play-services-nearby:19.3.0`, hardware-backed **Android Keystore EC P-256** (`KeystoreIdentityManager.kt`), OS radio/permission probes (`getRadioStatus`, Bluetooth/Wi-Fi/Location prompts), and streaming chunk I/O (`NativeFileStorage.kt`).
- **Zero-OOM Streaming File Transfers:** Instead of loading multi-megabyte files as JS base64 strings, `NativeFileStorage.kt` slices 256 KB chunks via `RandomAccessFile`, verifies per-chunk + full-file **SHA-256** checksums, streams over Nearby `Payload.fromFile`, and persists per-chunk checkpoints in SQLite (`file_chunks`) for automatic resume across disconnects.
- **Local-First SQLite + Serialized Transaction Queue:** SQLite (`expo-sqlite` in `WAL` mode with `foreign_keys = ON`) is the single source of truth. `DatabaseManager.runInTransaction()` serializes async writes so concurrent network ACKs, read receipts, and file-chunk updates never collide.
- **Serverless Sync & Idempotency:** Deterministic `conversation_id` (`[a, b].sort().join("::")`), monotonic per-sender `sender_sequence`, `INSERT OR IGNORE` deduplication, and `SYNC_REQUEST` / chunked `SYNC_RESPONSE` catch-up under the 32 KB control payload limit.
- **TOFU Security & Unpair Protocol:** Every peer pins its public key on first handshake (Trust-On-First-Use) with mismatch warnings. `Forget Device` sends `PEER_UNPAIRED` to revoke trust (`is_trusted = 0`) cleanly on both sides without wiping the remote user's own history.
- **60–120fps Borderless Tonal UI:** Monochrome frosted-white (light) and obsidian (dark) bento-tile surfaces, outside-to-inside SVG dot-logo splash animation, floating obsidian dock, Reanimated UI-thread radar rings, draggable `Gesture.Pan` Connected Devices sheet, WhatsApp-style voice notes, and `FlashList` message threads.

---

## ✨ Key Features

- 📴 **100% Offline & Accountless:** Generates a local UUID + Android Keystore EC P-256 keypair offline — no phone number, email, or OTP.
- 🎯 **Radar Discovery & Alerts:** Real-time animated radar for unconnected nearby phones, explicit top-right **Alerts** consent with verification digits, and a **Connected devices** drawer with live in-range status and one-tap **Reconnect**.
- 💬 **Reliable 1-to-1 Messaging:** Offline outbox, 3-state delivery ticks (`PENDING` / `DELIVERED` / `READ`), search, and automatic delta sync on reconnect.
- 📎 **WhatsApp-Style In-Chat Media & Files:**
  - **Gallery & Camera** (`expo-image-picker`, compressed `0.72` by default) with inline chat thumbnails and a fullscreen lightbox.
  - **File** (`expo-document-picker`, full original quality) + **Contact** card sharing.
  - **Explicit Accept / Decline**, live `%` + `KB/s` / `MB/s` speed, and **Pause / Resume / Cancel** directly inside chat bubbles.

---

## 🛠 Tech Stack

| Layer | Technology |
| --- | --- |
| **Mobile App** | React Native `0.88.1` · Expo SDK `58` · Expo Router `~58.0` · TypeScript |
| **Native Android** | Kotlin Expo Module · Google Nearby Connections (`19.3.0`) · Android Keystore |
| **Persistence** | `expo-sqlite` (WAL + FK + migrations) · Zod v4 schema validation |
| **State & Lists** | Zustand `5` · `@shopify/flash-list` v2 · Reanimated `4.7` · Gesture Handler `3.3` |
| **Companion Site** | Astro `5` + React `19` SSG · Sharp AVIF/WebP pipeline · Vercel (`pulse.zarasana.com`) |

---

## 🏗 Architecture & Documentation

```text
┌──────────────────────────────────────────────────────────┐
│                   PRESENTATION LAYER                     │
│        Radar • Chats • In-Chat Media • Profile           │
│     Expo Router · Reanimated · Gesture Handler · FlashList│
└────────────────────────────┬─────────────────────────────┘
                             │
┌────────────────────────────▼─────────────────────────────┐
│                   APPLICATION LAYER                      │
│  NetworkingCoordinator · SyncCoordinator · FileTransfer  │
└──────────────┬───────────────────────────┬───────────────┘
               │                           │
┌──────────────▼──────────────┐ ┌──────────▼───────────────┐
│     SQLITE PERSISTENCE      │ │   P2P TRANSPORT BRIDGE   │
│  users · messages · files   │ │  P2PTransport Interface  │
│  Serialized txQueue (WAL)   │ └──────────┬───────────────┘
└─────────────────────────────┘            │
                                ┌──────────▼───────────────┐
                                │   KOTLIN NATIVE MODULE   │
                                │ Nearby Connections SDK   │
                                │ Keystore · FileStorage   │
                                └──────────────────────────┘
```

### Deep-dive docs (`docs/`)

| Document | What's inside |
| --- | --- |
| [Transport Research](./docs/system-design/01-transport-research.mdx) | Why Google Nearby Connections beat raw BLE and Wi-Fi Direct |
| [Native Module Strategy](./docs/system-design/02-native-module-strategy.mdx) | Why a local Kotlin Expo Module instead of third-party wrappers |
| [High-Level Design (HLD)](./docs/system-design/03-hld.mdx) | End-to-end system boundaries, storage, and security model |
| [Stage 0–4 LLDs](./docs/system-design/lld/stage-4-file-sharing.mdx) | Transport, SQLite/Keystore, Radar/Handshake, Messaging/Sync, and File Sharing specs |
| [Implementation Walkthroughs](./docs/implementation-walkthrough/05-stage-4-in-chat-file-sharing.mdx) | File-by-file build notes, real device bugs fixed, and interview talking points |
| [UI/UX Design Decisions](./docs/uiux-design-decisions/01-design-language.mdx) | Borderless tonal palette, split floating nav, and peer lifecycle UX |

---

## 🗺 Development Roadmap

- [x] **Pre-work:** Template cleanup, `expo-dev-client` setup, RN learning app.
- [x] **Stage 0:** Nearby Connections P2P feasibility & radio readiness (verified on Vivo V2356 + Motorola Edge 60 Pro).
- [x] **Stage 1:** SQLite WAL schema, Android Keystore EC P-256 identity, `PermissionManager`, onboarding.
- [x] **Stage 2:** Floating nav, Radar discovery, Alerts modal, `HELLO`/`HELLO_ACK` TOFU handshake, theme switcher.
- [x] **Stage 3:** Offline 1-to-1 messaging, monotonic `sender_sequence`, delta sync, `PEER_UNPAIRED` trust revocation.
- [x] **Stage 4:** Resumable 256 KB SHA-256 chunked file & image sharing inside chat with live speed & lightbox.
- [ ] **Stage 5 (Next):** Smooth 60–120fps tab transitions, post-accept chat redirect, quick chat from Connected sheet, foreground service, and backoff hardening.
- [ ] **Stage 6:** Signed release APK, Play Store data safety declarations, and public v1.0 release.

Full checklist: [`docs/roadmap/todo.mdx`](./docs/roadmap/todo.mdx)

---

## 🚀 Getting Started

### Prerequisites
- Node.js `v20+` and `pnpm`
- Android SDK & **two physical Android devices** (Nearby Connections requires real Bluetooth + Wi-Fi hardware)

### Run locally (Dev Client + Metro)

```bash
git clone https://github.com/AnmolDotX/pulse-chat.git
cd pulse-chat
pnpm install

# Regenerate Android native project & build onto connected device
pnpm exec expo prebuild --platform android --clean
pnpm run android:device
```

### Build a lightweight standalone APK (`arm64-v8a`, no Metro required)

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

## 📄 License

MIT License — see [`LICENSE`](./LICENSE) for details. Built by [Anmol Kumar](https://github.com/AnmolDotX) · Zarasana Labs.
