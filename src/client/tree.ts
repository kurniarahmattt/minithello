// Penampil pohon minimax/alpha-beta dengan "putar ulang DFS" langkah demi langkah.
import { type Color, makeMove, sqName } from "../engine/board";
import { evalBreakdown } from "../engine/evaluate";
import { PASS } from "../engine/search";
import type { TraceNode, TraceResult } from "../engine/trace";
import { miniBoard } from "./boardview";
import { clear, fmtScore, h } from "./dom";

const inf = (v: number) => (v === Infinity ? "+∞" : v === -Infinity ? "−∞" : fmtScore(v));

export class TreeView {
  readonly el = h("div", { class: "tree-wrap" });
  private list = h("div", { class: "tree", role: "tree" });
  private detail = h("div", { class: "tree-detail" });
  private slider = h("input", { type: "range", min: "1", max: "1", value: "1", "aria-label": "Langkah DFS" });
  private stepLbl = h("span", { class: "step-lbl" });
  private playBtn = h("button", { class: "btn small", type: "button" }, "▶ Putar DFS");
  private rows = new Map<TraceNode, HTMLElement>();
  private kids = new Map<TraceNode, HTMLElement>();
  private parent = new Map<TraceNode, TraceNode>();
  private endOrder = new Map<TraceNode, number>();
  private byOrder: TraceNode[] = [];
  private k = Infinity;
  private timer = 0;
  private res: TraceResult | null = null;
  private board: Int8Array = new Int8Array(64);
  private rootP: Color = 1;
  private selected: TraceNode | null = null;

  constructor() {
    this.slider.addEventListener("input", () => { this.stop(); this.setK(Number(this.slider.value)); });
    this.playBtn.addEventListener("click", () => (this.timer ? this.stop() : this.play()));
    this.el.append(
      h("div", { class: "replay" }, this.playBtn, this.slider, this.stepLbl),
      this.list, this.detail);
  }

  show(res: TraceResult, board: Int8Array, rootP: Color) {
    this.stop();
    this.res = res; this.board = board; this.rootP = rootP;
    this.rows.clear(); this.kids.clear(); this.parent.clear(); this.endOrder.clear(); this.byOrder = [];
    const walk = (n: TraceNode): number => {
      this.byOrder[n.order] = n;
      let e = n.order;
      for (const c of n.children) { this.parent.set(c, n); e = Math.max(e, walk(c)); }
      this.endOrder.set(n, e);
      return e;
    };
    walk(res.root);
    clear(this.list);
    this.list.append(this.row(res.root));
    this.expand(res.root);
    this.slider.max = String(res.stats.nodes);
    this.k = Infinity;
    this.slider.value = String(res.stats.nodes);
    this.stepLbl.textContent = `${res.stats.nodes} / ${res.stats.nodes}`;
    this.select(res.root);
  }

  destroy() { this.stop(); }

  private play() {
    if (!this.res) return;
    if (this.k === Infinity || this.k >= this.res.stats.nodes) this.setK(1);
    const total = this.res.stats.nodes;
    const per = Math.max(1, Math.round(total / 160)); // ± 20 detik untuk seluruh pohon
    this.playBtn.textContent = "❚❚ Jeda";
    this.timer = window.setInterval(() => {
      const next = Math.min(total, (this.k === Infinity ? total : this.k) + per);
      this.setK(next);
      if (next >= total) this.stop();
    }, 125);
  }
  private stop() { clearInterval(this.timer); this.timer = 0; this.playBtn.textContent = "▶ Putar DFS"; }

  private setK(k: number) {
    if (!this.res) return;
    this.k = k >= this.res.stats.nodes ? Infinity : k;
    this.slider.value = String(Math.min(k, this.res.stats.nodes));
    this.stepLbl.textContent = `${Math.min(k, this.res.stats.nodes)} / ${this.res.stats.nodes}`;
    const cur = this.byOrder[Math.min(k, this.res.stats.nodes)];
    if (cur && this.k !== Infinity) {
      // pastikan jalur ke simpul aktif terbuka
      const chain: TraceNode[] = [];
      for (let p = this.parent.get(cur); p; p = this.parent.get(p)) chain.unshift(p);
      for (const p of chain) this.expand(p);
    }
    for (const [n, el] of this.rows) this.paint(n, el);
    if (cur && this.k !== Infinity) { this.rows.get(cur)?.scrollIntoView({ block: "nearest" }); this.select(cur); }
  }

  private label(n: TraceNode): Node {
    if (n.move === -1) return h("span", { class: "mv" }, "Posisi sekarang");
    if (n.move === PASS) return h("span", { class: "mv" }, h("i", { class: "dot " + (n.mover === 1 ? "b" : "w") }), "pass");
    return h("span", { class: "mv" }, h("i", { class: "dot " + (n.mover === 1 ? "b" : "w") }), sqName(n.move));
  }

