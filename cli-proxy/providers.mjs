// ─── cli-proxy/providers.mjs ─────────────────────────────────────────────────
//
// Knows how to run each supported coding-agent CLI once, headless, and return
// its final text answer. No dependencies beyond Node's standard library.
//
// Every provider is run:
//   • without a shell (arguments are passed directly, so prompts can't inject
//     shell commands),
//   • inside an empty scratch directory (so the agent can't read or edit the
//     DELTA repo or anything else in your working folder),
//   • with tools / edits disabled where the CLI allows it — DELTA only needs
//     text back.
//
// ─────────────────────────────────────────────────────────────────────────────

import { spawn } from "node:child_process";
import { accessSync, constants, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * @typedef {Object} ProviderDef
 * @property {string}   id          Stable id used in the API and env vars.
 * @property {string}   name        Human-readable name.
 * @property {string[]} binaries    Executable names to look for on PATH, in order.
 * @property {"stdin" | "arg"} promptVia  How the prompt is handed to the CLI.
 * @property {(prompt: string, model?: string) => string[]} args
 * @property {string}   loginHint   What to run once to sign in.
 * @property {Record<string, string>} [env]  Extra environment for the CLI.
 */

/** @type {ProviderDef[]} Order here is the auto-selection preference. */
export const PROVIDERS = [
  {
    id: "claude",
    name: "Claude Code",
    binaries: ["claude"],
    promptVia: "stdin",
    // -p prints the answer and exits; --tools "" turns off every built-in tool.
    args: (_prompt, model) => [
      "-p",
      "--output-format", "text",
      "--tools", "",
      ...(model ? ["--model", model] : []),
    ],
    loginHint: "claude   (then follow the login prompt)",
  },
  {
    id: "codex",
    name: "OpenAI Codex CLI",
    binaries: ["codex"],
    promptVia: "stdin",
    // `codex exec -` reads the prompt from stdin; only the final message goes
    // to stdout. The read-only sandbox stops it from changing files.
    args: (_prompt, model) => [
      "exec",
      "--skip-git-repo-check",
      "--sandbox", "read-only",
      ...(model ? ["--model", model] : []),
      "-",
    ],
    loginHint: "codex login",
  },
  {
    id: "cursor",
    name: "Cursor Agent CLI",
    binaries: ["cursor-agent"],
    promptVia: "arg",
    // Print mode can write files and run commands by itself; ask mode is
    // read-only. --trust skips the question about the empty scratch folder.
    args: (prompt, model) => [
      "-p",
      "--mode", "ask",
      "--trust",
      "--output-format", "text",
      ...(model ? ["--model", model] : []),
      prompt,
    ],
    loginHint: "cursor-agent login",
  },
  {
    id: "opencode",
    name: "OpenCode",
    binaries: ["opencode"],
    promptVia: "stdin",
    // OpenCode's normal agent edits files without asking, so DELTA brings its
    // own agent with every tool denied. --standalone makes this run read that
    // setting (the shared background service would not), and --archived keeps
    // these prompts out of your session list. Needs OpenCode 2.
    args: (_prompt, model) => [
      "run",
      "--standalone",
      "--archived",
      "--agent", "delta",
      ...(model ? ["--model", model] : []),
    ],
    env: {
      OPENCODE_CONFIG_CONTENT: JSON.stringify({
        agents: {
          delta: {
            description: "Answers in text only",
            mode: "primary",
            permissions: [{ action: "*", resource: "*", effect: "deny" }],
          },
        },
      }),
    },
    loginHint: "opencode auth login",
  },
  {
    id: "antigravity",
    name: "Google Antigravity CLI",
    binaries: ["agy"],
    promptVia: "arg",
    args: (prompt, model) => [
      "-p", prompt,
      "--output-format", "text",
      ...(model ? ["--model", model] : []),
    ],
    loginHint: "agy   (sign in once interactively; headless runs reuse it)",
  },
  {
    id: "kiro",
    name: "Kiro CLI",
    binaries: ["kiro-cli"],
    promptVia: "arg",
    // --trust-tools= (empty) trusts no tools, so nothing runs without approval,
    // and with --no-interactive nothing can be approved.
    args: (prompt, model) => [
      "chat",
      "--no-interactive",
      "--trust-tools=",
      "--wrap", "never",
      ...(model ? ["--model", model] : []),
      prompt,
    ],
    loginHint: "kiro-cli login",
  },
];

export function getProvider(id) {
  return PROVIDERS.find((p) => p.id === id);
}

// ─── Binary discovery ────────────────────────────────────────────────────────

function isExecutableFile(file) {
  try {
    if (!statSync(file).isFile()) return false;
    accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** Resolve a command name (or an explicit path) to an executable path. */
export function which(command) {
  if (command.includes("/") || command.includes("\\")) {
    return isExecutableFile(command) ? path.resolve(command) : null;
  }
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";")
      : [""];
  for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
    if (!dir) continue;
    for (const ext of exts) {
      const candidate = path.join(dir, command + ext);
      if (isExecutableFile(candidate)) return candidate;
    }
  }
  return null;
}

/**
 * Where a provider's binary lives, or null. DELTA_AI_BIN_<ID> (for example
 * DELTA_AI_BIN_CURSOR=agent) overrides the names we search for.
 */
export function resolveBinary(provider) {
  const override = process.env[`DELTA_AI_BIN_${provider.id.toUpperCase()}`];
  const names = override ? [override] : provider.binaries;
  for (const name of names) {
    const found = which(name);
    if (found) return found;
  }
  return null;
}

/** Every provider, with whether (and where) it is installed. */
export function detectProviders() {
  return PROVIDERS.map((p) => {
    const binary = resolveBinary(p);
    return { id: p.id, name: p.name, available: !!binary, binary };
  });
}

// ─── Running a prompt ────────────────────────────────────────────────────────

// eslint-disable-next-line no-control-regex
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07]*(\x07|\x1b\\)/g;

