#!/usr/bin/env node
// DELTA application server: accounts plus per-user projects and tutor
// conversations. In production it also serves the built app from dist/.
//
//   node server/server.mjs               listen on 127.0.0.1:8788
//
// Env: DELTA_PORT, DELTA_HOST, DELTA_DB (default data/delta.db),
//      DELTA_SECURE_COOKIES=1 (set when served over HTTPS),
//      DELTA_ALLOW_SIGNUP=0 (close registration)
//
// AI requests never pass through this server; the browser talks to the local
// CLI proxy (cli-proxy/) directly.

import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { createReadStream, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { openDatabase } from "./db.mjs";

const scryptAsync = promisify(scrypt);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");

const COOKIE = "delta_session";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_BODY = 2 * 1024 * 1024;
const MAX_DOCS_PER_COLLECTION = 500;
const COLLECTIONS = new Set(["projects", "conversations"]);
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 20;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scryptAsync(password, salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

async function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const actual = await scryptAsync(password, Buffer.from(salt, "hex"), 64);
  return timingSafeEqual(actual, Buffer.from(hash, "hex"));
}

const sha256 = (value) => createHash("sha256").update(value).digest("hex");

export function createServer({
  database = process.env.DELTA_DB ?? path.join(ROOT, "data", "delta.db"),
  secureCookies = process.env.DELTA_SECURE_COOKIES === "1",
  allowSignup = process.env.DELTA_ALLOW_SIGNUP !== "0",
} = {}) {
  const db = openDatabase(database);
  const attempts = new Map(); // ip -> { count, resetAt }
  // Verified against when the username doesn't exist, so both paths take as long.
  const dummyHash = hashPassword(randomBytes(16).toString("hex"));

  const sql = {
    userByName: db.prepare("SELECT * FROM users WHERE username = ?"),
    addUser: db.prepare("INSERT INTO users (username, password_hash, created_at) VALUES (?, ?, ?)"),
    addSession: db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)"),
    session: db.prepare(
      "SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
    ),
    dropSession: db.prepare("DELETE FROM sessions WHERE token_hash = ?"),
    dropExpired: db.prepare("DELETE FROM sessions WHERE expires_at <= ?"),
    list: db.prepare(
      "SELECT id, name, updated_at AS updatedAt FROM documents WHERE user_id = ? AND collection = ? ORDER BY updated_at DESC",
    ),
    get: db.prepare(
      "SELECT id, name, data, updated_at AS updatedAt FROM documents WHERE user_id = ? AND collection = ? AND id = ?",
    ),
    count: db.prepare("SELECT COUNT(*) AS n FROM documents WHERE user_id = ? AND collection = ?"),
    put: db.prepare(`
      INSERT INTO documents (user_id, collection, id, name, data, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (user_id, collection, id) DO UPDATE SET name = excluded.name, data = excluded.data, updated_at = excluded.updated_at
    `),
    remove: db.prepare("DELETE FROM documents WHERE user_id = ? AND collection = ? AND id = ?"),
  };

  const tokenFrom = (req) =>
    (req.headers.cookie ?? "")
      .split(";")
      .map((c) => c.trim().split("="))
      .find(([k]) => k === COOKIE)?.[1];

  const currentUser = (req) => {
    const token = tokenFrom(req);
    return token ? sql.session.get(sha256(token), Date.now()) ?? null : null;
  };

  const cookie = (value, maxAgeSeconds) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAgeSeconds}${secureCookies ? "; Secure" : ""}`;

  function startSession(res, userId) {
    const token = randomBytes(32).toString("hex");
    sql.dropExpired.run(Date.now());
    sql.addSession.run(sha256(token), userId, Date.now() + SESSION_MS);
    res.setHeader("Set-Cookie", cookie(token, SESSION_MS / 1000));
  }

  function send(res, status, body) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    res.end(JSON.stringify(body));
  }

  function readJson(req) {
    return new Promise((resolve, reject) => {
      const chunks = [];
      let size = 0;
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY) {
          reject(new HttpError(413, "That's too large to save."));
          req.destroy();
        } else chunks.push(chunk);
      });
      req.on("end", () => {
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
          if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
          resolve(body);
        } catch {
          reject(new HttpError(400, "Body must be a JSON object."));
        }
      });
      req.on("error", reject);
    });
  }

  /** Cross-site request protection for anything that changes data. */
  function assertSameOrigin(req) {
    const { origin, host } = req.headers;
    if (origin) {
      let originHost = null;
      try { originHost = new URL(origin).host; } catch { /* "null" origin */ }
      if (originHost !== host) throw new HttpError(403, "Cross-origin requests are not allowed.");
    }
    if (req.method !== "DELETE" && !(req.headers["content-type"] ?? "").includes("application/json")) {
      throw new HttpError(415, "Content-Type must be application/json.");
    }
  }

  function throttle(req) {
    const ip = req.socket.remoteAddress ?? "";
    const now = Date.now();
    const entry = attempts.get(ip);
    if (!entry || entry.resetAt < now) attempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    else if (++entry.count > LOGIN_MAX_ATTEMPTS) {
      throw new HttpError(429, "Too many attempts. Wait a few minutes and try again.");
    }
  }

  async function api(req, res, url) {
    const parts = url.pathname.split("/").filter(Boolean).slice(1); // drop "api"
    const [first, second] = parts;
    if (req.method !== "GET") assertSameOrigin(req);

    if (first === "auth") {
      if (req.method === "GET" && second === "me") {
        const user = currentUser(req);
        return send(res, 200, { user: user && { username: user.username }, allowSignup });
      }
      if (req.method === "POST" && (second === "register" || second === "login")) {
        throttle(req);
        const body = await readJson(req);
        const username = String(body.username ?? "").trim().toLowerCase();
        const password = String(body.password ?? "");
        if (second === "register") {
          if (!allowSignup) throw new HttpError(403, "Sign-up is closed on this server.");
          if (!/^[a-z0-9._@+-]{3,64}$/.test(username)) {
            throw new HttpError(400, "Username must be 3–64 characters: letters, numbers, . _ - + @");
          }
          if (password.length < 8 || password.length > 200) {
            throw new HttpError(400, "Password must be at least 8 characters.");
          }
          const hash = await hashPassword(password);
          let id;
          try {
            id = Number(sql.addUser.run(username, hash, Date.now()).lastInsertRowid);
          } catch {
            throw new HttpError(409, "That username is taken.");
          }
          startSession(res, id);
          return send(res, 201, { user: { username } });
        }
        const user = sql.userByName.get(username);
        const ok = await verifyPassword(password.slice(0, 200), user?.password_hash ?? (await dummyHash));
        if (!user || !ok) throw new HttpError(401, "Wrong username or password.");
        startSession(res, user.id);
        return send(res, 200, { user: { username: user.username } });
      }
      if (req.method === "POST" && second === "logout") {
        const token = tokenFrom(req);
        if (token) sql.dropSession.run(sha256(token));
        res.setHeader("Set-Cookie", cookie("", 0));
        return send(res, 200, { ok: true });
      }
      throw new HttpError(404, "Not found.");
    }

    if (!COLLECTIONS.has(first) || parts.length > 2) throw new HttpError(404, "Not found.");
    const user = currentUser(req);
    if (!user) throw new HttpError(401, "Sign in first.");

    if (!second) {
      if (req.method !== "GET") throw new HttpError(405, "Method not allowed.");
      return send(res, 200, sql.list.all(user.id, first));
    }
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(second)) throw new HttpError(400, "Invalid id.");

    if (req.method === "GET") {
      const row = sql.get.get(user.id, first, second);
      if (!row) throw new HttpError(404, "Not found.");
      return send(res, 200, { ...row, data: JSON.parse(row.data) });
    }
    if (req.method === "PUT") {
      const body = await readJson(req);
      const name = String(body.name ?? "").trim().slice(0, 120) || "Untitled";
      if (body.data === undefined) throw new HttpError(400, "Missing data.");
      if (!sql.get.get(user.id, first, second) && sql.count.get(user.id, first).n >= MAX_DOCS_PER_COLLECTION) {
        throw new HttpError(409, `You've reached the limit of ${MAX_DOCS_PER_COLLECTION} ${first}.`);
      }
      const updatedAt = Date.now();
      sql.put.run(user.id, first, second, name, JSON.stringify(body.data), updatedAt);
      return send(res, 200, { id: second, name, updatedAt });
    }
    if (req.method === "DELETE") {
      sql.remove.run(user.id, first, second);
      return send(res, 200, { ok: true });
    }
    throw new HttpError(405, "Method not allowed.");
  }

  const MIME = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".wasm": "application/wasm",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".ttf": "font/ttf",
  };

  function serveStatic(req, res, url) {
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Method not allowed." });
    const isFile = (p) => {
      try { return statSync(p).isFile(); } catch { return false; }
    };
    const wanted = url.pathname === "/landing" || url.pathname === "/landing/" ? "/landing.html" : url.pathname;
    let file = path.join(DIST, path.normalize(decodeURIComponent(wanted)));
    if (!file.startsWith(DIST + path.sep) || !isFile(file)) file = path.join(DIST, "index.html");
    if (!isFile(file)) return send(res, 404, { error: "Build the app first: npm run build" });
    res.writeHead(200, {
      "Content-Type": MIME[path.extname(file)] ?? "application/octet-stream",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") return res.end();
    createReadStream(file).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname === "/api" || url.pathname.startsWith("/api/")) await api(req, res, url);
      else serveStatic(req, res, url);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      if (status === 500) console.error(err);
      if (!res.headersSent) send(res, status, { error: status === 500 ? "Server error." : err.message });
    }
  });
  server.on("close", () => db.close());
  return server;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.env.DELTA_PORT ?? 8788);
  const host = process.env.DELTA_HOST ?? "127.0.0.1";
  createServer().listen(port, host, () => console.log(`DELTA server listening on http://${host}:${port}`));
}
