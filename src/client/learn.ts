// Panel "Lab Minimax" untuk Mode Belajar: nilai tiap langkah, rumus evaluasi skripsi,
// pohon pencarian (minimax vs alpha-beta) dan penjelasan langkah AI.
import { type Color, legalMoves, makeMove, sqName } from "../engine/board";
import { evalBreakdown } from "../engine/evaluate";
import type { Game } from "../engine/game";
import type { Level } from "../engine/ai";
import type { SearchResult } from "../engine/search";
import { AIWorker, type Analysis } from "./aiclient";
import type { BoardView } from "./boardview";
import { miniBoard } from "./boardview";
import { clear, fmtScore, h } from "./dom";
import { loadSettings, saveSettings } from "./storage";
import { TreeView } from "./tree";

type Tab = "moves" | "eval" | "tree" | "ai";
/** Kontrol segmen "kedalaman 1 2 3 …" (pengganti <select>). */
function segmented(label: string, values: number[], current: number, onPick: (v: number) => void): HTMLElement {
  const wrap = h("div", { class: "seg", role: "radiogroup", "aria-label": label }, h("span", { class: "seg-lbl" }, "kedalaman"));
  for (const v of values) {
    const b = h("button", { class: "seg-btn" + (v === current ? " on" : ""), type: "button", role: "radio", "aria-checked": String(v === current),
      on: { click: () => { wrap.querySelectorAll(".seg-btn").forEach((x) => { x.classList.remove("on"); x.setAttribute("aria-checked", "false"); }); b.classList.add("on"); b.setAttribute("aria-checked", "true"); onPick(v); } } }, String(v));
    wrap.append(b);
  }
  return wrap;
}
const pvText = (pv: number[]) => pv.map((m) => (m < 0 ? "pass" : sqName(m))).join(" → ");

export class Lab {
  readonly el: HTMLElement;
  private worker = new AIWorker();
  private tab: Tab = "moves";
  private bodies: Record<Tab, HTMLElement>;
  private tabBtns: Record<Tab, HTMLButtonElement>;
  private game: Game | null = null;
  private analysis: Analysis | null = null;
  private heatOn = true;
  private depth = Math.min(6, Math.max(1, loadSettings().learnDepth));
  private treeDepth = 2;
  private alphabeta = true;
  private tree = new TreeView();
  private treeStats = h("div", { class: "tree-stats" });
  private lastAI: { r: SearchResult; level: Level; before: Int8Array; color: Color } | null = null;
  private aiThinking = false;
  private reqMoves = 0;
  private reqTree = 0;

  constructor(private board: BoardView) {
    const mk = (t: Tab, label: string) => h("button", { class: "tab", type: "button", role: "tab", on: { click: () => this.setTab(t) } }, label);
    this.tabBtns = { moves: mk("moves", "Nilai langkah"), eval: mk("eval", "Rumus"), tree: mk("tree", "Pohon"), ai: mk("ai", "Pikiran AI") };
    this.bodies = { moves: h("div"), eval: h("div"), tree: h("div"), ai: h("div") };
    this.el = h("div", { class: "panel lab" },
      h("h3", null, "Lab Minimax ", h("span", { class: "chip" }, "skripsi 2013 × 2026")),
      h("div", { class: "tabs", role: "tablist" }, ...Object.values(this.tabBtns)),
      ...Object.values(this.bodies));
    this.setTab("moves");
  }

  private setTab(t: Tab) {
    this.tab = t;
    for (const k of Object.keys(this.bodies) as Tab[]) {
      this.bodies[k].hidden = k !== t;
      this.tabBtns[k].classList.toggle("on", k === t);
      this.tabBtns[k].setAttribute("aria-selected", String(k === t));
    }
    this.board.setHeat(t === "moves" && this.heatOn && this.analysis ? this.analysis.moves : null);
    if (t !== "moves") this.board.setPV(null, 1);
    if (t === "tree" && this.game && !this.aiThinking) void this.buildTree();
  }

  cancel() { this.worker.cancel(); this.tree.destroy(); this.reqMoves++; this.reqTree++; }

  /** Dipanggil setiap kali giliran manusia (atau permainan selesai). */
  position(game: Game, _last: unknown) {
    this.cancel();
    this.game = game;
    this.aiThinking = false;
    this.analysis = null;
    this.renderEval();
    this.renderAI();
    if (game.over) {
      clear(this.bodies.moves); this.bodies.moves.append(h("p", { class: "muted" }, "Permainan selesai. Buka tab Pikiran AI untuk melihat langkah terakhir AI."));
      clear(this.bodies.tree); this.board.setHeat(null);
      return;
    }
    void this.analyze();
    if (this.tab === "tree") void this.buildTree();
  }

  thinking(game: Game) {
    this.cancel();
    this.game = game;
    this.aiThinking = true;
    this.board.setHeat(null);
    this.board.setPV(null, 1);
    for (const t of ["moves", "tree"] as Tab[]) { clear(this.bodies[t]); this.bodies[t].append(h("p", { class: "muted pulse" }, "AI sedang berpikir… analisis akan muncul saat giliranmu.")); }
    this.renderEval();
    clear(this.bodies.ai); this.bodies.ai.append(h("p", { class: "muted pulse" }, "AI sedang menjalankan minimax α-β di Web Worker (UI tetap lancar)…"));
  }

