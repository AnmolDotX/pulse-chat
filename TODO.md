# Pulse — Implementation Tracker

> **Target:** Android-first Offline P2P Messaging & File Sharing  
> **Design Direction:** Floating bottom-left `Radar` pill + grouped `Transfers / Chats / Profile` pill, top-right `Alerts` panel for connection requests, and separation of **Nearby (Unconnected)** vs **Connected History (with in-range indicator & Forget)**.

---

## Stage 0 — Nearby Connections Native Feasibility (Android)
- [x] Add `com.google.android.gms:play-services-nearby` dependency in `modules/native-pulse-apis/android/build.gradle`
- [x] Add Android permissions (`BLUETOOTH_*`, `NEARBY_WIFI_DEVICES`, `ACCESS_FINE_LOCATION`, `ACCESS_WIFI_STATE`, `CHANGE_WIFI_STATE`) in module `AndroidManifest.xml` / `app.json`
- [x] Structure Kotlin native layer inside `modules/native-pulse-apis/android/src/main/java/expo/modules/nativepulseapis/`:
  - [x] `NearbyConnectionManager.kt` (advertising, discovery, request/accept/reject/disconnect)
  - [x] `NearbyPayloadManager.kt` (byte payload send/receive)
  - [x] `NativePulseApisModule.kt` (Expo Module bridge + event emitter)
- [x] Expose TypeScript interface & events in `modules/native-pulse-apis/src/`:
  - [x] `initialize(serviceId)`, `startAdvertising(userId, displayName)`, `stopAdvertising()`
  - [x] `startDiscovery()`, `stopDiscovery()`
  - [x] `requestConnection(endpointId)`, `acceptConnection(endpointId)`, `rejectConnection(endpointId)`
  - [x] `sendBytes(endpointId, payload)`, `disconnect(endpointId)`, `stopAllEndpoints()`
  - [x] Events: `onEndpointFound`, `onEndpointLost`, `onConnectionInitiated`, `onConnectionResult`, `onDisconnected`, `onPayloadReceived`, `onNetworkError`
- [x] **Verify on 2 physical Android devices (internet OFF):** Discover, connect, exchange a byte payload, disconnect cleanly

---

## Stage 1 — Foundation, SQLite, Identity & Onboarding
- [ ] Install core dependencies (`expo-sqlite`, `expo-secure-store`, `zod`)
- [ ] Configure SQLite (`src/core/database/`):
  - [ ] `DatabaseManager.ts` + migration runner (`PRAGMA foreign_keys = ON`)
  - [ ] Tables: `users` (with `is_self`, `public_key`, `is_connected`, `last_seen_at`), `messages`, `files`, `file_chunks`
  - [ ] Repositories: `UserRepository`, `MessageRepository`, `FileRepository`
- [ ] Implement `IdentityService` (`src/core/security/`):
  - [ ] Generate local UUID + keypair offline
  - [ ] Store private key in `expo-secure-store` (Android Keystore)
- [ ] Implement centralized Android `PermissionManager` (`src/core/permissions/`):
  - [ ] Handle Android ≤11 (`ACCESS_FINE_LOCATION`), Android 12 (`BLUETOOTH_SCAN/ADVERTISE/CONNECT`), Android 13+ (`NEARBY_WIFI_DEVICES`)
  - [ ] Detect permanently denied permissions + `Linking.openSettings()` helper
- [ ] Build Onboarding Screens (`src/app/(onboarding)/`):
  - [ ] `index.tsx` — Welcome + Display Name (1–30 chars) + Emoji/Avatar picker
  - [ ] `permissions.tsx` — Permission education + OS request + Retry / Open Settings
- [ ] Root bootstrap in `src/app/_layout.tsx` (route to `(onboarding)` if no local profile/permissions, else `(tabs)`)

---

## Stage 2 — Navigation Shell, Radar Discovery, Alerts & Connected Devices
- [ ] Create custom Floating Bottom Navigation Bar (`src/components/FloatingTabBar.tsx`):
  - [ ] Left pill: **Radar** button (active green/accent state when on Radar)
  - [ ] Right grouped pill: **Transfers**, **Chats** (with unread badge), **Profile** (user avatar)
- [ ] Create Zustand transient stores (`src/core/state/`):
  - [ ] `appStore.ts`, `discoveryStore.ts`, `connectionStore.ts`, `chatUIStore.ts`, `transferUIStore.ts`
- [ ] Build `DiscoveryService` & `ConnectionService` (`src/core/networking/`):
  - [ ] `HELLO` / `HELLO_ACK` handshake (protocol version, UUID, public key, TOFU verification)
  - [ ] Filter out already-connected peers from Radar; mark them **in-range** in Connected History / Chats
  - [ ] Support **Disconnect / Forget** peer action
- [ ] Build **Radar Screen** (`src/app/(tabs)/index.tsx`):
  - [ ] Concentric animated radar rings (Reanimated UI thread)
  - [ ] Nearby **unconnected** peer avatar bubbles + tap-to-connect
  - [ ] Top-right **Bell / Alerts** button with pending request badge
  - [ ] Bottom/drag-up sheet or section for **Connected Devices** (with live in-range indicator + Forget)
- [ ] Build **Alerts / Connection Requests Screen** (`src/app/alerts.tsx` modal/panel):
  - [ ] Incoming connection requests list with optional note, **Decline (`X`)**, and **Accept (`✓`)**

---

## Stage 3 — Offline 1-to-1 Messaging & Sync
- [ ] Implement `PulseEnvelope` schemas & Zod validation (`MESSAGE`, `MESSAGE_ACK`, `READ_RECEIPT`, `SYNC_REQUEST`, `SYNC_RESPONSE`)
- [ ] Build `MessagingService` & `SyncCoordinator` (`OutboxProcessor`, `InboxProcessor`, `AcknowledgementHandler`)
- [ ] Monotonic `sender_sequence` + transactional SQLite deduplication
- [ ] Build **Chats List** (`src/app/(tabs)/chats.tsx`) with search bar, unread badges, and in-range status dot
- [ ] Build **Chat Thread** (`src/app/chat/[id].tsx`) with `FlashList`, delivery ticks (`PENDING` / `DELIVERED` / `READ`), and reconnect sync

---

## Stage 4 — Resumable File Sharing
- [ ] Add `NativeFileStorage.kt` & binary/file transfer methods (`sendFile`, `cancelTransfer`, `onTransferProgress`, `onTransferCompleted`)
- [ ] Implement `FileTransferService` (`FILE_OFFER`, `FILE_ACCEPT`, `FILE_REJECT`, `FILE_CHUNK`, `FILE_ACK`, `FILE_RESUME`, `FILE_COMPLETE`) with 256 KB chunks + SHA-256 verification
- [ ] Build **Transfers Screen** (`src/app/(tabs)/transfers.tsx`) with active progress, pause/resume, cancel, and history

---

## Stage 5 — Android Reliability & Hardening
- [ ] Lifecycle-aware discovery/advertising (`AppState`) + Android Foreground Service for active transfers
- [ ] Bounded exponential backoff retries & connection throttling
- [ ] Storage quota checks, memory/battery profiling on physical Android devices

---

## Stage 6 — Release Readiness
- [ ] App icon, splash screen, crash handling, release signing, and Play Store data safety declarations
