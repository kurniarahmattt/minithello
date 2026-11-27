// Tampilan papan: bidak 3D dengan animasi balik bergelombang, petunjuk langkah legal,
// pratinjau bidak yang akan terbalik, heatmap nilai (Mode Belajar) dan variasi utama.
import { type Color, flipsFor, sqName } from "../engine/board";
import type { MoveRecord } from "../engine/game";
import { fmtScore, h } from "./dom";
import { sfx } from "./sound";

export interface BoardViewOptions { onPlay?: (sq: number) => void; label?: string }

const dist = (a: number, b: number) => Math.max(Math.abs((a >> 3) - (b >> 3)), Math.abs((a & 7) - (b & 7)));

export class BoardView {
  readonly el: HTMLElement;
  private grid: HTMLElement;
  private cells: HTMLButtonElement[] = [];
  private discs: (HTMLElement | null)[] = new Array(64).fill(null);
  private shown = new Int8Array(64);
  private legal = new Set<number>();
  private legalColor: Color | 0 = 0;
  private focusSq = 19;
  private onPlay?: (sq: number) => void;
  private previewed: number[] = [];
  fast = false;

  constructor(opts: BoardViewOptions = {}) {
    this.onPlay = opts.onPlay;
    this.grid = h("div", { class: "grid", role: "grid", "aria-label": opts.label ?? "Papan permainan" });
    for (let r = 0; r < 8; r++) {
      const row = h("div", { class: "row", role: "row" });
      for (let c = 0; c < 8; c++) {
        const sq = r * 8 + c;
        const cell = h("button", {
          class: "cell", type: "button", role: "gridcell", tabindex: sq === this.focusSq ? 0 : -1,
          dataset: { sq: String(sq) }, "aria-label": sqName(sq),
          on: {
            click: () => this.tryPlay(sq),
            pointerenter: (e: PointerEvent) => { if (e.pointerType === "mouse") this.preview(sq); },
            pointerleave: () => this.preview(-1),
            focus: () => { this.focusSq = sq; this.preview(sq); },
            blur: () => this.preview(-1),
            keydown: (e: KeyboardEvent) => this.onKey(e, sq),
          },
        });
        if ((r === 1 || r === 5) && (c === 1 || c === 5)) cell.classList.add("star"); // titik bintang c3,f3,c6,f6
        this.cells.push(cell);
        row.append(cell);
      }
      this.grid.append(row);
    }
    const files = h("div", { class: "coords files", "aria-hidden": "true" }, ..."abcdefgh".split("").map((x) => h("span", null, x)));
    const ranks = h("div", { class: "coords ranks", "aria-hidden": "true" }, ..."12345678".split("").map((x) => h("span", null, x)));
    this.el = h("div", { class: "board" }, files, ranks, h("div", { class: "felt" }, this.grid));
  }