  aiMoved(game: Game, r: SearchResult, level: Level) {
    this.lastAI = { r, level, before: Int8Array.from(game.board), color: game.turn };
    this.renderAI();
  }

  // ---------- tab: nilai langkah ----------
  private async analyze() {
    const g = this.game!;
    const id = ++this.reqMoves;
    const body = this.bodies.moves;
    clear(body);
    body.append(this.movesControls(), h("p", { class: "muted pulse" }, `Menghitung minimax kedalaman ${this.depth}…`));
    try {
      const a = await this.worker.analyze(g.board, g.turn, this.depth);
      if (id !== this.reqMoves) return;
      this.analysis = a;
      this.renderMoves();
    } catch { /* dibatalkan */ }
  }

  private movesControls(): HTMLElement {
    const sel = segmented("Kedalaman analisis", [1, 2, 3, 4, 5, 6], this.depth, (d) => { this.depth = d; const st = loadSettings(); st.learnDepth = d; saveSettings(st); void this.analyze(); });
    const heat = h("input", { type: "checkbox", checked: this.heatOn, on: { change: () => { this.heatOn = heat.checked; this.board.setHeat(this.heatOn && this.analysis ? this.analysis.moves : null); } } });
    return h("div", { class: "lab-controls" }, sel, h("label", { class: "check" }, heat, " Nilai di papan"));
  }

  private renderMoves() {
    const a = this.analysis!, g = this.game!;
    const body = this.bodies.moves;
    clear(body);
    const who = g.turn === 1 ? "Hitam" : "Putih";
    const list = h("ol", { class: "move-rank" });
    a.moves.forEach((m, i) => {
      const li = h("li", { class: i === 0 ? "top" : "", tabindex: "0",
        on: { mouseenter: () => this.board.setPV(m.pv, g.turn), mouseleave: () => this.board.setPV(null, 1), focus: () => this.board.setPV(m.pv, g.turn), blur: () => this.board.setPV(null, 1) } },
        h("b", null, sqName(m.sq)), h("span", { class: "score" }, fmtScore(m.score)), h("small", null, pvText(m.pv.slice(0, 6))));
      list.append(li);
    });
    body.append(this.movesControls(),
      h("p", { class: "explain" }, `Nilai tiap langkah ${who} menurut minimax kedalaman ${a.depth} (${a.nodes.toLocaleString("id-ID")} simpul, ${Math.round(a.timeMs)} ms). Positif = menguntungkan ${who}. Arahkan kursor ke langkah untuk melihat variasi utama (urutan langkah terbaik kedua pemain) di papan.`),
      list);
    this.board.setHeat(this.tab === "moves" && this.heatOn ? a.moves : null);
  }

  // ---------- tab: rumus ----------
  private renderEval() {
    const g = this.game!;
    const body = this.bodies.eval;
    clear(body);
    const p = g.turn;
    const bd = evalBreakdown(g.board, p);
    const maxAbs = Math.max(1, ...bd.terms.map((t) => Math.abs(t.contrib)));
    body.append(
      h("div", { class: "formula" }, "nilai = ", h("b", null, "−3"), "·disc + ", h("b", null, "5"), "·sudut + ", h("b", null, "9"), "·stabil + ", h("b", null, "7"), "·mobilitas − ", h("b", null, "5"), "·frontier"),
      h("p", { class: "explain" }, `Fungsi evaluasi dari skripsi 2013, dihitung untuk posisi sekarang dari sudut pandang ${p === 1 ? "Hitam" : "Putih"} (yang sedang jalan). Setiap faktor = milik sendiri − milik lawan.`),
      h("table", { class: "eval-table" },
        h("thead", null, h("tr", null, h("th", null, "Faktor"), h("th", null, "Sendiri"), h("th", null, "Lawan"), h("th", null, "Bobot"), h("th", null, "Kontribusi"))),
        h("tbody", null, ...bd.terms.map((t) => h("tr", { title: t.hint },
          h("td", null, t.label), h("td", null, String(t.mine)), h("td", null, String(t.theirs)), h("td", null, (t.weight > 0 ? "+" : "−") + Math.abs(t.weight)),
          h("td", { class: "contrib" }, h("span", { class: "cbar " + (t.contrib >= 0 ? "pos" : "neg"), style: { "--w": (Math.abs(t.contrib) / maxAbs * 100).toFixed(1) + "%" } }), h("span", null, fmtScore(t.contrib)))))),
        h("tfoot", null, h("tr", null, h("td", { colspan: "4" }, "Total nilai posisi"), h("td", null, h("b", null, fmtScore(bd.total)))))),
      h("details", { class: "note" }, h("summary", null, "Apa bedanya dengan versi 2013?"),
        h("p", null, "Di kode 2013, tiap faktor hanya dihitung untuk satu pemain dan bidang ‘depth’ tidak pernah dipakai, sehingga minimax tidak bisa berjalan. Di sini rumus yang sama dihitung relatif (kita − lawan), dipadukan dengan alpha-beta pruning, dan dijalankan di Web Worker. Hasilnya: AI kedalaman 3 menang 97% melawan AI 2013.")),
    );
  }

