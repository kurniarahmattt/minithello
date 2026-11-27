// Permainan lokal: lawan AI, 2 pemain di satu perangkat, dan Mode Belajar Minimax.
import { type Color, legalMoves, sqName } from "../engine/board";
import { Game } from "../engine/game";
import { levelById } from "../engine/ai";
import { AIWorker } from "./aiclient";
import { h, toast } from "./dom";
import { burst } from "./fx";
import { GameLayout, resultText, showResult } from "./layout";
import { Lab } from "./learn";
import { loadSettings, recordResult, saveGame } from "./storage";
import { sfx } from "./sound";

export type LocalMode = "ai" | "local" | "learn";
export interface LocalConfig { mode: LocalMode; level: string; human: Color; moves?: number[] }

const TITLES: Record<LocalMode, string> = { ai: "Lawan AI", local: "2 Pemain", learn: "Mode Belajar Minimax" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function localGame(cfg: LocalConfig, nav: (hash: string) => void): { el: HTMLElement; destroy: () => void } {
  let game = new Game();
  const level = levelById(cfg.level);
  const vsAI = cfg.mode !== "local";
  const aiColor = -cfg.human as Color;
  const worker = new AIWorker();
  let busy = false;      // animasi / AI sedang berjalan
  let alive = true;
  let gen = 0;           // naik setiap undo/permainan baru → membatalkan alur async yang lama
  let lastAI: { move: number; score: number; depth: number; nodes: number; timeMs: number; pv: number[]; exact: boolean } | null = null;

  const layout = new GameLayout(TITLES[cfg.mode], () => nav("#/"), (sq) => void humanMove(sq));
  const lab = cfg.mode === "learn" ? new Lab(layout.board) : null;
  layout.onSettingsChange = () => refresh();

  const names: Record<"1" | "-1", string> = vsAI
    ? { [String(cfg.human)]: "Kamu", [String(aiColor)]: `AI ${level.name}` } as Record<"1" | "-1", string>
    : { "1": "Hitam", "-1": "Putih" };
  layout.cards["1"].set({ name: names["1"], sub: vsAI ? (cfg.human === 1 ? "Jalan duluan" : `${level.tag} · ${level.name === "Retro 2013" ? "AI asli 2013" : "minimax α-β"}`) : "Jalan duluan", you: vsAI && cfg.human === 1 });
  layout.cards["-1"].set({ name: names["-1"], sub: vsAI ? (cfg.human === -1 ? "Pemain kedua" : `${level.tag} · ${level.name === "Retro 2013" ? "AI asli 2013" : "minimax α-β"}`) : "Pemain kedua", you: vsAI && cfg.human === -1 });

  const undoBtn = layout.button("Undo", () => undo(), { icon: "↶", title: "Batalkan langkah" });
  const hintBtn = layout.button("Petunjuk", () => void hint(), { icon: "💡", title: "Tunjukkan langkah terbaik" });
  const newBtn = layout.button("Baru", () => confirmNew(), { icon: "↻", title: "Permainan baru" });
  layout.controls.append(undoBtn, ...(cfg.mode === "learn" ? [] : [hintBtn]), newBtn);
  if (lab) layout.side.append(lab.el);
  layout.side.append(layout.historyPanel());
  if (cfg.mode === "ai" || cfg.mode === "learn") {
    layout.side.prepend(h("div", { class: "panel level-panel" },
      h("h3", null, `Lawan: ${level.name} `, h("span", { class: "chip" }, level.tag)),
      h("p", null, level.desc)));
  }

  function isHumanTurn() { return !game.over && (!vsAI || game.turn === cfg.human); }

  function save() {
    if (cfg.mode === "local" || cfg.mode === "ai" || cfg.mode === "learn")
      saveGame(game.over ? null : { mode: cfg.mode, level: cfg.level, human: cfg.human, moves: game.moveList(), at: Date.now() });
  }

  function statusText(): string {
    if (game.over) return "Permainan selesai";
    const who = game.turn === 1 ? "Hitam" : "Putih";
    const n = legalMoves(game.board, game.turn).length;
    if (vsAI && game.turn === aiColor) return `AI (${who}) sedang berpikir…`;
    return vsAI ? `Giliranmu (${who}) · ${n} langkah legal` : `Giliran ${who} · ${n} langkah legal`;
  }

  function refresh(thinking: Color | 0 = 0) {
    const s = loadSettings();
    layout.update(game, thinking);
    layout.status.textContent = statusText();
    const canClick = !busy && isHumanTurn();
    layout.board.setLegal(canClick ? legalMoves(game.board, game.turn) : [], canClick ? game.turn : 0, s.hints);
    undoBtn.disabled = game.history.length === 0;
    hintBtn.disabled = !canClick;
  }

  async function apply(sq: number, myGen: number) {
    const rec = game.play(sq);
    if (!rec) return false;
    busy = true;
    layout.board.setHeat(null);
    layout.board.setPV(null, 1);
    refresh();
    await layout.board.animate(rec);
    if (!alive || myGen !== gen) return true;
    busy = false;
    const lastH = game.history[game.history.length - 1];
    if (lastH.sq < 0 && !game.over) {
      sfx.pass();
      toast(`${lastH.color === 1 ? "Hitam" : "Putih"} tidak punya langkah legal — giliran dilewati.`);
    }
    save();
    refresh();
    if (game.over) end();
    else if (vsAI && game.turn === aiColor) void aiTurn(myGen);
    else lab?.position(game, lastAI);
    return true;
  }

  async function humanMove(sq: number) {
    if (busy || !isHumanTurn()) return;
    lab?.cancel();
    await apply(sq, gen);
  }

  async function aiTurn(myGen: number) {
    busy = true;
    refresh(aiColor);
    lab?.thinking(game);
    const t0 = performance.now();
    try {
      const r = await worker.think(game.board, game.turn, level.id);
      const wait = Math.max(0, (level.id === "retro" ? 500 : 380) - (performance.now() - t0));
      await sleep(wait);
      if (!alive || myGen !== gen) return;
      lastAI = r;
      layout.cards[String(aiColor) as "1" | "-1"].thinking(false);
      lab?.aiMoved(game, r, level);
      busy = false;
      await apply(r.move, myGen);
    } catch (e) {
      if (String(e).includes("cancelled")) return;
      console.error(e);
      busy = false;
      toast("AI mengalami kesalahan: " + String(e));
      refresh();
    }
  }

  function end() {
    saveGame(null);
    const r = game.result!;
    const me: Color | 0 = vsAI ? cfg.human : 0;
    const info = resultText(r, me, names);
    if (vsAI) {
      const outcome = r.winner === 0 ? 0 : r.winner === cfg.human ? 1 : -1;
      recordResult(level.id, outcome as 1 | 0 | -1, Math.abs(r.black - r.white));
      if (outcome > 0) { sfx.win(); burst(); } else if (outcome < 0) sfx.lose();
    } else { sfx.win(); burst(); }
    lab?.position(game, lastAI);
    setTimeout(() => {
      if (!alive) return;
      showResult(info, [
        { label: "Lihat papan", onClick: () => {} },
        { label: "Main lagi", primary: true, onClick: () => restart() },
      ], vsAI ? h("p", { class: "muted" }, `Lawan: AI ${level.name} (${level.tag})`) : undefined);
    }, 700);
  }

  function undo() {
    if (!game.history.length) return;
    worker.cancel(); lab?.cancel();
    gen++; busy = false;
    game.undo();
    if (vsAI) while (game.history.length && game.turn !== cfg.human) game.undo();
    layout.board.set(game.board);
    lastAI = null;
    save();
    refresh();
    if (vsAI && !game.over && game.turn === aiColor) void aiTurn(gen);
    else lab?.position(game, null);
  }

  async function hint() {
    if (!isHumanTurn()) return;
    hintBtn.disabled = true;
    const hw = new AIWorker();
    try {
      const a = await hw.analyze(game.board, game.turn, 5);
      const best = a.moves[0];
      if (best && isHumanTurn()) {
        layout.board.setHeat([{ sq: best.sq, score: best.score }]);
        toast(`Saran: ${sqName(best.sq)} (nilai ${best.score > 0 ? "+" : ""}${Math.round(best.score)})`);
        setTimeout(() => layout.board.setHeat(null), 2500);
      }
    } finally { hw.cancel(); refresh(); }
  }

  function confirmNew() {
    if (game.history.length < 4 || game.over) return restart();
    showResult({ title: "Mulai permainan baru?", detail: "Permainan saat ini akan dihapus.", mood: "neutral" }, [
      { label: "Batal", onClick: () => {} },
      { label: "Mulai baru", primary: true, onClick: () => restart() },
    ]);
  }

  function restart() {
    worker.cancel(); lab?.cancel();
    gen++; busy = false; lastAI = null;
    game = new Game();
    layout.board.set(game.board);
    save();
    refresh();
    if (vsAI && game.turn === aiColor) void aiTurn(gen);
    else lab?.position(game, null);
  }

  // mulai / lanjutkan
  if (cfg.moves?.length) {
    try { game = Game.fromMoves(cfg.moves); } catch { game = new Game(); }
  }
  layout.board.set(game.board);
  save();
  refresh();
  if (vsAI && !game.over && game.turn === aiColor) void aiTurn(gen);
  else lab?.position(game, null);
  if (game.over) end();

  return {
    el: layout.el,
    destroy() { alive = false; gen++; worker.cancel(); lab?.cancel(); },
  };
}