  private row(n: TraceNode): HTMLElement {
    const hasKids = n.children.length > 0;
    const tog = h("button", { class: "tog", type: "button", "aria-label": "Buka/tutup", disabled: !hasKids, on: { click: (e: Event) => { e.stopPropagation(); this.kids.has(n) && !this.kids.get(n)!.hidden ? this.collapse(n) : this.expand(n); } } }, hasKids ? "▸" : "·");
    const line = h("div", { class: `tn ${n.kind}${n.best ? " best" : ""}${n.leaf ? " leaf" : ""}`, role: "treeitem", tabindex: "0",
      on: { click: () => this.select(n), keydown: (e: KeyboardEvent) => { if (e.key === "Enter") this.select(n); } } },
      tog,
      h("span", { class: "ord" }, "#" + n.order),
      h("span", { class: "kind" }, n.move === -1 ? "MAX" : n.leaf ? "daun" : n.kind.toUpperCase()),
      this.label(n),
      h("span", { class: "val" }),
      n.pruned.length ? h("span", { class: "cut", title: `${n.cutoff}-cutoff` }, `✂ ${n.pruned.length}`) : null);
    const wrap = h("div", { class: "tnode" }, line);
    this.rows.set(n, line);
    this.paint(n, line);
    return wrap;
  }

  private paint(n: TraceNode, el: HTMLElement) {
    const k = this.k;
    const visited = n.order <= k, done = this.endOrder.get(n)! <= k;
    el.classList.toggle("unvisited", !visited);
    el.classList.toggle("current", k !== Infinity && n.order === k);
    el.classList.toggle("sel", n === this.selected);
    const val = el.querySelector(".val")!;
    val.textContent = done ? fmtScore(n.value) : visited ? "…" : "";
    el.querySelector(".cut")?.classList.toggle("hide", !done);
  }

  private expand(n: TraceNode) {
    if (!n.children.length) return;
    let box = this.kids.get(n);
    if (!box) {
      box = h("div", { class: "tchildren", role: "group" });
      for (const c of n.children) box.append(this.row(c));
      if (n.pruned.length) box.append(h("div", { class: "pruned-row" }, `✂ dipangkas: ${n.pruned.map(sqName).join(", ")}`));
      this.kids.set(n, box);
      this.rows.get(n)!.parentElement!.append(box);
    }
    box.hidden = false;
    const t = this.rows.get(n)!.querySelector(".tog");
    if (t) t.textContent = "▾";
  }
  private collapse(n: TraceNode) {
    const box = this.kids.get(n);
    if (box) box.hidden = true;
    const t = this.rows.get(n)!.querySelector(".tog");
    if (t) t.textContent = "▸";
  }

  private select(n: TraceNode) {
    const prev = this.selected;
    this.selected = n;
    if (prev) { const r = this.rows.get(prev); if (r) this.paint(prev, r); }
    const r = this.rows.get(n); if (r) this.paint(n, r);
    // rekonstruksi posisi simpul
    const b = Int8Array.from(this.board);
    let p: number = this.rootP;
    const flipped: number[] = [];
    for (const m of n.path) {
      if (m >= 0) { flipped.length = 0; flipped.push(...makeMove(b, m, p)); }
      p = -p;
    }
    clear(this.detail);
    const done = this.endOrder.get(n)! <= this.k;
    const youName = this.rootP === 1 ? "Hitam" : "Putih";
    const line = n.path.length ? n.path.map((m) => (m < 0 ? "pass" : sqName(m))).join(" → ") : "posisi sekarang";
    const info: Node[] = [
      h("div", { class: "td-head" }, h("b", null, line)),
      h("p", null, n.move === -1 ? `Akar pohon. Giliran ${youName} (MAX) memilih langkah bernilai terbesar.`
        : n.leaf ? (n.terminal ? "Permainan berakhir di sini: nilai = hasil akhir." : `Daun (batas kedalaman): dinilai dengan fungsi evaluasi dari sudut pandang ${youName}.`)
        : n.kind === "max" ? `Giliran ${youName} (MAX): memilih nilai TERBESAR dari anak-anaknya.` : `Giliran lawan (MIN): memilih nilai TERKECIL — lawan dianggap selalu bermain terbaik.`),
      h("p", { class: "ab" }, `Jendela saat masuk: α = ${inf(n.alpha)}, β = ${inf(n.beta)}`, done ? h("b", null, ` · nilai = ${fmtScore(n.value)}`) : null),
    ];
    if (n.pruned.length && done) {
      info.push(h("p", { class: "cut-explain" }, n.cutoff === "beta"
        ? `✂ β-cutoff: nilai di sini sudah ≥ β, jadi lawan (MIN) di atasnya tidak akan pernah memilih jalur ini. ${n.pruned.length} langkah (${n.pruned.map(sqName).join(", ")}) tidak perlu diperiksa.`
        : `✂ α-cutoff: nilai di sini sudah ≤ α, jadi kamu (MAX) di atasnya sudah punya pilihan yang lebih baik. ${n.pruned.length} langkah (${n.pruned.map(sqName).join(", ")}) tidak perlu diperiksa.`));
    }
    if (n.leaf && !n.terminal) {
      const bd = evalBreakdown(b, this.rootP);
      info.push(h("table", { class: "mini-eval" }, h("tbody", null, ...bd.terms.map((t) => h("tr", null, h("td", null, t.label), h("td", null, `${t.weight > 0 ? "+" : "−"}${Math.abs(t.weight)} × ${t.diff}`), h("td", null, fmtScore(t.contrib)))),
        h("tr", { class: "tot" }, h("td", null, "Total"), h("td"), h("td", null, fmtScore(bd.total))))));
    }
    this.detail.append(h("div", { class: "td-grid" }, miniBoard(b, flipped, n.path.length ? n.path[n.path.length - 1] : -1), h("div", null, ...info)));
  }
}
