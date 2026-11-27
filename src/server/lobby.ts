// Logika PvP online (tanpa ketergantungan ke socket — mudah diuji).
// Server bersifat otoritatif: setiap langkah divalidasi dengan engine yang sama dengan klien.
import { BLACK, type Color, WHITE } from "../engine/board";
import { Game } from "../engine/game";

export const EMOTES = ["👍", "👏", "😮", "😂", "🔥", "😅", "🤔", "😎"];
const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CLAIM_AFTER_MS = 60_000;      // lawan terputus selama ini → boleh klaim menang
const ROOM_IDLE_MS = 2 * 60 * 60_000;      // room dihapus bila tidak ada aktivitas 2 jam
const ROOM_EMPTY_MS = 10 * 60_000;         // …atau 10 menit setelah semua pemain pergi
const SESSION_IDLE_MS = 6 * 60 * 60_000;
const MAX_ROOMS = 2000;
const MAX_SESSIONS = 20000;

export interface Conn {
  id: number;
  send(msg: object): void;
  close(code?: number, reason?: string): void;
  session?: Session;
  watching?: string; // kode room yang ditonton (penonton)
}

export interface Session {
  token: string;
  pid: string;     // id publik (tidak rahasia)
  name: string;
  conn: Conn | null;
  room: string | null;
  lastSeen: number;
}

interface Seat { session: Session; offlineSince: number | null }

export interface Room {
  code: string;
  seats: Record<"b" | "w", Seat | null>;
  game: Game;
  status: "waiting" | "playing" | "over";
  rematch: Set<string>; // pid yang minta main lagi
  round: number;
  spectators: Set<Conn>;
  updated: number;
  quick: boolean;
}

export function sanitizeName(raw: unknown): string {
  let s = typeof raw === "string" ? raw : "";
  s = s.normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, "").replace(/\s+/g, " ").trim();
  s = Array.from(s).slice(0, 16).join("");
  return s || "Pemain " + Math.floor(1000 + Math.random() * 9000);
}

const key = (c: Color) => (c === BLACK ? "b" : "w") as "b" | "w";

export class Lobby {
  sessions = new Map<string, Session>();
  rooms = new Map<string, Room>();
  queue: Session[] = [];
  now: () => number = Date.now;
  rand: () => number = Math.random;

