// Runs everything needed for development: the web app, the account server and
// the AI proxy. Ctrl+C stops all three.
import { spawn } from "node:child_process";

const services = [
  ["web", ["node_modules/vite/bin/vite.js"]],
  ["server", ["--disable-warning=ExperimentalWarning", "server/server.mjs"]],
  ["ai", ["cli-proxy/server.mjs", ...process.argv.slice(2)]],
];

const children = services.map(([name, args]) => {
  const child = spawn(process.execPath, args, { stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8").on("data", (text) => {
      for (const line of text.split("\n")) if (line.trim()) console.log(`[${name}] ${line}`);
    });
  }
  // The AI proxy is optional: the simulator and accounts work without it.
  child.on("exit", (code) => {
    if (stopping) return;
    console.log(`[${name}] exited with code ${code}`);
    if (name !== "ai") stop(code ?? 1);
  });
  return child;
});

let stopping = false;
function stop(code = 0) {
  stopping = true;
  for (const child of children) child.kill("SIGTERM");
  process.exitCode = code;
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
