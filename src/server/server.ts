// Server MiniThello: menyajikan file hasil build (hanya dari folder dist/) + WebSocket /ws untuk PvP online.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";
import { type Conn, Lobby } from "./lobby";

const PORT = Number(process.env.PORT ?? 33338);
const HOST = process.env.HOST ?? "0.0.0.0";
const DIST = resolve(import.meta.dir, "../../dist");

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
  ".json": "application/json",
  ".txt": "text/plain; charset=utf-8",
};

interface Asset { body: Uint8Array<ArrayBuffer>; gz: Uint8Array<ArrayBuffer> | null; type: string; etag: string; cache: string }
const assets = new Map<string, Asset>();

function loadAssets(dir: string) {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".")) continue; // jangan pernah menyajikan dotfile (.git, .env, …)
    const full = join(dir, name);
    if (statSync(full).isDirectory()) { loadAssets(full); continue; }
    const type = TYPES[extname(name)];
    if (!type) continue;
    const body = new Uint8Array(readFileSync(full)) as Uint8Array<ArrayBuffer>;
    const compressible = /text|javascript|json|svg/.test(type) && body.length > 1024;
    const url = "/" + relative(DIST, full).split("\\").join("/");
    const immutable = url.startsWith("/fonts/");
    assets.set(url, {
      body, type,
      gz: compressible ? (Bun.gzipSync(body, { level: 9 }) as Uint8Array<ArrayBuffer>) : null,
      etag: '"' + Bun.hash(body).toString(36) + '"',
      cache: immutable ? "public, max-age=31536000, immutable" : "no-cache",
    });
  }
}
loadAssets(DIST);
if (!assets.has("/index.html")) { console.error("dist/index.html tidak ada — jalankan `bun run build` dulu."); process.exit(1); }

const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self' ws: wss:; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "X-Frame-Options": "DENY",
};

function serveAsset(req: Request, path: string): Response {
  const a = assets.get(path)!;
  const headers: Record<string, string> = { ...SECURITY_HEADERS, "Content-Type": a.type, "Cache-Control": a.cache, ETag: a.etag, Vary: "Accept-Encoding" };
  if (req.headers.get("if-none-match") === a.etag) return new Response(null, { status: 304, headers });
  if (a.gz && /\bgzip\b/.test(req.headers.get("accept-encoding") ?? "")) {
    headers["Content-Encoding"] = "gzip";
    return new Response(req.method === "HEAD" ? null : a.gz, { headers });
  }
  return new Response(req.method === "HEAD" ? null : a.body, { headers });
}

// ---------- WebSocket ----------
const lobby = new Lobby();
setInterval(() => lobby.sweep(), 60_000).unref?.();

interface WsData { conn: Conn; ip: string; tokens: number; last: number }
let nextId = 1;
const perIp = new Map<string, number>();
const MAX_CONN_PER_IP = 24;

const server = Bun.serve<WsData>({
  port: PORT,
  hostname: HOST,
  idleTimeout: 60,
  fetch(req, srv) {
    const url = new URL(req.url);
    const path = url.pathname;
    if (path === "/ws") {
      const ip = (req.headers.get("x-real-ip") ?? srv.requestIP(req)?.address ?? "?").slice(0, 64);
      if ((perIp.get(ip) ?? 0) >= MAX_CONN_PER_IP) return new Response("Terlalu banyak koneksi", { status: 429 });
      const ok = srv.upgrade(req, { data: { conn: null as unknown as Conn, ip, tokens: 30, last: Date.now() } });
      return ok ? undefined : new Response("WebSocket diperlukan", { status: 426 });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: SECURITY_HEADERS });
    if (path === "/healthz") return Response.json({ ok: true, rooms: lobby.rooms.size, sessions: lobby.sessions.size });
    // tautan undangan pendek: /r/KODE → aplikasi membuka room tsb
    const m = /^\/r\/([A-Za-z0-9]{4,8})\/?$/.exec(path);
    if (m) return new Response(null, { status: 302, headers: { Location: "/#/online/" + m[1].toUpperCase() } });
    if (path === "/" || path === "/index.html") return serveAsset(req, "/index.html");
    if (assets.has(path)) return serveAsset(req, path);
    return new Response("404 — tidak ditemukan", { status: 404, headers: { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8" } });
  },
  websocket: {
    maxPayloadLength: 2048,
    idleTimeout: 120,
    sendPings: true,
    open(ws) {
      perIp.set(ws.data.ip, (perIp.get(ws.data.ip) ?? 0) + 1);
      ws.data.conn = {
        id: nextId++,
        send: (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); },
        close: (code, reason) => ws.close(code, reason),
      };
    },
    message(ws, raw) {
      // token bucket sederhana: ±10 pesan/detik, burst 30
      const d = ws.data, t = Date.now();
      d.tokens = Math.min(30, d.tokens + ((t - d.last) / 1000) * 10);
      d.last = t;
      if (d.tokens < 1) { ws.close(1008, "rate limit"); return; }
      d.tokens -= 1;
      let msg: unknown;
      try { msg = JSON.parse(typeof raw === "string" ? raw : new TextDecoder().decode(raw)); } catch { return; }
      try { lobby.handle(d.conn, msg); } catch (e) { console.error("handle error", e); }
    },
    close(ws) {
      const n = (perIp.get(ws.data.ip) ?? 1) - 1;
      if (n <= 0) perIp.delete(ws.data.ip); else perIp.set(ws.data.ip, n);
      if (ws.data.conn) lobby.disconnect(ws.data.conn);
    },
  },
});

console.log(`MiniThello berjalan di http://${HOST}:${server.port} (${assets.size} file)`);
