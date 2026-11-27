// Fungsi evaluasi dari skripsi MiniThello (2013):
//   nilai = -3·disc + 5·corner + 9·stable + 7·mobility − 5·frontier
// Di skripsi, tiap faktor hanya dihitung untuk satu pemain. Di sini setiap faktor dihitung
// RELATIF (milik pemain − milik lawan) supaya nilainya simetris dan bisa dipakai negamax.
import { type Board, EMPTY, NEIGH, mobility } from "./board";

export const WEIGHTS = { discs: -3, corners: 5, stables: 9, mobility: 7, frontier: -5 } as const;
export type TermKey = keyof typeof WEIGHTS;

export const TERM_INFO: Record<TermKey, { label: string; hint: string }> = {
  discs: { label: "Jumlah bidak", hint: "Bobot negatif: di awal–tengah permainan, punya sedikit bidak justru lebih fleksibel." },
  corners: { label: "Sudut", hint: "Bidak di sudut tidak akan pernah bisa dibalik." },
  stables: { label: "Bidak stabil", hint: "Sudut + hingga 3 bidak berderet dari sudut (tepi & diagonal) — sulit dibalik." },
  mobility: { label: "Mobilitas", hint: "Banyaknya langkah legal. Makin banyak pilihan, makin baik." },
  frontier: { label: "Frontier", hint: "Bidak yang bersebelahan dengan petak kosong — mudah diserang lawan." },
};

const CORNERS = [0, 7, 56, 63];
const STABLE_LINES: [number, number[]][] = [
  [0, [1, 8, 9]], [7, [-1, 8, 7]], [56, [1, -8, -7]], [63, [-1, -8, -9]],
];

export function stableCount(b: Board, p: number): number {
  let n = 0;
  for (const [c, ds] of STABLE_LINES) {
    if (b[c] !== p) continue;
    n++;
    for (const d of ds) {
      let s = c;
      for (let k = 1; k <= 3; k++) { s += d; if (b[s] === p) n++; else break; }
    }
  }
  return n;
}
export function frontierCount(b: Board, p: number): number {
  let n = 0;
  for (let s = 0; s < 64; s++) {
    if (b[s] !== p) continue;
    const ns = NEIGH[s];
    for (let i = 0; i < ns.length; i++) if (b[ns[i]] === EMPTY) { n++; break; }
  }
  return n;
}
function cornerCount(b: Board, p: number): number {
  let n = 0;
  for (const c of CORNERS) if (b[c] === p) n++;
  return n;
}
function discCount(b: Board, p: number): number {
  let n = 0;
  for (let s = 0; s < 64; s++) if (b[s] === p) n++;
  return n;
}

/** Nilai posisi dari sudut pandang pemain `p` (positif = baik untuk p). */
export function evaluate(b: Board, p: number): number {
  let discs = 0, front = 0;
  for (let s = 0; s < 64; s++) {
    const v = b[s];
    if (v === EMPTY) continue;
    discs += v === p ? 1 : -1;
    const ns = NEIGH[s];
    for (let i = 0; i < ns.length; i++) if (b[ns[i]] === EMPTY) { front += v === p ? 1 : -1; break; }
  }
  let corners = 0;
  for (const c of CORNERS) corners += b[c] === p ? 1 : b[c] === -p ? -1 : 0;
  const stables = stableCount(b, p) - stableCount(b, -p);
  const mob = mobility(b, p) - mobility(b, -p);
  return WEIGHTS.discs * discs + WEIGHTS.corners * corners + WEIGHTS.stables * stables + WEIGHTS.mobility * mob + WEIGHTS.frontier * front;
}

export interface EvalTerm { key: TermKey; label: string; hint: string; mine: number; theirs: number; diff: number; weight: number; contrib: number }

/** Rincian rumus evaluasi untuk Mode Belajar. */
export function evalBreakdown(b: Board, p: number): { terms: EvalTerm[]; total: number } {
  const raw: Record<TermKey, [number, number]> = {
    discs: [discCount(b, p), discCount(b, -p)],
    corners: [cornerCount(b, p), cornerCount(b, -p)],
    stables: [stableCount(b, p), stableCount(b, -p)],
    mobility: [mobility(b, p), mobility(b, -p)],
    frontier: [frontierCount(b, p), frontierCount(b, -p)],
  };
  const terms: EvalTerm[] = (Object.keys(WEIGHTS) as TermKey[]).map((key) => {
    const [mine, theirs] = raw[key];
    const diff = mine - theirs;
    return { key, ...TERM_INFO[key], mine, theirs, diff, weight: WEIGHTS[key], contrib: WEIGHTS[key] * diff };
  });
  return { terms, total: terms.reduce((a, t) => a + t.contrib, 0) };
}
