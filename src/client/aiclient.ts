// Pembungkus Web Worker AI berbasis Promise, bisa dibatalkan (worker di-restart).
// Dipakai dua instance: satu untuk langkah AI, satu untuk analisis Mode Belajar.
import type { Color } from "../engine/board";
import type { SearchResult } from "../engine/search";
import type { TraceResult } from "../engine/trace";

export type Analysis = { moves: { sq: number; score: number; pv: number[] }[]; depth: number; nodes: number; timeMs: number };

export class AIWorker {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, { resolve: (v: any) => void; reject: (e: any) => void }>();

  private get w(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker("/ai.worker.js", { type: "module" });
    w.onmessage = (ev) => {
      const { id, ok, result, error } = ev.data;
      const p = this.pending.get(id);
      if (!p) return;
      this.pending.delete(id);
      ok ? p.resolve(result) : p.reject(new Error(error));
    };
    w.onerror = (e) => { e.preventDefault?.(); this.cancel(); };
    return (this.worker = w);
  }
  private call<T>(msg: object): Promise<T> {
    const id = ++this.seq;
    return new Promise<T>((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.w.postMessage({ id, ...msg }); });
  }
  get busy() { return this.pending.size > 0; }
  /** Hentikan semua perhitungan yang sedang berjalan. */
  cancel() {
    this.worker?.terminate(); this.worker = null;
    for (const p of this.pending.values()) p.reject(new Error("cancelled"));
    this.pending.clear();
  }
  think(b: Int8Array, turn: Color, level: string) { return this.call<SearchResult>({ type: "think", board: Array.from(b), turn, level }); }
  analyze(b: Int8Array, turn: Color, depth: number) { return this.call<Analysis>({ type: "analyze", board: Array.from(b), turn, depth }); }
  trace(b: Int8Array, turn: Color, depth: number, alphabeta: boolean) { return this.call<TraceResult>({ type: "trace", board: Array.from(b), turn, depth, alphabeta }); }
}
