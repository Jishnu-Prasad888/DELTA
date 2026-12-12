// ─── src/services/aiProxy.ts ─────────────────────────────────────────────────
//
// Browser client for the local DELTA AI proxy (cli-proxy/server.mjs), which
// answers prompts with a coding-agent CLI installed on the user's machine.
// Setup guide: docs/ai-proxy-setup.md
//
// ─────────────────────────────────────────────────────────────────────────────

export const AI_PROXY_URL = (
  import.meta.env?.VITE_AI_PROXY_URL ?? "http://127.0.0.1:8787"
).replace(/\/$/, "");

export interface AiProviderInfo {
  id: string;
  name: string;
  available: boolean;
}

export interface AiProvidersResponse {
  default: string | null;
  providers: AiProviderInfo[];
}

export interface AiPromptResult {
  provider: string;
  text: string;
  durationMs: number;
}

export class AiProxyError extends Error {
  /** True when the proxy isn't running (or isn't reachable at AI_PROXY_URL). */
  readonly unreachable: boolean;
  constructor(message: string, unreachable = false) {
    super(message);
    this.unreachable = unreachable;
  }
}

const UNREACHABLE =
  `Can't reach the AI proxy at ${AI_PROXY_URL}. Start it with "npm run ai-proxy" ` +
  `(see docs/ai-proxy-setup.md).`;

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${AI_PROXY_URL}${path}`, init);
  } catch (err) {
    if ((err as Error)?.name === "AbortError") throw err;
    throw new AiProxyError(UNREACHABLE, true);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new AiProxyError(body?.error ?? `AI proxy returned HTTP ${res.status}.`);
  }
  return body as T;
}

/** Which agent CLIs the proxy found. Throws AiProxyError if it isn't running. */
export function fetchAiProviders(signal?: AbortSignal): Promise<AiProvidersResponse> {
  return request<AiProvidersResponse>("/providers", { signal });
}

/** Send one prompt; `provider` omitted means the proxy's default. */
export function sendAiPrompt(
  prompt: string,
  opts: { provider?: string; signal?: AbortSignal } = {},
): Promise<AiPromptResult> {
  return request<AiPromptResult>("/prompt", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt, provider: opts.provider }),
    signal: opts.signal,
  });
}
