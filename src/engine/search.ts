// Pencarian minimax (bentuk negamax) dengan alpha-beta pruning, iterative deepening,
// batas waktu, dan pencarian akhir permainan yang eksak (endgame solver).
import { type Board, type Color, EMPTY, legalMoves, makeMove, mobility, undoMove } from "./board";
import { evaluate } from "./evaluate";

export const WIN = 100000;
export const PASS = -2;

// Bobot statis petak — hanya untuk MENGURUTKAN langkah (sudut dulu, X-square terakhir).
export const SQUARE_ORDER = [
  100, -20, 10, 5, 5, 10, -20, 100,
  -20, -50, -2, -2, -2, -2, -50, -20,
  10, -2, 1, 1, 1, 1, -2, 10,
  5, -2, 1, 0, 0, 1, -2, 5,
  5, -2, 1, 0, 0, 1, -2, 5,
  10, -2, 1, 1, 1, 1, -2, 10,
  -20, -50, -2, -2, -2, -2, -50, -20,
  100, -20, 10, 5, 5, 10, -20, 100,
];

export interface SearchResult {
  move: number;        // -1 bila tidak ada langkah
  score: number;       // dari sudut pandang pemain yang jalan
  depth: number;       // kedalaman terakhir yang selesai penuh
  exact: boolean;      // true bila hasil pencarian sampai akhir permainan
  nodes: number;
  timeMs: number;
  pv: number[];        // variasi utama (PASS = -2)
}

export interface SearchOptions {
  depth: number;          // kedalaman maksimum
  timeMs?: number;        // batas waktu (iterative deepening berhenti bila habis)
  endgameEmpties?: number; // jika sisa petak kosong ≤ ini, coba hitung eksak sampai akhir
}

const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
class Abort {}
const ABORT = new Abort();

function emptiesOf(b: Board): number { let n = 0; for (let s = 0; s < 64; s++) if (b[s] === EMPTY) n++; return n; }

function finalScore(b: Board, p: number): number {
  let d = 0, e = 0;
  for (let s = 0; s < 64; s++) { if (b[s] === p) d++; else if (b[s] === -p) d--; else e++; }
  // aturan resmi: petak kosong menjadi milik pemenang
  if (d > 0) return WIN + d + e;
  if (d < 0) return -WIN + d - e;
  return 0;
}

export function isWinScore(v: number) { return Math.abs(v) >= WIN - 64; }

/** Mesin pencari; satu instance dipakai berulang (tabel history disimpan antar-iterasi). */
export class Searcher {
  nodes = 0;
  private deadline = Infinity;
  private exact = false;
  private hist = [new Int32Array(64), new Int32Array(64)];
  private pvTab: number[][] = Array.from({ length: 80 }, () => []);

  private order(b: Board, ms: number[], p: number, depth: number) {
    const h = this.hist[p === 1 ? 0 : 1];
    if (this.exact && depth > 6) {
      // endgame: "fastest-first" — dahulukan langkah yang menyisakan sedikit pilihan bagi lawan
      const key = new Map<number, number>();
      for (const m of ms) {
        const f = makeMove(b, m, p);
        key.set(m, mobility(b, -p) * 64 - SQUARE_ORDER[m]);
        undoMove(b, m, f, p);
      }
      ms.sort((a, c) => key.get(a)! - key.get(c)!);
    } else {
      ms.sort((a, c) => (h[c] + SQUARE_ORDER[c] * 8) - (h[a] + SQUARE_ORDER[a] * 8));
    }
  }

