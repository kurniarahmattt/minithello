// Pohon pencarian untuk "Mode Belajar Minimax".
// Sengaja memakai minimax klasik (simpul MAX & MIN, bukan negamax) dan urutan langkah alami
// (a1→h8, seperti DFS di skripsi) supaya mudah diikuti langkah demi langkah.
import { type Board, type Color, legalMoves, makeMove, undoMove } from "./board";
import { evaluate } from "./evaluate";
import { PASS, WIN } from "./search";

export interface TraceNode {
  id: number;
  order: number;         // urutan kunjungan DFS (1, 2, 3, …)
  move: number;          // petak; -1 = akar; PASS = -2
  mover: Color | 0;      // pemain yang melakukan `move`
  kind: "max" | "min";   // siapa yang memilih di simpul ini (MAX = pemain akar)
  depth: number;         // jarak dari akar
  alpha: number;         // jendela saat simpul dimasuki
  beta: number;
  value: number;         // nilai minimax (sudut pandang pemain akar)
  leaf: boolean;         // dinilai dengan fungsi evaluasi
  terminal: boolean;     // permainan selesai
  children: TraceNode[];
  pruned: number[];      // langkah yang tidak diperiksa karena cutoff
  cutoff: "" | "alpha" | "beta";
  best: boolean;         // bagian dari jalur terbaik (variasi utama)
  path: number[];        // urutan langkah dari akar
}

export interface TraceResult {
  root: TraceNode;
  stats: { nodes: number; leaves: number; cutoffs: number; pruned: number; timeMs: number };
  plainNodes: number;    // jumlah simpul minimax TANPA alpha-beta (pembanding)
  truncated: boolean;
}

const MAX_NODES = 25000;

function finalValue(b: Board, rootP: number): number {
  let d = 0;
  for (let s = 0; s < 64; s++) d += b[s] === rootP ? 1 : b[s] === -rootP ? -1 : 0;
  return d > 0 ? WIN + d : d < 0 ? -WIN + d : 0;
}

export function traceSearch(board: Board, rootP: Color, depth: number, alphabeta: boolean): TraceResult {
  const t0 = performance.now();
  const b = board.slice() as Board;
  let id = 0, order = 0, leaves = 0, cutoffs = 0, prunedCount = 0, truncated = false;

  function visit(p: number, move: number, mover: Color | 0, d: number, alpha: number, beta: number, passed: boolean, path: number[]): TraceNode {
    const node: TraceNode = {
      id: id++, order: ++order, move, mover, kind: p === rootP ? "max" : "min", depth: d,
      alpha, beta, value: 0, leaf: false, terminal: false, children: [], pruned: [], cutoff: "", best: false, path,
    };
    const ms = legalMoves(b, p);
    if (ms.length === 0 && (passed || legalMoves(b, -p).length === 0)) {
      node.terminal = true; node.leaf = true; node.value = finalValue(b, rootP); leaves++;
      return node;
    }
    if (d >= depth || order >= MAX_NODES) {
      if (order >= MAX_NODES) truncated = true;
      node.leaf = true; node.value = evaluate(b, rootP); leaves++;
      return node;
    }
    if (ms.length === 0) {
      const c = visit(-p, PASS, p as Color, d + 1, alpha, beta, true, [...path, PASS]);
      node.children.push(c);
      node.value = c.value;
      return node;
    }
    const isMax = p === rootP;
    let best = isMax ? -Infinity : Infinity;
    for (let i = 0; i < ms.length; i++) {
      const m = ms[i];
      const f = makeMove(b, m, p);
      const c = visit(-p, m, p as Color, d + 1, alpha, beta, false, [...path, m]);
      undoMove(b, m, f, p);
      node.children.push(c);
      if (isMax) { if (c.value > best) best = c.value; if (best > alpha) alpha = best; }
      else { if (c.value < best) best = c.value; if (best < beta) beta = best; }
      if (alphabeta && alpha >= beta && i < ms.length - 1) {
        node.pruned = ms.slice(i + 1);
        node.cutoff = isMax ? "beta" : "alpha";
        cutoffs++; prunedCount += node.pruned.length;
        break;
      }
    }
    node.value = best;
    return node;
  }

  const root = visit(rootP, -1, 0, 0, -Infinity, Infinity, false, []);
  // tandai jalur terbaik
  let cur: TraceNode | undefined = root;
  while (cur) {
    cur.best = true;
    const v: number = cur.value;
    cur = cur.children.find((c) => c.value === v);
  }
  const res: TraceResult = {
    root,
    stats: { nodes: order, leaves, cutoffs, pruned: prunedCount, timeMs: performance.now() - t0 },
    plainNodes: alphabeta ? countPlain(board, rootP, depth) : order,
    truncated,
  };
  return res;
}

/** Hitung simpul minimax biasa tanpa menyimpan pohon. */
export function countPlain(board: Board, rootP: number, depth: number): number {
  const b = board.slice() as Board;
  let n = 0;
  (function rec(p: number, d: number, passed: boolean) {
    n++;
    if (n > 5_000_000) return;
    const ms = legalMoves(b, p);
    if (ms.length === 0 && (passed || legalMoves(b, -p).length === 0)) return;
    if (d >= depth) return;
    if (ms.length === 0) { rec(-p, d + 1, true); return; }
    for (const m of ms) { const f = makeMove(b, m, p); rec(-p, d + 1, false); undoMove(b, m, f, p); }
  })(rootP, 0, false);
  return n;
}