  private onKey(e: KeyboardEvent, sq: number) {
    const d: Record<string, number> = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };
    if (!(e.key in d)) return;
    e.preventDefault();
    let n = sq + d[e.key];
    if ((e.key === "ArrowLeft" && (sq & 7) === 0) || (e.key === "ArrowRight" && (sq & 7) === 7) || n < 0 || n > 63) n = sq;
    this.cells[sq].tabIndex = -1;
    this.cells[n].tabIndex = 0;
    this.cells[n].focus();
  }

  private tryPlay(sq: number) {
    if (!this.legal.has(sq)) {
      if (this.legal.size && this.shown[sq] === 0) { sfx.invalid(); this.cells[sq].classList.remove("nope"); void this.cells[sq].offsetWidth; this.cells[sq].classList.add("nope"); }
      return;
    }
    this.preview(-1);
    this.onPlay?.(sq);
  }

  private preview(sq: number) {
    for (const s of this.previewed) this.discs[s]?.classList.remove("would-flip");
    this.previewed = [];
    for (const c of this.cells) c.classList.remove("ghost");
    if (sq < 0 || !this.legal.has(sq) || !this.legalColor) return;
    this.cells[sq].classList.add("ghost");
    this.previewed = flipsFor(this.shown, sq, this.legalColor);
    for (const s of this.previewed) this.discs[s]?.classList.add("would-flip");
  }

  private makeDisc(color: number): HTMLElement {
    return h("span", { class: "disc " + (color === 1 ? "b" : "w") }, h("span", { class: "face fb" }), h("span", { class: "face fw" }));
  }

  private label(sq: number) {
    const v = this.shown[sq];
    this.cells[sq].setAttribute("aria-label", sqName(sq) + (v === 1 ? ", hitam" : v === -1 ? ", putih" : this.legal.has(sq) ? ", langkah legal" : ""));
  }

  /** Samakan tampilan dengan papan (tanpa animasi). */
  set(board: Int8Array) {
    for (let s = 0; s < 64; s++) {
      const v = board[s];
      if (v === this.shown[s]) continue;
      this.discs[s]?.remove();
      this.discs[s] = null;
      if (v !== 0) { const d = this.makeDisc(v); this.discs[s] = d; this.cells[s].prepend(d); }
      this.shown[s] = v;
      this.label(s);
    }
  }

  /** Animasi satu langkah: bidak diletakkan, lalu bidak lawan berbalik bergelombang. */
  async animate(rec: MoveRecord): Promise<void> {
    if (rec.sq < 0) return;
    this.preview(-1);
    const step = this.fast ? 35 : 75, flipMs = this.fast ? 220 : 430;
    this.el.style.setProperty("--flip-ms", flipMs + "ms");
    const d = this.makeDisc(rec.color);
    d.classList.add("drop");
    this.discs[rec.sq]?.remove();
    this.discs[rec.sq] = d;
    this.cells[rec.sq].prepend(d);
    this.shown[rec.sq] = rec.color;
    this.label(rec.sq);
    sfx.place();
    const flips = [...rec.flips].sort((a, b) => dist(rec.sq, a) - dist(rec.sq, b));
    let maxDelay = 0;
    flips.forEach((s, i) => {
      const disc = this.discs[s];
      this.shown[s] = rec.color;
      this.label(s);
      if (!disc) return;
      const delay = 90 + (dist(rec.sq, s) - 1) * step;
      maxDelay = Math.max(maxDelay, delay);
      disc.style.setProperty("--delay", delay + "ms");
      disc.classList.remove("flip");
      void disc.offsetWidth;
      disc.classList.add("flip");
      disc.classList.toggle("b", rec.color === 1);
      disc.classList.toggle("w", rec.color === -1);
      if (i < 8) sfx.flip(i);
    });
    await new Promise((r) => setTimeout(r, maxDelay + flipMs));
    for (const s of flips) this.discs[s]?.classList.remove("flip");
    d.classList.remove("drop");
  }

  /** Langkah legal untuk pemain yang boleh mengklik papan (kosongkan untuk mengunci papan). */
  setLegal(moves: number[], color: Color | 0, showHints: boolean) {
    for (const s of this.legal) { this.cells[s].classList.remove("legal", "hint-b", "hint-w"); this.label(s); }
    this.legal = new Set(color ? moves : []);
    this.legalColor = color;
    this.el.classList.toggle("locked", this.legal.size === 0);
    for (const s of this.legal) {
      this.cells[s].classList.add("legal");
      if (showHints) this.cells[s].classList.add(color === 1 ? "hint-b" : "hint-w");
      this.label(s);
    }
    this.el.classList.toggle("turn-b", color === 1);
    this.el.classList.toggle("turn-w", color === -1);
  }

  setLast(sq: number) {
    for (const c of this.cells) c.classList.remove("last");
    if (sq >= 0) this.cells[sq].classList.add("last");
  }

  /** Heatmap nilai langkah (Mode Belajar). */
  setHeat(list: { sq: number; score: number }[] | null) {
    for (const c of this.cells) { c.querySelector(".heat")?.remove(); c.classList.remove("heat-best"); }
    if (!list || !list.length) return;
    const best = list[0].score, worst = list[list.length - 1].score;
    list.forEach((m, i) => {
      const t = best === worst ? 1 : (m.score - worst) / (best - worst);
      const tag = h("span", { class: "heat" + (i === 0 ? " best" : ""), style: { "--t": t.toFixed(3) } }, fmtScore(m.score).replace("Menang ", "W").replace("Kalah ", "L"));
      this.cells[m.sq].append(tag);
      if (i === 0) this.cells[m.sq].classList.add("heat-best");
    });
  }

  /** Variasi utama: bidak transparan bernomor. */
  setPV(pv: number[] | null, firstColor: Color) {
    for (const c of this.cells) c.querySelector(".pv")?.remove();
    if (!pv) return;
    let col: number = firstColor, n = 0;
    for (const m of pv.slice(0, 6)) {
      n++;
      if (m >= 0 && !this.cells[m].querySelector(".pv")) this.cells[m].append(h("span", { class: "pv " + (col === 1 ? "b" : "w") }, String(n)));
      col = -col;
    }
  }

  focus() { this.cells[this.focusSq]?.focus(); }
}

/** Papan mini statis (untuk pratinjau simpul pohon pencarian). */
export function miniBoard(board: ArrayLike<number>, mark: number[] = [], last = -1): HTMLElement {
  const g = h("div", { class: "mini" });
  for (let s = 0; s < 64; s++) {
    const v = board[s];
    g.append(h("i", { class: (v === 1 ? "b" : v === -1 ? "w" : "") + (mark.includes(s) ? " mk" : "") + (s === last ? " last" : "") }));
  }
  return g;
}
