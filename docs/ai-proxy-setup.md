# AI tutor setup: the DELTA CLI proxy

DELTA's **Tutor** panel answers questions about the circuit on your canvas and can build circuits for you.

DELTA doesn't call any AI service itself and never asks for an API key. A small local server, the **CLI proxy** (`cli-proxy/`), passes your request to a coding-agent CLI you already have installed and signed in to:

| Provider id   | Tool                     | Binary it looks for |
| ------------- | ------------------------ | ------------------- |
| `claude`      | Claude Code              | `claude`            |
| `codex`       | OpenAI Codex CLI         | `codex`             |
| `cursor`      | Cursor Agent CLI         | `cursor-agent`      |
| `opencode`    | OpenCode (version 2)     | `opencode`          |
| `antigravity` | Google Antigravity CLI   | `agy`               |
| `kiro`        | Kiro CLI                 | `kiro-cli`          |

Requests count against that tool's own plan or subscription, the same as if you'd typed the prompt into it yourself.

```
DELTA in the browser ──HTTP──▶ CLI proxy (127.0.0.1:8787) ──runs──▶ claude / codex / cursor-agent / opencode / agy / kiro-cli
        ▲                                                              │
        └──────────────────── netlist JSON ◀───────────────────────────┘
```

---

## 1. Requirements

