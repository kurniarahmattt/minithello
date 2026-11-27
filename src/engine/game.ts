// State permainan lengkap (dipakai di klien dan server online).
import { BLACK, type Board, type Color, countDiscs, flipsFor, hasMove, initialBoard, makeMove, undoMove } from "./board";

export interface MoveRecord {
  sq: number;          // -1 = pass
  color: Color;
  flips: number[];
}

export type GameResult = { winner: Color | 0; black: number; white: number; reason: "end" | "resign" | "timeout" | "abandon" };

export class Game {
  board: Board = initialBoard();
  turn: Color = BLACK;
  history: MoveRecord[] = [];
  result: GameResult | null = null;

  static fromMoves(moves: number[]): Game {
    const g = new Game();
    for (const m of moves) if (m >= 0 && !g.play(m)) throw new Error("langkah ilegal dalam riwayat: " + m);
    return g;
  }

  get over(): boolean { return this.result !== null; }

  /** Hanya langkah sungguhan (tanpa pass) — format ringkas untuk dikirim/disimpan. */
  moveList(): number[] { return this.history.filter((h) => h.sq >= 0).map((h) => h.sq); }

  /**
   * Mainkan langkah untuk pemain yang sedang giliran.
   * Pass otomatis dicatat bila lawan tidak punya langkah. Mengembalikan catatan langkah, atau null bila ilegal.
   */
  play(sq: number): MoveRecord | null {
    if (this.result || sq < 0 || sq > 63) return null;
    const p = this.turn;
    if (flipsFor(this.board, sq, p).length === 0) return null;
    const flips = makeMove(this.board, sq, p);
    const rec: MoveRecord = { sq, color: p, flips };
    this.history.push(rec);
    const opp = -p as Color;
    if (hasMove(this.board, opp)) this.turn = opp;
    else if (hasMove(this.board, p)) { this.history.push({ sq: -1, color: opp, flips: [] }); this.turn = p; }
    else this.finish("end");
    return rec;
  }

  /** Batalkan langkah terakhir (termasuk pass otomatis yang menyertainya). */
  undo(): MoveRecord | null {
    this.result = null;
    while (this.history.length && this.history[this.history.length - 1].sq < 0) this.history.pop();
    const rec = this.history.pop();
    if (!rec) return null;
    undoMove(this.board, rec.sq, rec.flips, rec.color);
    this.turn = rec.color;
    return rec;
  }

  finish(reason: GameResult["reason"], loser?: Color): GameResult {
    const c = countDiscs(this.board);
    let winner: Color | 0 = c.black > c.white ? 1 : c.white > c.black ? -1 : 0;
    if (loser) winner = -loser as Color;
    this.result = { winner, black: c.black, white: c.white, reason };
    return this.result;
  }

  /** Langkah terakhir yang benar-benar meletakkan bidak. */
  lastMove(): MoveRecord | null {
    for (let i = this.history.length - 1; i >= 0; i--) if (this.history[i].sq >= 0) return this.history[i];
    return null;
  }
}