  private newCode(): string {
    for (;;) {
      let c = "";
      for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(this.rand() * CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }

  // ---------- pesan masuk ----------
  handle(conn: Conn, msg: any): void {
    if (!msg || typeof msg !== "object" || typeof msg.t !== "string") return;
    if (msg.t === "hello") return this.hello(conn, msg);
    if (msg.t === "ping") return conn.send({ t: "pong", at: msg.at ?? 0 });
    const s = conn.session;
    if (!s) return conn.send({ t: "error", code: "no-hello", msg: "Sesi belum dimulai." });
    s.lastSeen = this.now();
    switch (msg.t) {
      case "name": s.name = sanitizeName(msg.name); conn.send({ t: "welcome", token: s.token, pid: s.pid, name: s.name }); if (s.room) this.broadcast(s.room); return;
      case "create": this.create(s); return;
      case "join": return this.join(conn, String(msg.code ?? "").toUpperCase().slice(0, 8));
      case "quick": return this.quick(s);
      case "cancel": this.queue = this.queue.filter((q) => q !== s); conn.send({ t: "unqueued" }); return;
      case "move": return this.move(s, Number(msg.sq), Number(msg.n));
      case "resign": return this.resign(s);
      case "claim": return this.claim(s);
      case "rematch": return this.rematch(s);
      case "emote": return this.emote(s, msg.e);
      case "leave": return this.leave(conn);
    }
  }

  private hello(conn: Conn, msg: any) {
    let s = typeof msg.token === "string" ? this.sessions.get(msg.token) : undefined;
    if (!s) {
      if (this.sessions.size >= MAX_SESSIONS) this.trimSessions();
      s = { token: crypto.randomUUID(), pid: crypto.randomUUID().slice(0, 8), name: sanitizeName(msg.name), conn: null, room: null, lastSeen: this.now() };
      this.sessions.set(s.token, s);
    } else if (msg.name) s.name = sanitizeName(msg.name);
    if (s.conn && s.conn !== conn) {
      const old = s.conn;
      old.session = undefined;
      old.send({ t: "replaced" });
      old.close(4000, "replaced");
    }
    s.conn = conn; s.lastSeen = this.now();
    conn.session = s;
    conn.send({ t: "welcome", token: s.token, pid: s.pid, name: s.name });
    // kembali ke room yang sedang dimainkan (reconnect)
    if (s.room) {
      const r = this.rooms.get(s.room);
      const seat = r && this.seatOf(r, s);
      if (r && seat) { seat.offlineSince = null; this.broadcast(r.code); }
      else s.room = null;
    }
  }

  private seatOf(r: Room, s: Session): Seat | null {
    if (r.seats.b?.session === s) return r.seats.b;
    if (r.seats.w?.session === s) return r.seats.w;
    return null;
  }
  colorOf(r: Room, s: Session): Color | 0 {
    return r.seats.b?.session === s ? BLACK : r.seats.w?.session === s ? WHITE : 0;
  }

  private detach(s: Session) {
    this.queue = this.queue.filter((q) => q !== s);
    if (!s.room) return;
    const r = this.rooms.get(s.room);
    s.room = null;
    if (!r) return;
    const c = this.colorOf(r, s);
    if (!c) return;
    if (r.status === "playing") {
      r.game.finish("resign", c); // keluar saat bermain = menyerah
      r.status = "over";
    }
    r.seats[key(c)] = null;
    r.rematch.clear();
    if (!r.seats.b && !r.seats.w) { this.closeRoom(r); return; }
    this.broadcast(r.code);
  }

  private closeRoom(r: Room) {
    for (const sp of r.spectators) { sp.watching = undefined; sp.send({ t: "closed", code: r.code }); }
    this.rooms.delete(r.code);
  }

  private create(s: Session, quick = false): Room | null {
    this.detach(s);
    if (this.rooms.size >= MAX_ROOMS) { s.conn?.send({ t: "error", code: "full", msg: "Server sedang penuh, coba lagi sebentar." }); return null; }
    const color: Color = this.rand() < 0.5 ? BLACK : WHITE;
    const r: Room = { code: this.newCode(), seats: { b: null, w: null }, game: new Game(), status: "waiting", rematch: new Set(), round: 1, spectators: new Set(), updated: this.now(), quick };
    r.seats[key(color)] = { session: s, offlineSince: null };
    this.rooms.set(r.code, r);
    s.room = r.code;
    this.broadcast(r.code);
    return r;
  }

  private join(conn: Conn, code: string) {
    const s = conn.session!;
    const r = this.rooms.get(code);
    if (!r) return conn.send({ t: "error", code: "no-room", msg: `Room ${code || "?"} tidak ditemukan atau sudah ditutup.` });
    if (this.seatOf(r, s)) { this.seatOf(r, s)!.offlineSince = null; s.room = r.code; this.broadcast(r.code); return; }
    const free = !r.seats.b ? "b" : !r.seats.w ? "w" : null;
    if (free && r.status !== "playing") {
      this.detach(s);
      r.seats[free] = { session: s, offlineSince: null };
      s.room = r.code;
      if (r.seats.b && r.seats.w) this.startRound(r, false);
      this.broadcast(r.code);
      return;
    }
    // room penuh → menonton
    if (r.spectators.size >= 50) return conn.send({ t: "error", code: "full", msg: "Penonton room ini sudah penuh." });
    this.unwatch(conn);
    conn.watching = r.code;
    r.spectators.add(conn);
    this.broadcast(r.code);
  }

  unwatch(conn: Conn) {
    if (!conn.watching) return;
    const r = this.rooms.get(conn.watching);
    conn.watching = undefined;
    if (r) { r.spectators.delete(conn); this.broadcast(r.code); }
  }

  private quick(s: Session) {
    this.queue = this.queue.filter((q) => q !== s && q.conn);
    const other = this.queue.shift();
    if (!other) {
      this.detach(s);
      this.queue.push(s);
      s.conn?.send({ t: "queued" });
      return;
    }
    const r = this.create(other, true);
    if (!r) return;
    const free = r.seats.b ? "w" : "b";
    this.detach(s);
    r.seats[free] = { session: s, offlineSince: null };
    s.room = r.code;
    this.startRound(r, false);
    this.broadcast(r.code);
  }

  private startRound(r: Room, swap: boolean) {
    if (swap) { const b = r.seats.b; r.seats.b = r.seats.w; r.seats.w = b; r.round++; }
    r.game = new Game();
    r.status = "playing";
    r.rematch.clear();
    r.updated = this.now();
  }

  private move(s: Session, sq: number, n: number) {
    const r = s.room ? this.rooms.get(s.room) : undefined;
    if (!r || r.status !== "playing") return;
    const c = this.colorOf(r, s);
    if (!c || r.game.turn !== c) return s.conn?.send({ t: "error", code: "not-your-turn", msg: "Belum giliranmu." });
    if (!Number.isInteger(sq) || n !== r.game.moveList().length) { this.sendState(r, s.conn); return; }
    if (!r.game.play(sq)) { s.conn?.send({ t: "error", code: "illegal", msg: "Langkah tidak sah." }); this.sendState(r, s.conn); return; }
    if (r.game.over) r.status = "over";
    r.updated = this.now();
    this.broadcast(r.code);
  }

  private resign(s: Session) {
    const r = s.room ? this.rooms.get(s.room) : undefined;
    if (!r || r.status !== "playing") return;
    const c = this.colorOf(r, s);
    if (!c) return;
    r.game.finish("resign", c);
    r.status = "over";
    r.updated = this.now();
    this.broadcast(r.code);
  }

  private claim(s: Session) {
    const r = s.room ? this.rooms.get(s.room) : undefined;
    if (!r || r.status !== "playing") return;
    const c = this.colorOf(r, s);
    if (!c) return;
    const opp = r.seats[key(-c as Color)];
    if (!opp || opp.offlineSince === null || this.now() - opp.offlineSince < CLAIM_AFTER_MS) {
      return s.conn?.send({ t: "error", code: "too-early", msg: "Lawan belum cukup lama terputus." });
    }
    r.game.finish("abandon", -c as Color);
    r.status = "over";
    this.broadcast(r.code);
  }

  private rematch(s: Session) {
    const r = s.room ? this.rooms.get(s.room) : undefined;
    if (!r || r.status !== "over" || !this.colorOf(r, s)) return;
    r.rematch.add(s.pid);
    if (r.seats.b && r.seats.w && r.rematch.has(r.seats.b.session.pid) && r.rematch.has(r.seats.w.session.pid)) this.startRound(r, true);
    this.broadcast(r.code);
  }

  private emote(s: Session, e: unknown) {
    const r = s.room ? this.rooms.get(s.room) : undefined;
    if (!r || typeof e !== "string" || !EMOTES.includes(e)) return;
    const c = this.colorOf(r, s);
    if (!c) return;
    for (const conn of this.audience(r)) conn.send({ t: "emote", color: c, e });
  }

  private leave(conn: Conn) {
    this.unwatch(conn);
    if (conn.session) this.detach(conn.session);
    conn.send({ t: "left" });
  }

  disconnect(conn: Conn) {
    this.unwatch(conn);
    const s = conn.session;
    if (!s || s.conn !== conn) return;
    s.conn = null;
    s.lastSeen = this.now();
    this.queue = this.queue.filter((q) => q !== s);
    const r = s.room ? this.rooms.get(s.room) : undefined;
    const seat = r && this.seatOf(r, s);
    if (r && seat) { seat.offlineSince = this.now(); this.broadcast(r.code); }
  }

  // ---------- keluar ----------
  private audience(r: Room): Conn[] {
    const out: Conn[] = [];
    for (const k of ["b", "w"] as const) { const c = r.seats[k]?.session.conn; if (c) out.push(c); }
    for (const sp of r.spectators) out.push(sp);
    return out;
  }

  stateFor(r: Room, viewer: Session | undefined) {
    const t = this.now();
    const seat = (k: "b" | "w") => {
      const st = r.seats[k];
      return st ? { name: st.session.name, pid: st.session.pid, online: !!st.session.conn, offlineMs: st.offlineSince === null ? 0 : t - st.offlineSince, rematch: r.rematch.has(st.session.pid) } : null;
    };
    return {
      t: "room", code: r.code, you: viewer ? this.colorOf(r, viewer) : 0,
      seats: { b: seat("b"), w: seat("w") }, moves: r.game.moveList(), turn: r.game.turn,
      status: r.status, result: r.game.result, round: r.round, spectators: r.spectators.size, quick: r.quick,
      claimAfterMs: CLAIM_AFTER_MS,
    };
  }

  private sendState(r: Room, conn: Conn | null | undefined) {
    if (conn) conn.send(this.stateFor(r, conn.session && this.colorOf(r, conn.session) ? conn.session : undefined));
  }

  broadcast(code: string) {
    const r = this.rooms.get(code);
    if (!r) return;
    for (const conn of this.audience(r)) this.sendState(r, conn);
  }

  /** Buang sesi lama yang tidak terhubung & tidak sedang di room (perlindungan memori). */
  private trimSessions() {
    for (const [tok, s] of this.sessions) {
      if (this.sessions.size < MAX_SESSIONS * 0.8) break;
      if (!s.conn && !s.room) this.sessions.delete(tok);
    }
  }

  /** Bersih-bersih berkala. */
  sweep() {
    const t = this.now();
    for (const r of this.rooms.values()) {
      const seats = [r.seats.b, r.seats.w].filter(Boolean) as Seat[];
      const allGone = seats.every((st) => !st.session.conn && st.offlineSince !== null && t - st.offlineSince > ROOM_EMPTY_MS);
      if (allGone || t - r.updated > ROOM_IDLE_MS) {
        for (const st of seats) if (st.session.room === r.code) st.session.room = null;
        this.closeRoom(r);
      }
    }
    for (const [tok, s] of this.sessions) if (!s.conn && t - s.lastSeen > SESSION_IDLE_MS) this.sessions.delete(tok);
  }
}
