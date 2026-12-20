import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: "https://pulse.zarasana.com",
  output: "static",
  integrations: [react(), sitemap()],
  build: {
    assets: "assets",
  },
  vite: {
    resolve: {
      dedupe: ["react", "react-dom"],
    },
  },
});
