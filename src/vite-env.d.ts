/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the DELTA AI proxy (cli-proxy/server.mjs). Default: http://127.0.0.1:8787 */
  readonly VITE_AI_PROXY_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