export class ProviderError extends Error {
  /** @param {string} message @param {number} status HTTP status to report */
  constructor(message, status = 502) {
    super(message);
    this.status = status;
  }
}

/**
 * Run one prompt through a provider's CLI and resolve with its answer text.
 *
 * @param {ProviderDef} provider
 * @param {{ prompt: string, model?: string, timeoutMs: number, signal?: AbortSignal }} opts
 * @returns {Promise<string>}
 */
export function runProvider(provider, { prompt, model, timeoutMs, signal }) {
  const binary = resolveBinary(provider);
  if (!binary) {
    return Promise.reject(
      new ProviderError(`${provider.name} is not installed (looked for: ${provider.binaries.join(", ")}).`, 400),
    );
  }
  if (process.platform === "win32" && /\.(cmd|bat)$/i.test(binary)) {
    // Node refuses to spawn .cmd/.bat shims without a shell, and a shell would
    // let prompt text be interpreted as commands. WSL is the supported route.
    return Promise.reject(
      new ProviderError(`${provider.name} is a .cmd shim on Windows, which the proxy can't run safely. Run the proxy inside WSL instead.`, 400),
    );
  }

  const workdir = mkdtempSync(path.join(tmpdir(), "delta-ai-"));

  return new Promise((resolve, reject) => {
    const child = spawn(binary, provider.args(prompt, model), {
      cwd: workdir,
      env: { ...process.env, ...provider.env, NO_COLOR: "1", TERM: "dumb" },
      stdio: [provider.promptVia === "stdin" ? "pipe" : "ignore", "pipe", "pipe"],
      // Own process group, so a timeout can stop the CLI *and* its children.
      detached: process.platform !== "win32",
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const killTree = () => {
      if (child.exitCode !== null || child.signalCode !== null) return;
      try {
        if (process.platform !== "win32" && child.pid) process.kill(-child.pid, "SIGTERM");
        else child.kill("SIGTERM");
      } catch {
        /* already gone */
      }
    };

    const finish = (err, text) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      killTree();
      try {
        rmSync(workdir, { recursive: true, force: true });
      } catch {
        /* best effort */
      }
      if (err) reject(err);
      else resolve(text);
    };

    const timer = setTimeout(() => {
      finish(new ProviderError(`${provider.name} did not answer within ${Math.round(timeoutMs / 1000)}s.`, 504));
    }, timeoutMs);

    const onAbort = () => finish(new ProviderError("Request cancelled.", 499));
    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort);

    child.stdout.setEncoding("utf8").on("data", (d) => { stdout += d; });
    child.stderr.setEncoding("utf8").on("data", (d) => { stderr += d; });

    child.on("error", (err) => {
      finish(new ProviderError(`Could not start ${provider.name}: ${err.message}`));
    });

    child.on("close", (code) => {
      const text = stdout.replace(ANSI, "").trim();
      if (code === 0 && text) return finish(null, text);
      const detail = (stderr || stdout).replace(ANSI, "").trim().split("\n").slice(-8).join("\n");
      finish(
        new ProviderError(
          `${provider.name} exited with code ${code}${text ? "" : " and no answer"}.` +
            (detail ? `\n${detail}` : "") +
            `\nIf it isn't signed in, run: ${provider.loginHint}`,
        ),
      );
    });

    if (provider.promptVia === "stdin") {
      child.stdin.on("error", () => { /* CLI exited early; 'close' reports it */ });
      child.stdin.end(prompt);
    }
  });
}
