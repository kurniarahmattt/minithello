// Web Worker: semua pencarian AI berjalan di sini supaya UI tidak pernah macet
// (di versi 2013, AI berjalan di thread UI).
import type { Color } from "../engine/board";
import { analyzePosition, chooseMove, levelById } from "../engine/ai";
import { traceSearch } from "../engine/trace";

export type WorkerRequest =
  | { id: number; type: "think"; board: number[]; turn: Color; level: string }
  | { id: number; type: "analyze"; board: number[]; turn: Color; depth: number }
  | { id: number; type: "trace"; board: number[]; turn: Color; depth: number; alphabeta: boolean };

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  const board = Int8Array.from(req.board);
  try {
    let result: unknown;
    if (req.type === "think") result = chooseMove(board, req.turn, levelById(req.level));
    else if (req.type === "analyze") result = analyzePosition(board, req.turn, req.depth, 3000);
    else result = traceSearch(board, req.turn, req.depth, req.alphabeta);
    (self as unknown as Worker).postMessage({ id: req.id, ok: true, result });
  } catch (e) {
    (self as unknown as Worker).postMessage({ id: req.id, ok: false, error: String(e) });
  }
};
