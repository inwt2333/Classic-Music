import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import react from "@vitejs/plugin-react";
import { reviewApiPlugin } from "./scripts/review-api";

const entryScripts = new Set<string>();

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  define: { "import.meta.env.VITE_APP_VERSION": JSON.stringify(process.env.npm_package_version || "1.0.0") },
  plugins: [
    react(),
    reviewApiPlugin(),
    {
      name: "calendar-entry-scripts",
      generateBundle(_, bundle) {
        entryScripts.clear();
        const includeImports = (file: string) => {
          const chunk = bundle[file];
          if (!chunk || chunk.type !== "chunk" || entryScripts.has(file)) return;
          entryScripts.add(file);
          chunk.imports.forEach(includeImports);
        };
        for (const chunk of Object.values(bundle)) {
          if (chunk.type === "chunk" && chunk.isEntry) includeImports(chunk.fileName);
        }
      },
    },
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.png", "app-icon-180.png"],
      manifest: {
        name: "古典音乐演出日历",
        short_name: "古典音乐日历",
        description: "全国主要城市古典音乐演出与作品指南",
        lang: "zh-CN",
        display: "standalone",
        start_url: ".",
        background_color: "#f7faf9",
        theme_color: "#2f695d",
        icons: [
          { src: "app-icon-180.png", sizes: "180x180", type: "image/png", purpose: "any" },
          { src: "favicon.png", sizes: "64x64", type: "image/png" },
        ],
      },
      workbox: {
        globPatterns: ["index.html", "assets/*", "app-icon-180.png", "favicon.png"],
        manifestTransforms: [async (manifest) => ({
          manifest: manifest.filter(({ url }) => !url.endsWith(".js") || entryScripts.has(url)),
          warnings: [],
        })],
        navigateFallback: "index.html",
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.includes("/assets/") && url.pathname.endsWith(".js"),
            handler: "CacheFirst",
            options: { cacheName: "classic-music-lazy-js", expiration: { maxEntries: 60 } },
          },
          {
            urlPattern: new RegExp("data/(events-index|entities|stats|redirects|feeds/index)\\.json$"),
            handler: "NetworkFirst",
            options: { cacheName: "core-data-json", networkTimeoutSeconds: 4 },
          },
          {
            urlPattern: new RegExp("data/knowledge/.*\\.json"),
            handler: "NetworkFirst",
            options: {
              networkTimeoutSeconds: 4,
              cacheName: "knowledge-json",
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 },
            },
          },
        ],
      },
    }),
  ],
});
