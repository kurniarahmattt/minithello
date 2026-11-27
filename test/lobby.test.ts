import { describe, expect, test } from "bun:test";
import { legalMoves } from "../src/engine/board";
import { Game } from "../src/engine/game";
import { CLAIM_AFTER_MS, type Conn, Lobby, sanitizeName } from "../src/server/lobby";

function mkConn(id: number) {
  const inbox: any[] = [];
  const c: Conn & { inbox: any[]; closed: boolean } = { id, inbox, closed: false, send: (m) => inbox.push(m), close: () => { c.closed = true; } };
  return c;
}
const last = (c: { inbox: any[] }, t: string) => [...c.inbox].reverse().find((m) => m.t === t);

function setup() {
  const L = new Lobby();
  let t = 1_000_000;
  L.now = () => t;
  const a = mkConn(1), b = mkConn(2);
  L.handle(a, { t: "hello", name: "Andi" });
  L.handle(b, { t: "hello", name: "Budi" });
  L.handle(a, { t: "create" });
  const code = last(a, "room").code as string;
  L.handle(b, { t: "join", code });
  const st = last(a, "room");
  const black = st.you === 1 ? a : b, white = st.you === 1 ? b : a;
  return { L, a, b, code, black, white, tick: (ms: number) => { t += ms; } };
}

describe("lobby", () => {
  test("buat & gabung room → permainan dimulai", () => {
    const { a, b } = setup();
    const sa = last(a, "room"), sb = last(b, "room");
    expect(sa.status).toBe("playing");
    expect(sb.status).toBe("playing");
    expect(sa.you).toBe(-sb.you);
    expect(sa.seats.b.name === "Andi" || sa.seats.w.name === "Andi").toBe(true);
  });

  test("langkah divalidasi server & disiarkan", () => {
    const { L, black, white } = setup();
    L.handle(white, { t: "move", sq: 19, n: 0 }); // bukan giliran putih
    expect(last(white, "error").code).toBe("not-your-turn");
    L.handle(black, { t: "move", sq: 0, n: 0 }); // ilegal
    expect(last(black, "error").code).toBe("illegal");
    L.handle(black, { t: "move", sq: 19, n: 0 }); // d3
    expect(last(white, "room").moves).toEqual([19]);
    L.handle(white, { t: "move", sq: 18, n: 0 }); // n basi → diabaikan
    expect(last(white, "room").moves).toEqual([19]);
  });

  test("permainan penuh sampai selesai", () => {
    const { L, black, white } = setup();
    const g = new Game();
    let guard = 0;
    while (!g.over && guard++ < 100) {
      const ms = legalMoves(g.board, g.turn);
      const who = g.turn === 1 ? black : white;
      L.handle(who, { t: "move", sq: ms[0], n: g.moveList().length });
      g.play(ms[0]);
    }
    const st = last(black, "room");
    expect(st.status).toBe("over");
    expect(st.result.black + st.result.white).toBeLessThanOrEqual(64);
    expect(st.moves).toEqual(g.moveList());
  });

  test("menyerah, main lagi tukar warna", () => {
    const { L, a, b } = setup();
    const before = last(a, "room").you;
    L.handle(a, { t: "resign" });
    expect(last(b, "room").status).toBe("over");
    expect(last(b, "room").result.winner).toBe(-before);
    L.handle(a, { t: "rematch" });
    expect(last(a, "room").status).toBe("over");
    L.handle(b, { t: "rematch" });
    const st = last(a, "room");
    expect(st.status).toBe("playing");
    expect(st.round).toBe(2);
    expect(st.you).toBe(-before);
  });

  test("reconnect dengan token kembali ke kursi yang sama", () => {
    const { L, a, b, code } = setup();
    const token = last(a, "welcome").token;
    const you = last(a, "room").you;
    L.disconnect(a);
    expect(last(b, "room").seats[you === 1 ? "b" : "w"].online).toBe(false);
    const a2 = mkConn(9);
    L.handle(a2, { t: "hello", token });
    const st = last(a2, "room");
    expect(st.code).toBe(code);
    expect(st.you).toBe(you);
  });

  test("klaim menang hanya setelah lawan lama terputus", () => {
    const { L, a, b, tick } = setup();
    L.disconnect(b);
    L.handle(a, { t: "claim" });
    expect(last(a, "error").code).toBe("too-early");
    tick(CLAIM_AFTER_MS + 1);
    L.handle(a, { t: "claim" });
    const st = last(a, "room");
    expect(st.status).toBe("over");
    expect(st.result.reason).toBe("abandon");
    expect(st.result.winner).toBe(st.you);
  });

  test("penonton & room penuh", () => {
    const { L, code } = setup();
    const c = mkConn(3);
    L.handle(c, { t: "hello", name: "Cici" });
    L.handle(c, { t: "join", code });
    expect(last(c, "room").you).toBe(0);
    expect(last(c, "room").spectators).toBe(1);
  });

  test("cari lawan acak memasangkan dua pemain", () => {
    const L = new Lobby();
    const a = mkConn(1), b = mkConn(2);
    L.handle(a, { t: "hello" }); L.handle(b, { t: "hello" });
    L.handle(a, { t: "quick" });
    expect(last(a, "queued")).toBeTruthy();
    L.handle(b, { t: "quick" });
    expect(last(a, "room").status).toBe("playing");
    expect(last(b, "room").code).toBe(last(a, "room").code);
  });

  test("emote hanya dari daftar & nama disanitasi", () => {
    const { L, a, b } = setup();
    L.handle(a, { t: "emote", e: "<script>" });
    expect(last(b, "emote")).toBeUndefined();
    L.handle(a, { t: "emote", e: "🔥" });
    expect(last(b, "emote").e).toBe("🔥");
    expect(sanitizeName("  a‮b\u0000c   d  ")).toBe("abc d");
    expect(Array.from(sanitizeName("x".repeat(50))).length).toBe(16);
  });

  test("room kosong dibersihkan", () => {
    const { L, a, b, code, tick } = setup();
    L.handle(a, { t: "leave" });
    L.handle(b, { t: "leave" });
    expect(L.rooms.has(code)).toBe(false);
    const { L: L2, a: a2, b: b2, code: c2, tick: t2 } = setup();
    L2.disconnect(a2); L2.disconnect(b2);
    t2(11 * 60_000);
    L2.sweep();
    expect(L2.rooms.has(c2)).toBe(false);
    void tick;
  });
});
