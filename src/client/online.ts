// PvP online lewat WebSocket. Server otoritatif; klien menganimasikan langkah yang dikonfirmasi.
import { type Color, legalMoves } from "../engine/board";
import { Game } from "../engine/game";
import { $, clear, h, modal, toast } from "./dom";
import { burst } from "./fx";
import { GameLayout, resultText, showResult } from "./layout";
import { loadSettings, saveSettings } from "./storage";
import { sfx } from "./sound";

const EMOTES = ["👍", "👏", "😮", "😂", "🔥", "😅", "🤔", "😎"];

interface SeatInfo { name: string; pid: string; online: boolean; offlineMs: number; rematch: boolean }
interface RoomState {
  t: "room"; code: string; you: Color | 0; seats: { b: SeatInfo | null; w: SeatInfo | null }; moves: number[]; turn: Color;
  status: "waiting" | "playing" | "over"; result: Game["result"]; round: number; spectators: number; quick: boolean; claimAfterMs: number;
}

class Socket {
  ws: WebSocket | null = null;
  private retry = 0;
  private dead = false;
  private pingTimer = 0;
  private queue: object[] = [];
  ready = false;
  onMessage: (m: any) => void = () => {};
  onStatus: (s: "connecting" | "online" | "offline") => void = () => {};

  connect() {
    if (this.dead) return;
    this.onStatus("connecting");
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      ws.send(JSON.stringify({ t: "hello", token: sessionStorage.getItem("mt.token") ?? undefined, name: loadSettings().name || undefined }));
      clearInterval(this.pingTimer);
      this.pingTimer = window.setInterval(() => this.send({ t: "ping", at: Date.now() }), 25_000);
    };
    ws.onmessage = (ev) => {
      if (this.dead) return;
      let m: any; try { m = JSON.parse(ev.data); } catch { return; }
      if (m.t === "welcome") {
        sessionStorage.setItem("mt.token", m.token);
        this.ready = true;
        this.onStatus("online");
        const q = this.queue; this.queue = [];
        for (const x of q) ws.send(JSON.stringify(x));
      }
      if (m.t === "replaced") { this.dead = true; toast("Sesi ini dibuka di tab lain."); }
      this.onMessage(m);
    };
    ws.onclose = () => {
      this.ready = false;
      clearInterval(this.pingTimer);
      if (this.dead) return;
      this.onStatus("offline");
      const wait = Math.min(8000, 500 * 2 ** this.retry++);
      setTimeout(() => this.connect(), wait);
    };
  }
  send(msg: object) {
    if (this.ready && this.ws?.readyState === 1) this.ws.send(JSON.stringify(msg));
    else if ((msg as any).t !== "ping") this.queue.push(msg);
  }
  close() { this.dead = true; clearInterval(this.pingTimer); this.ws?.close(); }
}

