export interface AccordionEntry {
  num: string;
  title: string;
  body: string;
  linkLabel?: string;
  linkHref?: string;
}

export interface UseCaseItem {
  title: string;
  tag: string;
}

export interface MetricItem {
  value: string;
  label: string;
}

export interface FooterColumn {
  heading: string;
  links: { label: string; href: string; external?: boolean }[];
}

export const SITE_LINKS = {
  repo: "https://github.com/AnmolDotX/pulse-chat",
  releases: "https://github.com/AnmolDotX/pulse-chat/releases",
  docs: "https://github.com/AnmolDotX/pulse-chat/tree/main/docs",
  issues: "https://github.com/AnmolDotX/pulse-chat/issues",
} as const;

export const USE_CASES: UseCaseItem[] = [
  { title: "Campuses", tag: "Offline" },
  { title: "Treks", tag: "No SIM" },
  { title: "Events", tag: "Direct P2P" },
  { title: "Emergencies", tag: "Zero cloud" },
];

export const METRICS: MetricItem[] = [
  { value: "0 servers", label: "No signup, no OTP, no cloud backups." },
  { value: "100% offline", label: "Bluetooth, BLE & Wi-Fi Direct transport." },
  { value: "EC P-256", label: "Hardware-backed keys in Android Keystore." },
];

export const DISCOVER_ITEMS: AccordionEntry[] = [
  {
    num: "1.1",
    title: "Radar discovery",
    body: "Discovers nearby Android phones automatically over Bluetooth and Wi-Fi using Google Nearby Connections.",
  },
  {
    num: "1.2",
    title: "Explicit alerts",
    body: "Requests land quietly in your top-right Alerts panel with a verification code. Nothing connects until you accept.",
  },
  {
    num: "1.3",
    title: "In-range history",
    body: "Connected peers leave the radar and show a live green dot when they come back into range.",
  },
];

export const PRIVACY_ITEMS: AccordionEntry[] = [
  {
    num: "2.1",
    title: "Offline outbox",
    body: "Messages wait in local SQLite when out of range and sync automatically on reconnect.",
  },
  {
    num: "2.2",
    title: "Resumable 256 KB transfers",
    body: "Chunked transfers with SHA-256 verification resume from saved checkpoints instead of starting over.",
  },
  {
    num: "2.3",
    title: "Android Keystore keys",
    body: "Your EC P-256 private key never leaves hardware-backed Android Keystore. Peer keys are pinned on first handshake.",
  },
];

export const FAQ_ITEMS: AccordionEntry[] = [
  {
    num: "01",
    title: "How does a Bluetooth chat app work without internet?",
    body: "Pulse uses Google Nearby Connections over Bluetooth, BLE, and Wi-Fi Direct to connect nearby Android phones with no router or mobile data.",
  },
  {
    num: "02",
    title: "Do I need a SIM card or account?",
    body: "No. Pick a display name and emoji avatar offline — no phone number, email, or OTP required.",
  },
  {
    num: "03",
    title: "Where can I download the APK?",
    body: "The first Android APK is coming soon on the official ",
    linkLabel: "GitHub Releases page",
    linkHref: SITE_LINKS.releases,
  },
  {
    num: "04",
    title: "Why does Android ask for Location permission?",
    body: "Nearby Connections requires it on many Android versions to scan local radios. Pulse never reads, tracks, or stores your GPS location.",
  },
];

export const FOOTER_COLUMNS: FooterColumn[] = [
  {
    heading: "Product",
    links: [
      { label: "Radar discovery", href: "#discover" },
      { label: "Offline outbox", href: "#private" },
      { label: "File transfers", href: "#private" },
      { label: "GitHub Releases", href: SITE_LINKS.releases, external: true },
    ],
  },
  {
    heading: "Use Cases",
    links: [
      { label: "Bluetooth chat app", href: "#offline" },
      { label: "Chat without internet", href: "#offline" },
      { label: "Campuses & treks", href: "#offline" },
      { label: "Events & emergencies", href: "#offline" },
    ],
  },
  {
    heading: "Resources",
    links: [
      { label: "FAQ", href: "#faq" },
      { label: "Source Code", href: SITE_LINKS.repo, external: true },
      { label: "Engineering Docs", href: SITE_LINKS.docs, external: true },
      { label: "Issues", href: SITE_LINKS.issues, external: true },
    ],
  },
];
