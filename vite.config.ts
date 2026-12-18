import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

/** The landing page is at /landing as well as /landing.html. */
const landingRoute = () => {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    if (req.url) req.url = req.url.replace(/^\/landing\/?(?=\?|$)/, "/landing.html");
    next();
  };
  return {
    name: "landing-route",
    configureServer: (server: { middlewares: { use(fn: typeof rewrite): void } }) => void server.middlewares.use(rewrite),
    configurePreviewServer: (server: { middlewares: { use(fn: typeof rewrite): void } }) => void server.middlewares.use(rewrite),
  };
};

// "pages" is the static site on GitHub Pages: the landing page and its demo.
export default defineConfig(({ mode }) => ({
  plugins: [react(), landingRoute()],
  build: {
    rollupOptions: {
      input: (mode === "pages" ? ["landing.html", "demo.html"] : ["index.html", "landing.html", "demo.html"]).map((file) => path.resolve(__dirname, file)),
    },
  },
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
}));