export function onlineScreen(code: string | null, nav: (hash: string) => void): { el: HTMLElement; destroy: () => void } {
  const sock = new Socket();
  const root = h("div", { class: "screen online-screen" });
  let layout: GameLayout | null = null;
  let game = new Game();
  let state: RoomState | null = null;
  let animating = Promise.resolve();
  let shownOverFor = "";
  let claimTimer = 0;
  let statusDot = h("span", { class: "net connecting" }, "menghubungkan…");
  let waitingFor = code;

  sock.onStatus = (s) => {
    statusDot.className = "net " + s;
    statusDot.textContent = s === "online" ? "terhubung" : s === "connecting" ? "menghubungkan…" : "terputus — mencoba lagi…";
  };
  sock.onMessage = (m) => {
    if (m.t === "room") onRoom(m as RoomState);
    else if (m.t === "error") { toast(m.msg); if (m.code === "no-room") { waitingFor = null; history.replaceState(null, "", "#/online"); lobby(); } }
    else if (m.t === "queued") showQueue();
    else if (m.t === "emote") { layout?.cards[String(m.color) as "1" | "-1"].emote(m.e); sfx.emote(); }
    else if (m.t === "closed") { toast("Room ditutup."); state = null; layout = null; history.replaceState(null, "", "#/online"); lobby(); }
    else if (m.t === "left") { /* sudah keluar */ }
  };

  // ---------- lobi ----------
  function lobby() {
    layout = null;
    clear(root);
    const s = loadSettings();
    const name = h("input", { class: "input", maxlength: "16", placeholder: "Nama kamu", value: s.name, "aria-label": "Nama panggilan",
      on: { change: () => { const st = loadSettings(); st.name = name.value.trim().slice(0, 16); saveSettings(st); sock.send({ t: "name", name: st.name }); } } });
    const codeIn = h("input", { class: "input code-input", maxlength: "5", placeholder: "KODE", "aria-label": "Kode room", autocapitalize: "characters",
      on: { input: () => { codeIn.value = codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); } } });
    const saveName = () => { const st = loadSettings(); st.name = name.value.trim().slice(0, 16); saveSettings(st); sock.send({ t: "name", name: st.name }); };
    root.append(
      h("header", { class: "topbar" },
        h("button", { class: "icon-btn", type: "button", "aria-label": "Kembali", on: { click: () => nav("#/") } }, "←"),
        h("h1", { class: "top-title" }, "Main Online"), h("div", { class: "top-actions" }, statusDot)),
      h("main", { class: "lobby" },
        h("section", { class: "card glass" },
          h("h2", null, "Siapa namamu?"),
          name,
          h("div", { class: "lobby-actions" },
            h("button", { class: "btn primary big", type: "button", on: { click: () => { saveName(); sock.send({ t: "create" }); } } }, h("span", { class: "ico" }, "＋"), h("span", null, "Buat room & undang teman")),
            h("button", { class: "btn big", type: "button", on: { click: () => { saveName(); sock.send({ t: "quick" }); } } }, h("span", { class: "ico" }, "⚡"), h("span", null, "Cari lawan acak"))),
          h("form", { class: "join-form", on: { submit: (e: Event) => { e.preventDefault(); if (codeIn.value.length < 4) return toast("Masukkan kode room."); saveName(); nav("#/online/" + codeIn.value); } } },
            codeIn, h("button", { class: "btn", type: "submit" }, "Gabung"))),
        h("p", { class: "muted center" }, "Tanpa akun dan tanpa iklan. Langkah divalidasi server, jadi tidak bisa curang. Room otomatis dihapus bila tidak dipakai.")));
  }

  function showQueue() {
    let close = () => {};
    close = modal(h("div", { class: "queue" },
      h("div", { class: "spinner-discs", "aria-hidden": "true" }, h("i"), h("i")),
      h("h2", null, "Mencari lawan…"),
      h("p", { class: "muted" }, "Begitu ada pemain lain yang mencari, permainan langsung dimulai."),
      h("div", { class: "modal-actions" }, h("button", { class: "btn", type: "button", on: { click: () => { sock.send({ t: "cancel" }); close(); } } }, "Batal"))),
    { dismissable: false, cls: "queue-card" });
    const off = sock.onMessage;
    sock.onMessage = (m) => { if (m.t === "room" || m.t === "unqueued") { close(); sock.onMessage = off; } off(m); };
  }

  // ---------- room ----------
  function buildRoom() {
    clear(root);
    layout = new GameLayout("Online", () => leave(), (sq) => myMove(sq));
    layout.topActions.append(statusDot);
    layout.onSettingsChange = () => refresh();
    root.append(layout.el);
  }

  function seatName(s: SeatInfo | null) { return s ? s.name : "Menunggu…"; }

  function onRoom(st: RoomState) {
    const prev = state;
    state = st;
    if (location.hash !== "#/online/" + st.code) history.replaceState(null, "", "#/online/" + st.code);
    if (!layout) buildRoom();
    const L = layout!;
    // kartu pemain
    const you = st.you;
    for (const [k, c] of [["b", 1], ["w", -1]] as const) {
      const s = st.seats[k];
      L.cards[String(c) as "1" | "-1"].set({ name: seatName(s), sub: !s ? "kursi kosong" : (you === c ? "Kamu · " : "") + (s.online ? (c === 1 ? "Hitam · jalan duluan" : "Putih") : "terputus…"), you: you === c, online: s ? s.online : null });
    }
    // sinkronkan papan
    const local = game.moveList();
    const same = local.length <= st.moves.length && local.every((m, i) => m === st.moves[i]);
    if (!prev || prev.round !== st.round || !same) {
      game = Game.fromMoves(st.moves);
      L.board.set(game.board);
      refresh();
    } else {
      const add = st.moves.slice(local.length);
      for (const m of add) {
        animating = animating.then(async () => {
          const rec = game.play(m);
          if (!rec) return;
          refresh();
          await L.board.animate(rec);
          const last = game.history[game.history.length - 1];
          if (last.sq < 0 && !game.over) { sfx.pass(); toast(`${last.color === 1 ? "Hitam" : "Putih"} tidak punya langkah — giliran dilewati.`); }
          refresh();
        });
      }
    }
    if (st.result && !game.result) game.result = st.result;
    animating = animating.then(() => { refresh(); renderSide(); maybeShowOver(); });
  }

  function refresh() {
    if (!layout || !state) return;
    const L = layout;
    L.update(game);
    if (state.status !== "playing") { L.cards["1"].active(false); L.cards["-1"].active(false); }
    const mine = state.you !== 0 && state.status === "playing" && !game.over && game.turn === state.you;
    L.board.setLegal(mine ? legalMoves(game.board, game.turn) : [], mine ? game.turn : 0, loadSettings().hints);
    L.status.textContent =
      state.status === "waiting" ? "Menunggu lawan bergabung…"
      : state.status === "over" ? "Permainan selesai"
      : state.you === 0 ? `Menonton · giliran ${game.turn === 1 ? "Hitam" : "Putih"}`
      : mine ? `Giliranmu (${game.turn === 1 ? "Hitam" : "Putih"})` : "Menunggu langkah lawan…";
  }

  function myMove(sq: number) {
    if (!state || state.status !== "playing" || game.turn !== state.you) return;
    sock.send({ t: "move", sq, n: game.moveList().length });
    layout?.board.setLegal([], 0, false); // kunci sampai server mengonfirmasi
  }

  function renderSide() {
    if (!layout || !state) return;
    const st = state, L = layout;
    clear(L.side); clear(L.controls);
    const link = `${location.origin}/r/${st.code}`;
    if (st.status === "waiting") {
      L.side.append(h("div", { class: "panel invite" },
        h("h3", null, "Undang lawan"),
        h("div", { class: "room-code", "aria-label": "Kode room" }, st.code),
        h("p", { class: "muted" }, "Kirim link ini ke temanmu. Permainan dimulai otomatis saat dia bergabung."),
        h("div", { class: "copy-row" }, h("input", { class: "input", readonly: true, value: link, "aria-label": "Link undangan" }),
          h("button", { class: "btn primary", type: "button", on: { click: () => { void navigator.clipboard?.writeText(link).then(() => toast("Link disalin ✓"), () => toast(link)); } } }, "Salin")),
        "share" in navigator ? h("button", { class: "btn", type: "button", on: { click: () => { void navigator.share({ title: "MiniThello", text: "Ayo main MiniThello lawan aku!", url: link }).catch(() => {}); } } }, "Bagikan…") : null));
    } else {
      L.side.append(h("div", { class: "panel" }, h("h3", null, "Room ", h("span", { class: "chip" }, st.code)),
        h("p", { class: "muted" }, `Ronde ${st.round}${st.spectators ? ` · ${st.spectators} penonton` : ""}`)));
    }
    if (st.you !== 0 && st.status !== "waiting") {
      L.side.append(h("div", { class: "panel" }, h("h3", null, "Reaksi"),
        h("div", { class: "emotes" }, ...EMOTES.map((e) => h("button", { class: "emote", type: "button", "aria-label": "Kirim " + e, on: { click: () => sock.send({ t: "emote", e }) } }, e)))));
    }
    L.side.append(L.historyPanel());
    // kontrol
    if (st.you !== 0 && st.status === "playing") {
      L.controls.append(L.button("Menyerah", () => confirmResign(), { icon: "⚑" }));
      const opp = st.seats[st.you === 1 ? "w" : "b"];
      if (opp && !opp.online) {
        const btn = L.button("Klaim menang", () => sock.send({ t: "claim" }), { icon: "⏱", cls: "warn" });
        const left = st.claimAfterMs - opp.offlineMs;
        btn.disabled = left > 0;
        if (left > 0) { clearTimeout(claimTimer); claimTimer = window.setTimeout(() => { btn.disabled = false; }, left); }
        L.controls.append(btn);
      }
    }
    if (st.status === "over" && st.you !== 0) {
      const me = st.seats[st.you === 1 ? "b" : "w"];
      const opp = st.seats[st.you === 1 ? "w" : "b"];
      L.controls.append(L.button(me?.rematch ? "Menunggu lawan…" : opp?.rematch ? "Terima ajakan main lagi" : "Main lagi", () => sock.send({ t: "rematch" }), { icon: "↻", cls: opp?.rematch ? "primary" : "" }));
    }
    L.controls.append(L.button("Keluar", () => leave(), { icon: "✕" }));
  }

  function maybeShowOver() {
    if (!state || state.status !== "over" || !state.result) return;
    const key = state.code + ":" + state.round;
    if (shownOverFor === key) return;
    shownOverFor = key;
    const names = { "1": seatName(state.seats.b), "-1": seatName(state.seats.w) } as Record<"1" | "-1", string>;
    const info = resultText(state.result, state.you, names);
    if (info.mood === "win") { sfx.win(); burst(); } else if (info.mood === "lose") sfx.lose();
    setTimeout(() => showResult(info, state?.you ? [
      { label: "Tutup", onClick: () => {} },
      { label: "Main lagi (tukar warna)", primary: true, onClick: () => sock.send({ t: "rematch" }) },
    ] : [{ label: "Tutup", onClick: () => {} }]), 600);
  }

  function confirmResign() {
    showResult({ title: "Menyerah?", detail: "Lawan akan dinyatakan menang.", mood: "neutral" }, [
      { label: "Batal", onClick: () => {} },
      { label: "Ya, menyerah", primary: true, onClick: () => sock.send({ t: "resign" }) },
    ]);
  }

  function leave() {
    const doLeave = () => { sock.send({ t: "leave" }); state = null; layout = null; nav("#/online"); };
    if (state && state.status === "playing" && state.you !== 0) {
      showResult({ title: "Keluar dari permainan?", detail: "Keluar saat bermain dihitung menyerah.", mood: "neutral" }, [
        { label: "Batal", onClick: () => {} },
        { label: "Keluar", primary: true, onClick: doLeave },
      ]);
    } else doLeave();
  }

  // mulai
  sock.connect();
  if (waitingFor) {
    clear(root);
    root.append(h("div", { class: "center-load" }, h("div", { class: "spinner-discs", "aria-hidden": "true" }, h("i"), h("i")), h("p", null, `Masuk ke room ${waitingFor}…`), statusDot));
    sock.send({ t: "join", code: waitingFor });
  } else lobby();

  return {
    el: root,
    destroy() { clearTimeout(claimTimer); sock.close(); $(".modal")?.remove(); },
  };
}
