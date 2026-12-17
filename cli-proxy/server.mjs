#!/usr/bin/env node
// ─── cli-proxy/server.mjs ────────────────────────────────────────────────────
//
// DELTA AI proxy: a small local HTTP server that answers DELTA's AI prompts
// with a coding-agent CLI you already have installed and signed in to
// (Claude Code, Codex, Cursor Agent, OpenCode, Antigravity, or Kiro). No API keys are
// stored or sent by DELTA; each CLI uses its own login.
//
//   node cli-proxy/server.mjs                  start the server
//   node cli-proxy/server.mjs --list           show which CLIs were found
//   node cli-proxy/server.mjs --ask "prompt"   one prompt from the terminal
//
// See docs/ai-proxy-setup.md for the full guide.
//
// ─────────────────────────────────────────────────────────────────────────────

import http from "node:http";
import { parseArgs } from "node:util";
import {
  PROVIDERS,
  ProviderError,
  detectProviders,
  getProvider,
  resolveBinary,
  runProvider,
} from "./providers.mjs";

const VERSION = "1.0.0";
const MAX_BODY_BYTES = 256 * 1024;
const MAX_PROMPT_CHARS = 100_000; // keeps argv-based CLIs under OS limits

const DEFAULT_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "http://localhost:8788", // `npm start` (built app served by server/)
  "http://127.0.0.1:8788",
];

// ─── Configuration ───────────────────────────────────────────────────────────

const { values: flags } = parseArgs({
  options: {
    port: { type: "string" },
    host: { type: "string" },
    provider: { type: "string" },
    model: { type: "string" },
    timeout: { type: "string" },
    origins: { type: "string" },
    list: { type: "boolean" },
    ask: { type: "string" },
    help: { type: "boolean", short: "h" },
  },
  allowPositionals: false,
});

const env = process.env;
const config = {
  host: flags.host ?? env.DELTA_AI_HOST ?? "127.0.0.1",
  port: Number(flags.port ?? env.DELTA_AI_PORT ?? 8787),
  provider: flags.provider ?? env.DELTA_AI_PROVIDER ?? "auto",
  model: flags.model ?? env.DELTA_AI_MODEL ?? undefined,
  timeoutMs: Number(flags.timeout ?? env.DELTA_AI_TIMEOUT_MS ?? 300_000),
  maxConcurrent: Number(env.DELTA_AI_MAX_CONCURRENT ?? 2),
  origins: (flags.origins ?? env.DELTA_AI_ALLOWED_ORIGINS ?? DEFAULT_ORIGINS.join(","))
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean),
};

if (flags.help) {
  console.log(`DELTA AI proxy ${VERSION}

Usage:
  node cli-proxy/server.mjs [options]          start the proxy server
  node cli-proxy/server.mjs --list             list detected agent CLIs
  node cli-proxy/server.mjs --ask "<prompt>"   run a single prompt and print the answer

Options (each also settable by the env var in brackets):
  --port <n>          port to listen on                 [DELTA_AI_PORT]        default 8787
  --host <addr>       address to bind                   [DELTA_AI_HOST]        default 127.0.0.1
  --provider <id>     ${PROVIDERS.map((p) => p.id).join(" | ")} | auto
                                                        [DELTA_AI_PROVIDER]    default auto
  --model <name>      model passed to the CLI           [DELTA_AI_MODEL]
  --timeout <ms>      per-prompt time limit             [DELTA_AI_TIMEOUT_MS]  default 300000
  --origins <list>    comma-separated allowed origins   [DELTA_AI_ALLOWED_ORIGINS]

Other env vars:
  DELTA_AI_MAX_CONCURRENT   prompts run at once (default 2)
  DELTA_AI_BIN_<ID>         binary for a provider, e.g. DELTA_AI_BIN_CURSOR=agent`);
  process.exit(0);
}

if (!Number.isInteger(config.port) || config.port <= 0 || config.port > 65535) {
  fail(`Invalid port: ${config.port}`);
}
if (!(config.timeoutMs > 0)) fail(`Invalid timeout: ${config.timeoutMs}`);
if (config.provider !== "auto" && !getProvider(config.provider)) {
  fail(`Unknown provider "${config.provider}". Choose one of: auto, ${PROVIDERS.map((p) => p.id).join(", ")}`);
}

function fail(message) {
  console.error(`error: ${message}`);
  process.exit(1);
}

/** The provider to use when a request doesn't name one. */
function defaultProvider() {
  if (config.provider !== "auto") return getProvider(config.provider);
  return PROVIDERS.find((p) => resolveBinary(p)) ?? null;
}

function pickProvider(requested) {
  if (!requested || requested === "auto") {
    const p = defaultProvider();
    if (!p) {
      throw new ProviderError(
        `No supported agent CLI found on PATH. Install one of: ${PROVIDERS.map((p) => p.name).join(", ")}.`,
        503,
      );
    }
    return p;
  }
  const p = getProvider(requested);
  if (!p) throw new ProviderError(`Unknown provider "${requested}".`, 400);
  return p;
}

// ─── One-shot terminal modes ─────────────────────────────────────────────────

function printProviders() {
  const def = defaultProvider();
  console.log("Agent CLIs:");
  for (const p of detectProviders()) {
    const mark = p.available ? "✔" : "✘";
    const where = p.available ? p.binary : "not found";
    const isDefault = def?.id === p.id ? "  (default)" : "";
    console.log(`  ${mark} ${p.id.padEnd(12)} ${p.name.padEnd(24)} ${where}${isDefault}`);
  }
}