  // ---------- tab: pohon ----------
  private async buildTree() {
    const g = this.game;
    if (!g || g.over) return;
    const id = ++this.reqTree;
    const body = this.bodies.tree;
    clear(body);
    const depthSel = segmented("Kedalaman pohon", [1, 2, 3, 4], this.treeDepth, (d) => { this.treeDepth = d; void this.buildTree(); });
    const ab = h("input", { type: "checkbox", checked: this.alphabeta, on: { change: () => { this.alphabeta = ab.checked; void this.buildTree(); } } });
    body.append(h("div", { class: "lab-controls" }, depthSel, h("label", { class: "check" }, ab, " Alpha-beta pruning")),
      h("p", { class: "explain" }, "Pohon ini dibangun dengan DFS (depth-first search) seperti di judul skripsi: telusuri satu cabang sampai daun, nilai dengan fungsi evaluasi, lalu naikkan nilainya — MAX memilih terbesar, MIN memilih terkecil. Tekan ▶ untuk melihat urutan kunjungannya."),
      this.treeStats, h("p", { class: "muted pulse" }, "Membangun pohon…"));
    clear(this.treeStats);
    try {
      const res = await this.worker.trace(g.board, g.turn, this.treeDepth, this.alphabeta);
      if (id !== this.reqTree) return;
      body.lastElementChild?.remove();
      const s = res.stats;
      const saved = res.plainNodes ? Math.round((1 - s.nodes / res.plainNodes) * 100) : 0;
      clear(this.treeStats);
      this.treeStats.append(
        h("div", { class: "stat" }, h("b", null, res.plainNodes.toLocaleString("id-ID")), h("small", null, "simpul minimax biasa")),
        h("div", { class: "stat " + (this.alphabeta ? "good" : "") }, h("b", null, s.nodes.toLocaleString("id-ID")), h("small", null, this.alphabeta ? `dengan α-β (hemat ${saved}%)` : "simpul diperiksa")),
        h("div", { class: "stat" }, h("b", null, String(s.cutoffs)), h("small", null, `cutoff · ${s.pruned} cabang dipangkas`)),
        h("div", { class: "stat" }, h("b", null, fmtScore(res.root.value)), h("small", null, "nilai akar")));
      if (res.truncated) body.append(h("p", { class: "warn" }, "Pohon terlalu besar dan dipotong pada 25.000 simpul. Coba kedalaman lebih kecil atau aktifkan alpha-beta."));
      body.append(this.tree.el);
      this.tree.show(res, Int8Array.from(g.board), g.turn);
    } catch { /* dibatalkan */ }
  }

  // ---------- tab: pikiran AI ----------
  private renderAI() {
    const body = this.bodies.ai;
    clear(body);
    if (!this.lastAI) { body.append(h("p", { class: "muted" }, "Belum ada langkah AI. Setelah AI jalan, penjelasannya muncul di sini.")); return; }
    const { r, level, before, color } = this.lastAI;
    if (level.id === "retro") {
      body.append(h("p", { class: "explain" }, `AI Retro 2013 memilih ${sqName(r.move)} — langkah legal PERTAMA bila papan dipindai dari kiri-atas (a1, b1, … h8). Inilah perilaku asli MiniThello 2013: minimax-nya crash, jadi tidak ada yang dihitung.`),
        miniBoard(before, legalMoves(before, color), r.move));
      return;
    }
    const after = Int8Array.from(before);
    const flipped = makeMove(after, r.move, color);
    body.append(
      h("div", { class: "ai-summary" },
        h("div", { class: "big" }, h("span", { class: "dot " + (color === 1 ? "b" : "w") }), sqName(r.move)),
        h("div", null, h("b", null, fmtScore(r.score)), h("small", null, `nilai bagi AI`)),
        h("div", null, h("b", null, String(r.depth)), h("small", null, r.exact ? "sampai akhir (eksak)" : "kedalaman")),
        h("div", null, h("b", null, r.nodes.toLocaleString("id-ID")), h("small", null, "simpul")),
        h("div", null, h("b", null, Math.round(r.timeMs) + " ms"), h("small", null, "waktu"))),
      h("p", { class: "explain" }, r.exact
        ? `Sisa petak sudah sedikit, jadi AI menghitung SEMUA kemungkinan sampai permainan selesai. Nilai ${fmtScore(r.score)} adalah hasil pasti bila kedua pemain bermain sempurna.`
        : `AI ${level.name} menelusuri ${r.depth} langkah ke depan dengan alpha-beta, menilai posisi di ujung setiap cabang dengan rumus skripsi, lalu memilih langkah yang nilai minimax-nya terbaik.`),
      h("p", null, h("b", null, "Variasi utama yang diperkirakan AI: "), pvText(r.pv.slice(0, 8)) || "—"),
      miniBoard(after, flipped, r.move));
  }
}