  negamax(b: Board, p: number, depth: number, alpha: number, beta: number, ply: number, passed: boolean): number {
    this.nodes++;
    if ((this.nodes & 2047) === 0 && now() > this.deadline) throw ABORT;
    const pvRow = this.pvTab[ply];
    pvRow.length = 0;
    if (depth <= 0) return this.exact ? finalScore(b, p) : evaluate(b, p);
    const ms = legalMoves(b, p);
    if (ms.length === 0) {
      if (passed) return finalScore(b, p); // dua pemain sama-sama tidak bisa jalan → selesai
      const v = -this.negamax(b, -p, depth, -beta, -alpha, ply + 1, true);
      pvRow.push(PASS, ...this.pvTab[ply + 1]);
      return v;
    }
    if (ms.length > 1) this.order(b, ms, p, depth);
    let best = -Infinity, bestM = ms[0];
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      const f = makeMove(b, m, p);
      const v = -this.negamax(b, -p, depth - 1, -beta, -alpha, ply + 1, false);
      undoMove(b, m, f, p);
      if (v > best) {
        best = v; bestM = m;
        pvRow.length = 0; pvRow.push(m, ...this.pvTab[ply + 1]);
      }
      if (v > alpha) alpha = v;
      if (alpha >= beta) break; // cutoff alpha-beta: sisa langkah tidak perlu diperiksa
    }
    this.hist[p === 1 ? 0 : 1][bestM] += depth * depth;
    return best;
  }

  /** Cari di akar dengan urutan `rootMoves`; mengembalikan skor tiap langkah (batas bawah untuk yang terpotong). */
  private root(b: Board, p: number, depth: number, rootMoves: number[]): { move: number; score: number; pv: number[] } {
    let alpha = -Infinity, best = rootMoves[0], bestPv: number[] = [];
    const scored: [number, number][] = [];
    for (const m of rootMoves) {
      const f = makeMove(b, m, p);
      const v = -this.negamax(b, -p, depth - 1, -Infinity, -alpha, 1, false);
      undoMove(b, m, f, p);
      scored.push([m, v]);
      if (v > alpha) { alpha = v; best = m; bestPv = [m, ...this.pvTab[1]]; }
    }
    // urutan untuk iterasi berikutnya: langkah terbaik dulu
    scored.sort((x, y) => y[1] - x[1]);
    rootMoves.splice(0, rootMoves.length, ...scored.map((x) => x[0]));
    return { move: best, score: alpha, pv: bestPv };
  }

  search(board: Board, p: Color, opts: SearchOptions): SearchResult {
    const t0 = now();
    const b = board.slice() as Board;
    this.nodes = 0;
    const ms = legalMoves(b, p);
    if (ms.length === 0) return { move: -1, score: 0, depth: 0, exact: false, nodes: 0, timeMs: 0, pv: [] };
    const empties = emptiesOf(b);
    const budget = opts.timeMs ?? Infinity;
    this.deadline = t0 + budget;
    this.order(b, ms, p, 1);
    let res: SearchResult = { move: ms[0], score: 0, depth: 0, exact: false, nodes: 0, timeMs: 0, pv: [ms[0]] };
    if (ms.length === 1 && budget !== Infinity) {
      res.depth = 1;
    } else {
      const maxD = Math.min(opts.depth, empties);
      this.exact = false;
      for (let d = 1; d <= maxD; d++) {
        try {
          const r = this.root(b, p, d, ms);
          res = { move: r.move, score: r.score, depth: d, exact: d >= empties, nodes: this.nodes, timeMs: now() - t0, pv: r.pv };
        } catch (e) { if (e === ABORT) break; throw e; }
        if (isWinScore(res.score) && d >= 2) break;
        if (now() - t0 > budget * 0.45) break; // iterasi berikutnya ±3–8× lebih lama
      }
      // endgame eksak
      if (!res.exact && opts.endgameEmpties && empties <= opts.endgameEmpties) {
        this.exact = true;
        // endgame diberi tambahan waktu: hasil eksak lebih berharga daripada heuristik
        this.deadline = t0 + budget * 1.5;
        try {
          const r = this.root(b, p, empties, ms);
          res = { move: r.move, score: r.score, depth: empties, exact: true, nodes: this.nodes, timeMs: now() - t0, pv: r.pv };
        } catch (e) { if (e !== ABORT) throw e; }
        this.exact = false;
      }
    }
    res.nodes = this.nodes;
    res.timeMs = now() - t0;
    return res;
  }

  /** Skor setiap langkah legal (jendela penuh) — untuk heatmap Mode Belajar. */
  analyze(board: Board, p: Color, depth: number, timeMs = 4000): { moves: { sq: number; score: number; pv: number[] }[]; depth: number; nodes: number; timeMs: number } {
    const t0 = now();
    const b = board.slice() as Board;
    this.nodes = 0; this.exact = false;
    this.deadline = t0 + timeMs;
    const ms = legalMoves(b, p);
    const empties = emptiesOf(b);
    let out: { sq: number; score: number; pv: number[] }[] = [];
    let done = 0;
    for (let d = 1; d <= Math.min(depth, empties); d++) {
      try {
        const cur: typeof out = [];
        for (const m of ms) {
          const f = makeMove(b, m, p);
          const v = -this.negamax(b, -p, d - 1, -Infinity, Infinity, 1, false);
          undoMove(b, m, f, p);
          cur.push({ sq: m, score: v, pv: [m, ...this.pvTab[1]] });
        }
        out = cur; done = d;
      } catch (e) { if (e === ABORT) break; throw e; }
    }
    out.sort((x, y) => y.score - x.score);
    return { moves: out, depth: done, nodes: this.nodes, timeMs: now() - t0 };
  }
}
