// Level AI MiniThello. Kedalaman 3/6/9 mengikuti level di skripsi 2013.
import { type Board, type Color, legalMoves } from "./board";
import { type SearchResult, Searcher } from "./search";

export type LevelId = "retro" | "pemula" | "mudah" | "sedang" | "sulit";

export interface Level {
  id: LevelId;
  name: string;
  tag: string;
  desc: string;
  depth: number;
  timeMs?: number;
  endgame?: number;
  noise?: number; // peluang memilih langkah non-terbaik
}

export const LEVELS: Level[] = [
  { id: "retro", name: "Retro 2013", tag: "nostalgia", depth: 0,
    desc: "Replika perilaku AI di MiniThello 2013 yang dirilis: selalu mengambil langkah legal pertama dari kiri-atas." },
  { id: "pemula", name: "Pemula", tag: "d2 + acak", depth: 2, noise: 0.35,
    desc: "Minimax kedalaman 2, sesekali sengaja salah langkah. Cocok untuk belajar aturan." },
  { id: "mudah", name: "Mudah", tag: "d3", depth: 3,
    desc: "Minimax α-β kedalaman 3 — level Mudah di skripsi, kini benar-benar berjalan." },
  { id: "sedang", name: "Sedang", tag: "d6", depth: 6, timeMs: 1800, endgame: 12,
    desc: "Kedalaman 6 + menghitung sempurna 12 petak terakhir." },
  { id: "sulit", name: "Sulit", tag: "d9", depth: 9, timeMs: 2500, endgame: 15,
    desc: "Iterative deepening hingga kedalaman 9 (±2,5 detik) + endgame sempurna. Siap kalah?" },
];

export function levelById(id: string): Level {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[2];
}

const searcher = new Searcher();

export function chooseMove(b: Board, p: Color, level: Level, rng: () => number = Math.random): SearchResult & { level: LevelId } {
  const ms = legalMoves(b, p);
  const base = { move: -1, score: 0, depth: 0, exact: false, nodes: 0, timeMs: 0, pv: [] as number[], level: level.id };
  if (ms.length === 0) return base;
  if (level.id === "retro") return { ...base, move: ms[0], pv: [ms[0]] }; // persis AI final 2013
  if (level.noise) {
    const a = searcher.analyze(b, p, level.depth);
    const list = a.moves;
    let pick = list[0];
    if (list.length > 1 && rng() < level.noise) {
      // salah langkah "manusiawi": pilih acak dari separuh langkah terbaik, bukan yang paling buruk
      const pool = list.slice(1, Math.max(2, Math.ceil(list.length / 2)));
      pick = pool[Math.floor(rng() * pool.length)];
    }
    return { ...base, move: pick.sq, score: pick.score, depth: a.depth, nodes: a.nodes, timeMs: a.timeMs, pv: pick.pv };
  }
  const r = searcher.search(b, p, { depth: level.depth, timeMs: level.timeMs, endgameEmpties: level.endgame });
  return { ...r, level: level.id };
}

export function analyzePosition(b: Board, p: Color, depth: number, timeMs?: number) {
  return searcher.analyze(b, p, depth, timeMs);
}
