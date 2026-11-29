import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

const kbDir = fileURLToPath(new URL("../../packages/kb", import.meta.url));

function gitSha(): string {
  const env = (process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT || process.env.VITE_GIT_COMMIT || "").trim();
  if (env) return env.slice(0, 7);
  try {
    return execSync("git rev-parse --short HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return "";
  }
}

export default defineConfig({
  resolve: { alias: { "@kb": kbDir } },
  define: {
    __BUILD_SHA__: JSON.stringify(gitSha() || "dev"),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "Disha — career guide",
        short_name: "Disha",
        description: "Find your strengths, careers and scholarships. Works offline.",
        lang: "ta",
        theme_color: "#0f766e",
        background_color: "#fffbf5",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
        ],
      },
      workbox: {
        // App shell + knowledge base are bundled, so the whole student flow works offline.
        cleanupOutdatedCaches: true,
        globPatterns: ["**/*.{js,css,html,svg,mp3,wav,json}"],
        navigateFallback: "/index.html",
        navigateFallbackDenylist: [/^\/v1\//, /^\/v2\//, /^\/docs/, /^\/health/],
      },
    }),
  ],
  server: {
    proxy: { "/v1": "http://127.0.0.1:8000", "/v2": "http://127.0.0.1:8000", "/health": "http://127.0.0.1:8000" },
  },
});
