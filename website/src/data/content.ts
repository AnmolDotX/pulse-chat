export interface AccordionEntry {
  num: string;
  title: string;
  body: string;
  linkLabel?: string;
  linkHref?: string;
}

export interface BetaStep {
  step: 1 | 2 | 3;
  title: string;
  cta: string;
  doneCta: string;
  note: string;
  lockedNote?: string;
  href: string;
}

// ---------------------------------------------------------------------------
// 14-Day Android Closed Testing (Google Play Beta)
// ---------------------------------------------------------------------------
export const SITE_URL = "https://pulse.zarasana.com";
export const TESTING_EMAIL = "connectwithzarasana@gmail.com";

export const GOOGLE_GROUP_URL =
  "https://groups.google.com/g/pulse-chat-testers";
export const PLAY_OPT_IN_URL =
  "https://play.google.com/apps/testing/com.zarasana.pulsechat";
export const PLAY_STORE_URL =
  "https://play.google.com/store/apps/details?id=com.zarasana.pulsechat";

export const BETA_STEPS: BetaStep[] = [
  {
    step: 1,
    title: "Join Pulse Testers group",
    cta: "Join group",
    doneCta: "Joined",
    note: "Mandatory first — join with the Gmail you use on Play.",
    href: GOOGLE_GROUP_URL,
  },
  {
    step: 2,
    title: "Opt in on the web",
    cta: "Opt in",
    doneCta: "Opted in",
    lockedNote: "Complete Step 1 first",
    note: "Tap Become a tester using the same Gmail.",
    href: PLAY_OPT_IN_URL,
  },
  {
    step: 3,
    title: "Download on Google Play",
    cta: "Get app",
    doneCta: "Open Play",
    lockedNote: "Complete Step 2 first",
    note: "Install Pulse and keep it for 14 days.",
    href: PLAY_STORE_URL,
  },
];

export const GROUP_REQUEST_MAILTO = `mailto:${TESTING_EMAIL}?subject=Pulse%2014-Day%20Android%20Closed%20Test&body=Hi%2C%20please%20add%20my%20Gmail%20to%20the%20Pulse%2014-day%20closed%20testing%20Google%20Group.`;

export const HAS_GOOGLE_GROUP = GOOGLE_GROUP_URL.trim().length > 0;
export const GROUP_STEP_URL = HAS_GOOGLE_GROUP
  ? GOOGLE_GROUP_URL
  : GROUP_REQUEST_MAILTO;

export const NAV_LINKS = [
  { label: "Features", href: "#features" },
  { label: "How it works", href: "#how-it-works" },
  { label: "Free forever", href: "#free" },
  { label: "FAQ", href: "#faq" },
];

export const MARQUEE_ITEMS = [
  "Airplanes",
  "Subways",
  "Mountains",
  "Festivals",
  "Campuses",
  "Power Outages",
  "Road Trips",
  "Field Teams",
];

export const PROCESS_STEPS = [
  {
    id: "tl",
    stepNum: "1",
    title: "Spot nearby phones",
    desc: "Open Pulse and see people around you on the Radar — no internet or Wi-Fi network needed.",
  },
  {
    id: "tr",
    stepNum: "2",
    title: "Tap to connect",
    desc: "Send a quick request and confirm the code on both phones. You only need to pair once.",
  },
  {
    id: "bl",
    stepNum: "3",
    title: "Text & voice notes",
    desc: "Chat freely with read receipts and voice notes. Offline messages deliver as soon as you're near each other again.",
  },
  {
    id: "br",
    stepNum: "4",
    title: "Send photos & files",
    desc: "Share photos, videos, or documents directly at high speed — receivers always choose whether to accept.",
  },
];

export const FAQ_ITEMS: AccordionEntry[] = [
  {
    num: "01",
    title: "Is Pulse really 100% free?",
    body: "Yes. No subscriptions, no ads, and no hidden fees. Your phones talk directly to each other, so there are no servers to pay for.",
  },
  {
    num: "02",
    title: "How does it work without internet?",
    body: "Pulse connects nearby Android phones directly using Bluetooth and Wi-Fi. No SIM card, mobile data, or Wi-Fi router is required.",
  },
  {
    num: "03",
    title: "Can I send voice notes and large files?",
    body: "Yes. You can send voice notes, photos, videos, and documents right inside chat — and the other person always chooses whether to accept first.",
  },
  {
    num: "04",
    title: "Do I need an account or phone number?",
    body: "Never. Just pick a name and avatar on first launch. Everything stays stored privately on your own phone.",
  },
  {
    num: "05",
    title: "How do I join the Pulse Android beta?",
    body: "Pulse is in a 14-day Google Play closed test with 3 required steps in order: first join the Pulse Testers Google Group with your Gmail, next opt in on the Google Play web link, and then download Pulse from Google Play and keep it installed for 14 days. ",
    linkLabel: "Join the 3-step beta",
    linkHref: "#join-beta",
  },
];
