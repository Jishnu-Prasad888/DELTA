import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },

  assetsInclude: ["**/*.wasm"],

  worker: {
    format: "es",
  },

  // Accounts and saved work are served by server/server.mjs.
  server: {
    proxy: { "/api": { target: "http://127.0.0.1:8788", changeOrigin: false } },
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },

  preview: {
    proxy: { "/api": { target: "http://127.0.0.1:8788", changeOrigin: false } },
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    },
  },
});
