// MiniThello — aturan Reversi/Othello.
// Papan: Int8Array(64), indeks = baris*8 + kolom. 1 = hitam, -1 = putih, 0 = kosong.
// Hitam selalu jalan duluan. Notasi kolom a–h (kiri→kanan), baris 1–8 (atas→bawah).

export type Color = 1 | -1;
export const BLACK: Color = 1;
export const WHITE: Color = -1;
export const EMPTY = 0;

export type Board = Int8Array;

// RAYS[sq] = daftar sinar (8 arah), tiap sinar berisi petak berurutan menjauh dari sq.
export const RAYS: Int8Array[][] = [];
const DR = [-1, -1, -1, 0, 0, 1, 1, 1];
const DC = [-1, 0, 1, -1, 1, -1, 0, 1];
for (let s = 0; s < 64; s++) {
  const rays: Int8Array[] = [];
  for (let d = 0; d < 8; d++) {
    const ray: number[] = [];
    let r = (s >> 3) + DR[d], c = (s & 7) + DC[d];
    while (r >= 0 && r < 8 && c >= 0 && c < 8) { ray.push(r * 8 + c); r += DR[d]; c += DC[d]; }
    if (ray.length >= 2) rays.push(Int8Array.from(ray)); // sinar < 2 petak tidak bisa menjepit
  }
  RAYS[s] = rays;
}
// Tetangga langsung (untuk menghitung frontier).
export const NEIGH: Int8Array[] = [];
for (let s = 0; s < 64; s++) {
  const n: number[] = [];
  for (let d = 0; d < 8; d++) {
    const r = (s >> 3) + DR[d], c = (s & 7) + DC[d];
    if (r >= 0 && r < 8 && c >= 0 && c < 8) n.push(r * 8 + c);
  }
  NEIGH[s] = Int8Array.from(n);
}

export function initialBoard(): Board {
  const b = new Int8Array(64);
  b[27] = WHITE; b[36] = WHITE; // d4, e5
  b[28] = BLACK; b[35] = BLACK; // e4, d5
  return b;
}

/** Apakah `p` boleh meletakkan bidak di `sq`? */
export function isLegal(b: Board, sq: number, p: number): boolean {
  if (b[sq] !== EMPTY) return false;
  const rays = RAYS[sq];
  for (let i = 0; i < rays.length; i++) {
    const ray = rays[i];
    if (b[ray[0]] !== -p) continue;
    for (let k = 1; k < ray.length; k++) {
      const v = b[ray[k]];
      if (v === p) return true;
      if (v !== -p) break;
    }
  }
  return false;
}

/** Daftar petak yang akan dibalik bila `p` bermain di `sq` (kosong = langkah ilegal). */
export function flipsFor(b: Board, sq: number, p: number): number[] {
  const out: number[] = [];
  if (b[sq] !== EMPTY) return out;
  const rays = RAYS[sq];
  for (let i = 0; i < rays.length; i++) {
    const ray = rays[i];
    if (b[ray[0]] !== -p) continue;
    for (let k = 1; k < ray.length; k++) {
      const v = b[ray[k]];
      if (v === p) { for (let m = 0; m < k; m++) out.push(ray[m]); break; }
      if (v !== -p) break;
    }
  }
  return out;
}

export function legalMoves(b: Board, p: number): number[] {
  const out: number[] = [];
  for (let s = 0; s < 64; s++) if (b[s] === EMPTY && isLegal(b, s, p)) out.push(s);
  return out;
}
export function mobility(b: Board, p: number): number {
  let n = 0;
  for (let s = 0; s < 64; s++) if (b[s] === EMPTY && isLegal(b, s, p)) n++;
  return n;
}
export function hasMove(b: Board, p: number): boolean {
  for (let s = 0; s < 64; s++) if (b[s] === EMPTY && isLegal(b, s, p)) return true;
  return false;
}

/** Mainkan langkah langsung di papan (mutasi). Mengembalikan petak yang dibalik (untuk undo). */
export function makeMove(b: Board, sq: number, p: number): number[] {
  const f = flipsFor(b, sq, p);
  if (f.length === 0) return f;
  b[sq] = p;
  for (let i = 0; i < f.length; i++) b[f[i]] = p;
  return f;
}
export function undoMove(b: Board, sq: number, flips: number[], p: number): void {
  b[sq] = EMPTY;
  for (let i = 0; i < flips.length; i++) b[flips[i]] = -p;
}

export function countDiscs(b: Board): { black: number; white: number; empty: number } {
  let black = 0, white = 0;
  for (let s = 0; s < 64; s++) { if (b[s] === BLACK) black++; else if (b[s] === WHITE) white++; }
  return { black, white, empty: 64 - black - white };
}

export function sqName(sq: number): string {
  return "abcdefgh"[sq & 7] + String((sq >> 3) + 1);
}
export function parseSq(name: string): number {
  const m = /^([a-h])([1-8])$/i.exec(name.trim());
  if (!m) return -1;
  return (Number(m[2]) - 1) * 8 + "abcdefgh".indexOf(m[1].toLowerCase());
}

/** Perft: jumlah simpul daun pada kedalaman tertentu (pass dihitung sebagai langkah). */
export function perft(b: Board, p: number, depth: number, passed = false): number {
  if (depth === 0) return 1;
  const ms = legalMoves(b, p);
  if (ms.length === 0) {
    if (passed) return 1;
    return perft(b, -p, depth - 1, true);
  }
  let n = 0;
  for (const m of ms) {
    const f = makeMove(b, m, p);
    n += perft(b, -p, depth - 1, false);
    undoMove(b, m, f, p);
  }
  return n;
}
