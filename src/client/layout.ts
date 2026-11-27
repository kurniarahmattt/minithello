// Kerangka layar permainan yang dipakai semua mode (AI, 2 pemain, belajar, online).
import { type Color, countDiscs } from "../engine/board";
import type { Game, GameResult } from "../engine/game";
import { BoardView } from "./boardview";
import { clear, h, modal } from "./dom";
import { type Settings, loadSettings, saveSettings } from "./storage";
import { setSound } from "./sound";

export interface CardInfo { name: string; sub: string; you?: boolean; online?: boolean | null }

class PlayerCard {
  el: HTMLElement;
  private nameEl = h("div", { class: "pname" });
  private subEl = h("div", { class: "psub" });
  private countEl = h("div", { class: "pcount" }, "2");
  private think = h("div", { class: "thinking", "aria-hidden": "true" }, h("i"), h("i"), h("i"));
  private emoteEl = h("div", { class: "emote-pop", "aria-live": "polite" });
  constructor(readonly color: Color) {
    this.el = h("div", { class: "pcard " + (color === 1 ? "pb" : "pw") },
      h("div", { class: "pdisc" }, h("span", { class: "disc " + (color === 1 ? "b" : "w") }, h("span", { class: "face fb" }), h("span", { class: "face fw" }))),
      h("div", { class: "pinfo" }, this.nameEl, this.subEl),
      this.think, this.countEl, this.emoteEl);
  }
  set(info: CardInfo) {
    this.nameEl.textContent = info.name;
    this.subEl.textContent = info.sub;
    this.el.classList.toggle("you", !!info.you);
    this.el.classList.toggle("offline", info.online === false);
  }
  count(n: number) {
    if (this.countEl.textContent !== String(n)) {
      this.countEl.textContent = String(n);
      this.countEl.classList.remove("bump"); void this.countEl.offsetWidth; this.countEl.classList.add("bump");
    }
  }
  active(on: boolean) { this.el.classList.toggle("active", on); }
  thinking(on: boolean) { this.el.classList.toggle("is-thinking", on); }
  emote(e: string) {
    this.emoteEl.textContent = e;
    this.emoteEl.classList.remove("show"); void this.emoteEl.offsetWidth; this.emoteEl.classList.add("show");
  }
}

export class GameLayout {
  readonly el: HTMLElement;
  readonly board: BoardView;
  readonly cards: Record<"1" | "-1", PlayerCard>;
  readonly status = h("div", { class: "status", role: "status", "aria-live": "polite" });
  readonly controls = h("div", { class: "controls" });
  readonly side = h("aside", { class: "side" });
  readonly topActions = h("div", { class: "top-actions" });
  private bar = h("div", { class: "scorebar", "aria-hidden": "true" }, h("i", { class: "sb" }), h("i", { class: "sw" }));
  private history = h("ol", { class: "history" });
  onSettingsChange?: () => void;

  constructor(title: string, onBack: () => void, onPlay: (sq: number) => void) {
    this.board = new BoardView({ onPlay });
    this.board.fast = loadSettings().fast;
    this.cards = { "1": new PlayerCard(1), "-1": new PlayerCard(-1) };
    const top = h("header", { class: "topbar" },
      h("button", { class: "icon-btn", type: "button", "aria-label": "Kembali ke menu", on: { click: onBack } }, "←"),
      h("h1", { class: "top-title" }, title),
      this.topActions,
      h("button", { class: "icon-btn", type: "button", "aria-label": "Pengaturan", title: "Pengaturan", on: { click: () => openSettings(() => { this.board.fast = loadSettings().fast; this.onSettingsChange?.(); }) } }, "⚙"));
    const stage = h("section", { class: "stage" },
      h("div", { class: "players" }, this.cards["1"].el, h("div", { class: "vs" }, "vs"), this.cards["-1"].el),
      this.bar,
      h("div", { class: "board-wrap" }, this.board.el),
      this.status,
      this.controls);
    this.el = h("div", { class: "screen play-screen" }, top, h("main", { class: "play" }, stage, this.side));
  }