if (flags.list) {
  printProviders();
  process.exit(0);
}

if (flags.ask !== undefined) {
  try {
    const provider = pickProvider(config.provider);
    console.error(`[delta-ai] asking ${provider.name}…`);
    const text = await runProvider(provider, {
      prompt: flags.ask,
      model: config.model,
      timeoutMs: config.timeoutMs,
    });
    console.log(text);
    process.exit(0);
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err));
  }
}

// ─── HTTP server ─────────────────────────────────────────────────────────────

const active = new Set(); // AbortControllers of running prompts

function allowedHost(hostHeader) {
  // Rejecting unexpected Host headers blocks DNS-rebinding attacks, where a
  // web page points its own domain at 127.0.0.1 to reach local servers.
  if (!hostHeader) return false;
  const host = hostHeader.replace(/:\d+$/, "").replace(/^\[|\]$/g, "").toLowerCase();
  return ["localhost", "127.0.0.1", "::1", config.host.toLowerCase()].includes(host);
}

function corsHeaders(origin) {
  if (!origin || !config.origins.includes(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Private-Network": "true",
    "Access-Control-Max-Age": "600",
    Vary: "Origin",
  };
}

function send(res, status, body, extraHeaders = {}) {
  if (res.headersSent || res.writableEnded) return;
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new ProviderError("Request body too large.", 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"));
      } catch {
        reject(new ProviderError("Body must be valid JSON.", 400));
      }
    });
    req.on("error", reject);
  });
}

async function handlePrompt(req, res, cors) {
  if (!(req.headers["content-type"] ?? "").includes("application/json")) {
    // Requiring JSON forces browsers to send a CORS preflight first.
    return send(res, 415, { error: "Content-Type must be application/json." }, cors);
  }
  if (active.size >= config.maxConcurrent) {
    return send(res, 429, { error: "The proxy is busy with other prompts. Try again shortly." }, cors);
  }

  const body = await readJsonBody(req);
  const prompt = typeof body.prompt === "string" ? body.prompt : "";
  if (!prompt.trim()) return send(res, 400, { error: "Missing \"prompt\"." }, cors);
  if (prompt.length > MAX_PROMPT_CHARS) {
    return send(res, 413, { error: `Prompt is longer than ${MAX_PROMPT_CHARS} characters.` }, cors);
  }
  const provider = pickProvider(typeof body.provider === "string" ? body.provider : undefined);
  const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : config.model;

  const controller = new AbortController();
  active.add(controller);
  // Stop the CLI if the browser gives up (closed tab, Cancel button, …).
  res.on("close", () => {
    if (!res.writableEnded) controller.abort();
  });

  const started = Date.now();
  log(`→ ${provider.id}: ${prompt.length} chars`);
  try {
    const text = await runProvider(provider, {
      prompt,
      model,
      timeoutMs: config.timeoutMs,
      signal: controller.signal,
    });
    const durationMs = Date.now() - started;
    log(`← ${provider.id}: ${text.length} chars in ${(durationMs / 1000).toFixed(1)}s`);
    send(res, 200, { provider: provider.id, text, durationMs }, cors);
  } finally {
    active.delete(controller);
  }
}

const server = http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  const cors = corsHeaders(origin);

  try {
    if (!allowedHost(req.headers.host)) {
      return send(res, 403, { error: "Unexpected Host header." });
    }
    if (origin && !config.origins.includes(origin)) {
      log(`✘ blocked request from origin ${origin} (add it with --origins)`);
      return send(res, 403, { error: `Origin ${origin} is not allowed. Start the proxy with --origins to allow it.` });
    }

    const url = new URL(req.url ?? "/", "http://localhost");

    if (req.method === "OPTIONS") {
      res.writeHead(204, cors);
      return res.end();
    }
    if (req.method === "GET" && url.pathname === "/health") {
      return send(res, 200, { ok: true, version: VERSION }, cors);
    }
    if (req.method === "GET" && url.pathname === "/providers") {
      return send(res, 200, { default: defaultProvider()?.id ?? null, providers: detectProviders().map(({ binary, ...p }) => p) }, cors);
    }
    if (req.method === "POST" && url.pathname === "/prompt") {
      return await handlePrompt(req, res, cors);
    }
    send(res, 404, { error: "Not found." }, cors);
  } catch (err) {
    const status = err instanceof ProviderError ? err.status : 500;
    const message = err instanceof Error ? err.message : String(err);
    if (status !== 499) log(`✘ ${message.split("\n")[0]}`);
    send(res, status, { error: message }, cors);
  }
});

function log(message) {
  console.log(`[${new Date().toLocaleTimeString()}] ${message}`);
}

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") fail(`Port ${config.port} is already in use. Pick another with --port.`);
  fail(err.message);
});

server.listen(config.port, config.host, () => {
  console.log(`DELTA AI proxy ${VERSION} listening on http://${config.host}:${config.port}`);
  printProviders();
  console.log(`Allowed origins: ${config.origins.join(", ")}`);
  if (!defaultProvider()) {
    console.log("\n⚠ No agent CLI found. See docs/ai-proxy-setup.md to install one.");
  }
});

function shutdown() {
  for (const c of active) c.abort(); // also stops the CLIs (own process groups)
  server.close();
  setTimeout(() => process.exit(0), 300).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
