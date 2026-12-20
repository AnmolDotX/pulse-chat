import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://anmoldotx.github.io",
  base: "/pulse-chat",
  integrations: [sitemap()],
  build: {
    assets: "assets",
  },
});