- **Node.js 18.3 or newer.** You already have this if you can run DELTA. The proxy has no npm dependencies.
- **macOS or Linux.** On Windows, run the proxy and your agent CLI inside **WSL**. See [Troubleshooting](#troubleshooting).
- **At least one of the CLIs below, installed and signed in.**

## 2. Install and sign in to an agent CLI

You only need one. If you have several, you can switch between them in the app.

### Claude Code

```bash
npm install -g @anthropic-ai/claude-code
claude            # first run walks you through signing in
```

Docs: <https://docs.claude.com/en/docs/claude-code/setup>

### OpenAI Codex CLI

```bash
npm install -g @openai/codex
codex login
```

Docs: <https://developers.openai.com/codex/cli>

### Cursor Agent CLI

```bash
curl https://cursor.com/install -fsS | bash
cursor-agent login
```

Docs: <https://cursor.com/docs/cli/overview>

If your install only provides a binary called `agent`, start the proxy with `DELTA_AI_BIN_CURSOR=agent` (see [Configuration](#configuration)).

### OpenCode

```bash
npm install -g @opencode/cli
opencode auth login
```

Docs: <https://opencode.ai/docs/>

The proxy needs OpenCode 2. Choose a model with `--model provider/model`; without it, OpenCode uses your default.

### Google Antigravity CLI

Install `agy` by following <https://antigravity.google/docs/cli>, then run `agy` once in a terminal to sign in. Headless runs reuse that login. If you skip this step, the proxy will report an authentication error.

### Kiro CLI

```bash
curl -fsSL https://cli.kiro.dev/install | bash
kiro-cli login
```

Docs: <https://kiro.dev/docs/cli/>

> **Check:** each CLI should answer a one-line prompt in your terminal before you move on. For example, `claude -p "say hi"` or `kiro-cli chat --no-interactive "say hi"`.

## 3. Check that the proxy can find your CLIs

From the DELTA repo root:

```bash
npm run ai-proxy -- --list
```

```
Agent CLIs:
  ✔ claude       Claude Code              /home/you/.local/bin/claude  (default)
  ✘ codex        OpenAI Codex CLI         not found
  ✘ cursor       Cursor Agent CLI         not found
  ✘ opencode     OpenCode                 not found
  ✘ antigravity  Google Antigravity CLI   not found
  ✔ kiro         Kiro CLI                 /home/you/.local/bin/kiro-cli
```

If a CLI you installed shows ✘, it isn't on the `PATH` of the shell you started the proxy from. Open a new terminal, or point the proxy at the binary with `DELTA_AI_BIN_<ID>=/full/path`.

To test a provider end to end without the browser:

```bash
npm run ai-proxy -- --provider claude --ask "Reply with exactly: PONG"
```

## 4. Run it

```bash
npm run dev                          # app, account server and AI proxy together
npm run dev -- --provider claude     # same, always answering with Claude Code
```

Open <http://localhost:5173>. You can also run the proxy on its own with `npm run ai-proxy`.

## 5. Use the tutor

1. Click **Tutor** in the bar at the top of the canvas.
2. Ask a question ("why is Carry low?") or ask for a circuit ("build a 2-bit comparator").
3. Pick which CLI answers under the message box, or leave it on **automatic**.
4. Part names in a reply are clickable and highlight that part on the canvas.
5. A proposed circuit appears as a card. Nothing changes until you click **Put on canvas**; `Ctrl+Z` undoes it.

Chats are saved and listed in the menu at the top of the tab. They stay in this browser, or in your account when you're signed in.

Each message sends the CLI: the tutor's instructions, the component library, your circuit with its current signal values (and truth table when it has 4 inputs or fewer), and the recent conversation. If a proposed circuit has unknown parts or bad pin names, the proxy is asked once to correct it.

Replies usually take 10–60 seconds, depending on the CLI and model.

---

## Configuration

Each setting is a command-line flag (put `--` before flags when using `npm run`, e.g. `npm run ai-proxy -- --port 9000`) or an environment variable.

| Flag             | Env var                    | Default                        | Meaning |
| ---------------- | -------------------------- | ------------------------------ | ------- |
| `--provider`     | `DELTA_AI_PROVIDER`        | `auto`                         | Provider used when the app asks for "Auto". `auto` picks the first installed one in the order of the table at the top. |
| `--model`        | `DELTA_AI_MODEL`           | the CLI's own default          | Model name passed to the CLI's `--model` flag. |
| `--port`         | `DELTA_AI_PORT`            | `8787`                         | Port to listen on. |
| `--host`         | `DELTA_AI_HOST`            | `127.0.0.1`                    | Address to bind. Keep it local. |
| `--timeout`      | `DELTA_AI_TIMEOUT_MS`      | `300000` (5 min)               | The CLI is stopped if it takes longer than this. |
| `--origins`      | `DELTA_AI_ALLOWED_ORIGINS` | `localhost` / `127.0.0.1` on ports 5173 and 4173 | Comma-separated web origins allowed to call the proxy. |
| —                | `DELTA_AI_MAX_CONCURRENT`  | `2`                            | Prompts that can run at once. Extra requests get HTTP 429. |
| —                | `DELTA_AI_BIN_<ID>`        | —                              | Binary to run for a provider, e.g. `DELTA_AI_BIN_CODEX=/opt/codex/bin/codex`. |

**Different port.** If you change the proxy port, tell the app where to find it. Create `.env.local` in the repo root, then restart `npm run dev`:

```bash
VITE_AI_PROXY_URL=http://127.0.0.1:9000
```

**Different DELTA URL.** If you serve DELTA from somewhere other than the Vite dev or preview server, add that origin:

```bash
npm run ai-proxy -- --origins "http://localhost:5173,https://delta.example.com"
```

## Exactly what runs

Each prompt starts one fresh, non-interactive CLI process. The proxy uses no shell, so text in a prompt can't run commands. The process starts inside an empty temporary folder, which is deleted afterwards, so the agent never sees your DELTA checkout or anything else in your working folder.

| Provider      | Command (prompt passed on stdin or as the last argument) |
| ------------- | --------------------------------------------------------- |
| `claude`      | `claude -p --output-format text --tools ""` (all tools off) |
| `codex`       | `codex exec --skip-git-repo-check --sandbox read-only -` |
| `cursor`      | `cursor-agent -p --mode ask --trust --output-format text <prompt>` (read-only mode) |
| `opencode`    | `opencode run --standalone --archived --agent delta` (the `delta` agent, passed in `OPENCODE_CONFIG_CONTENT`, denies every tool) |
| `antigravity` | `agy -p <prompt> --output-format text` |
| `kiro`        | `kiro-cli chat --no-interactive --trust-tools= --wrap never <prompt>` (no tools trusted) |

`--model <name>` is added when you set one.

## HTTP API

You can also use the proxy from scripts:

```bash
curl -s http://127.0.0.1:8787/health
curl -s http://127.0.0.1:8787/providers
curl -s http://127.0.0.1:8787/prompt \
  -H 'Content-Type: application/json' \
  -d '{"prompt": "Explain a JK flip-flop in one sentence.", "provider": "claude"}'
# → {"provider":"claude","text":"…","durationMs":4210}
```

| Method | Path         | Body / response |
| ------ | ------------ | --------------- |
| GET    | `/health`    | `{ "ok": true, "version": "1.0.0" }` |
| GET    | `/providers` | `{ "default": "claude", "providers": [{ "id", "name", "available" }] }` |
| POST   | `/prompt`    | body `{ "prompt", "provider"?, "model"? }` → `{ "provider", "text", "durationMs" }`, or `{ "error" }` with a 4xx/5xx status |

If the client disconnects, the CLI process is stopped too.

## Security notes

- The proxy listens on `127.0.0.1` only. Don't bind it to `0.0.0.0`: anyone who can reach the port could spend your agent CLI's quota.
- Browsers can only call it from the origins in `--origins`. Requests from any other website are refused, and so are requests whose `Host` header isn't local, which blocks DNS-rebinding tricks.
- `POST /prompt` requires `Content-Type: application/json`, which forces a CORS preflight check in browsers.
- Prompts are capped at 100,000 characters and request bodies at 256 KB.

## Troubleshooting

**"Can't reach the AI proxy at http://127.0.0.1:8787"**
The proxy isn't running, or it's on a different port. Start it with `npm run ai-proxy`. If you changed the port, set `VITE_AI_PROXY_URL` as shown under [Configuration](#configuration).

**"The AI proxy is running but found no agent CLI"**
Run `npm run ai-proxy -- --list`. Install a CLI, or point the proxy at its binary with `DELTA_AI_BIN_<ID>`. Restart the proxy after installing a CLI so it sees your updated `PATH`.

**"… exited with code 1 … If it isn't signed in, run: …"**
The CLI ran but failed, most often because it isn't signed in or your plan ran out. Run the login command shown in the error, then try `npm run ai-proxy -- --provider <id> --ask "hi"`.

**"Origin http://… is not allowed"**
You're serving DELTA from an origin the proxy doesn't know. Add it with `--origins`.

**"did not answer within 300s"**
Try a smaller request or a faster model, or raise `--timeout`. Some versions of `cursor-agent -p` are known to hang; updating the CLI usually fixes it.

**HTTP 429 "busy"**
Two prompts are already running. Wait for them, or raise `DELTA_AI_MAX_CONCURRENT`.

**Windows**
On Windows, npm installs most of these CLIs as `.cmd` shims. Node can only run those through a shell, and a shell would let prompt text be read as commands, so the proxy refuses. Install your CLI and run `npm run ai-proxy` inside [WSL](https://learn.microsoft.com/windows/wsl/install). DELTA in your Windows browser can still reach the proxy at `127.0.0.1:8787`.

**The circuit loaded, but it's wrong**
The agent wrote a circuit that parses but doesn't do what you asked. Check it in the **Analyze** panel. Press `Ctrl+Z` to get your previous circuit back, then try a more specific request, a different provider, or a stronger model (`--model`).