  update(game: Game, thinking: Color | 0 = 0) {
    const c = countDiscs(game.board);
    this.cards["1"].count(c.black);
    this.cards["-1"].count(c.white);
    this.cards["1"].active(!game.over && game.turn === 1);
    this.cards["-1"].active(!game.over && game.turn === -1);
    this.cards["1"].thinking(thinking === 1);
    this.cards["-1"].thinking(thinking === -1);
    const tot = Math.max(1, c.black + c.white);
    this.bar.style.setProperty("--b", (c.black / tot * 100).toFixed(2) + "%");
    this.board.setLast(game.lastMove()?.sq ?? -1);
    this.renderHistory(game);
  }

  historyPanel(): HTMLElement {
    return h("div", { class: "panel" }, h("h3", null, "Riwayat langkah"), this.history);
  }
  private renderHistory(game: Game) {
    clear(this.history);
    game.history.forEach((m) => {
      this.history.append(h("li", { class: m.color === 1 ? "hb" : "hw" }, m.sq < 0 ? "pass" : "abcdefgh"[m.sq & 7] + ((m.sq >> 3) + 1)));
    });
    this.history.scrollTop = this.history.scrollHeight;
  }

  button(label: string, onClick: () => void, opts: { cls?: string; title?: string; icon?: string } = {}): HTMLButtonElement {
    const b = h("button", { class: "btn " + (opts.cls ?? ""), type: "button", title: opts.title, on: { click: onClick } }, opts.icon ? h("span", { class: "ico", "aria-hidden": "true" }, opts.icon) : null, h("span", null, label));
    return b;
  }
}

export function resultText(r: GameResult, me: Color | 0, names: Record<"1" | "-1", string>): { title: string; detail: string; mood: "win" | "lose" | "draw" | "neutral" } {
  const score = `${r.black} – ${r.white}`;
  const why = r.reason === "resign" ? " (menyerah)" : r.reason === "abandon" ? " (lawan meninggalkan permainan)" : "";
  if (r.winner === 0) return { title: "Seri!", detail: `Skor akhir ${score}`, mood: "draw" };
  const winnerName = names[String(r.winner) as "1" | "-1"];
  if (me === 0) return { title: `${winnerName} menang!`, detail: `Skor akhir ${score}${why}`, mood: "neutral" };
  return r.winner === me
    ? { title: "Kamu menang! 🎉", detail: `Skor akhir ${score}${why}`, mood: "win" }
    : { title: "Kamu kalah", detail: `Skor akhir ${score}${why}`, mood: "lose" };
}

export function showResult(info: ReturnType<typeof resultText>, actions: { label: string; primary?: boolean; onClick: () => void }[], extra?: Node) {
  let close = () => {};
  const content = h("div", { class: "result " + info.mood },
    h("div", { class: "result-discs", "aria-hidden": "true" }, h("span", { class: "disc b" }, h("span", { class: "face fb" })), h("span", { class: "disc w" }, h("span", { class: "face fb" }))),
    h("h2", null, info.title),
    h("p", { class: "result-score" }, info.detail),
    extra ?? null,
    h("div", { class: "modal-actions" }, ...actions.map((a) => h("button", { class: "btn " + (a.primary ? "primary" : ""), type: "button", on: { click: () => { close(); a.onClick(); } } }, a.label))));
  close = modal(content, { cls: "result-card" });
  return close;
}

export function openSettings(onChange?: () => void) {
  const s = loadSettings();
  const row = (label: string, key: keyof Settings, desc: string) => {
    const input = h("input", { type: "checkbox", checked: Boolean(s[key]), on: { change: () => { (s as any)[key] = input.checked; saveSettings(s); setSound(s.sound); onChange?.(); } } });
    return h("label", { class: "switch-row" }, h("span", null, h("b", null, label), h("small", null, desc)), input, h("i", { class: "switch", "aria-hidden": "true" }));
  };
  let close = () => {};
  close = modal(h("div", { class: "settings" },
    h("h2", null, "Pengaturan"),
    row("Suara", "sound", "Efek suara saat meletakkan & membalik bidak"),
    row("Tampilkan langkah legal", "hints", "Titik petunjuk di petak yang boleh diisi"),
    row("Animasi cepat", "fast", "Percepat animasi balik bidak"),
    h("div", { class: "modal-actions" }, h("button", { class: "btn primary", type: "button", on: { click: () => close() } }, "Selesai"))));
}
