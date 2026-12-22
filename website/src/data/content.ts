export interface AccordionEntry {
  num: string;
  title: string;
  body: string;
  linkLabel?: string;
  linkHref?: string;
}

export const GITHUB_URL = "https://github.com/AnmolDotX/pulse-chat";
export const RELEASES_URL =
  "https://github.com/AnmolDotX/pulse-chat/releases";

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
    title: "When is Pulse launching on Play Store?",
    body: "Pulse is in final polish and marked Coming soon while we prepare the Play Store release. You can follow updates on ",
    linkLabel: "GitHub",
    linkHref: GITHUB_URL,
  },
];
