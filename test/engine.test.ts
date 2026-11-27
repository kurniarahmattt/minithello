import { describe, expect, test } from "bun:test";
import { BLACK, WHITE, countDiscs, initialBoard, legalMoves, parseSq, perft, sqName } from "../src/engine/board";
import { Game } from "../src/engine/game";
import { evaluate, evalBreakdown } from "../src/engine/evaluate";
import { Searcher } from "../src/engine/search";
import { LEVELS, chooseMove, levelById } from "../src/engine/ai";
import { traceSearch } from "../src/engine/trace";

describe("aturan", () => {
  test("posisi awal & langkah legal hitam", () => {
    const b = initialBoard();
    expect(countDiscs(b)).toEqual({ black: 2, white: 2, empty: 60 });
    expect(legalMoves(b, BLACK).map(sqName).sort()).toEqual(["c4", "d3", "e6", "f5"]);
  });
  test("perft 1–7 sesuai nilai standar", () => {
    const want = [1, 4, 12, 56, 244, 1396, 8200, 55092];
    for (let d = 0; d <= 7; d++) expect(perft(initialBoard(), BLACK, d)).toBe(want[d]);
  });
  test("notasi petak", () => {
    for (let s = 0; s < 64; s++) expect(parseSq(sqName(s))).toBe(s);
  });
  test("Game: pass otomatis & undo", () => {
    // permainan acak sampai selesai, lalu undo semua → kembali ke awal
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    for (let k = 0; k < 30; k++) {
      const g = new Game();
      while (!g.over) { const ms = legalMoves(g.board, g.turn); expect(ms.length).toBeGreaterThan(0); g.play(ms[Math.floor(rnd() * ms.length)]); }
      const c = countDiscs(g.board);
      expect(g.result!.black).toBe(c.black);
      const replay = Game.fromMoves(g.moveList());
      expect(Array.from(replay.board)).toEqual(Array.from(g.board));
      while (g.undo()) {}
      expect(Array.from(g.board)).toEqual(Array.from(initialBoard()));
      expect(g.turn).toBe(BLACK);
    }
  });
  test("langkah ilegal ditolak", () => {
    const g = new Game();
    expect(g.play(0)).toBeNull();
    expect(g.play(parseSq("d3"))).not.toBeNull();
    expect(g.turn).toBe(WHITE);
  });
});

describe("evaluasi & pencarian", () => {
  test("evaluasi simetris", () => {
    const g = Game.fromMoves(["d3", "c5", "f6", "f5", "e6", "e3"].map(parseSq));
    expect(evaluate(g.board, BLACK)).toBe(-evaluate(g.board, WHITE));
    expect(evalBreakdown(g.board, BLACK).total).toBe(evaluate(g.board, BLACK));
  });
  test("ambil sudut bila tersedia", () => {
    // susun posisi di mana hitam bisa ambil a1
    const g = new Game();
    g.board.fill(0);
    g.board[parseSq("a1")] = 0; g.board[parseSq("b2")] = WHITE; g.board[parseSq("c3")] = BLACK;
    g.board[parseSq("e5")] = WHITE; g.board[parseSq("f6")] = BLACK; g.board[parseSq("h8")] = 0;
    const r = new Searcher().search(g.board, BLACK, { depth: 3 });
    expect(["a1"]).toContain(sqName(r.move));
  });
  test("endgame eksak", () => {
    let seed = 3;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
    const g = new Game();
    while (!g.over && countDiscs(g.board).empty > 10) { const ms = legalMoves(g.board, g.turn); g.play(ms[Math.floor(rnd() * ms.length)]); }
    const r = new Searcher().search(g.board, g.turn, { depth: 3, endgameEmpties: 12 });
    expect(r.exact).toBe(true);
  });
  test("semua level memberi langkah legal", () => {
    const g = Game.fromMoves(["f5", "d6", "c3", "d3", "c4"].map(parseSq));
    for (const l of LEVELS) {
      const r = chooseMove(g.board, g.turn, l);
      expect(legalMoves(g.board, g.turn)).toContain(r.move);
    }
    expect(chooseMove(initialBoard(), BLACK, levelById("retro")).move).toBe(parseSq("d3"));
  });
  test("trace alpha-beta = minimax, simpul lebih sedikit", () => {
    const g = Game.fromMoves(["f5", "d6", "c3", "d3", "c4", "f4"].map(parseSq));
    const plain = traceSearch(g.board, g.turn, 3, false);
    const ab = traceSearch(g.board, g.turn, 3, true);
    expect(ab.root.value).toBe(plain.root.value);
    expect(ab.stats.nodes).toBeLessThan(plain.stats.nodes);
    expect(ab.plainNodes).toBe(plain.stats.nodes);
    const sr = new Searcher().search(g.board, g.turn, { depth: 3 });
    expect(sr.score).toBe(ab.root.value);
  });
});
