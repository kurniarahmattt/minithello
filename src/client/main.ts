// MiniThello — titik masuk aplikasi: router, menu utama, pemilihan level, halaman "Kisah".
import type { Color } from "../engine/board";
import { LEVELS } from "../engine/ai";
import { clear, h, modal } from "./dom";
import { localGame, type LocalMode } from "./play";
import { onlineScreen } from "./online";
import { loadSaved, loadSettings, loadStats } from "./storage";
import { setSound, sfx } from "./sound";

const REPO = "https://github.com/kurniarahmattt/minithello";
const app = document.getElementById("app")!;
let current: { el: HTMLElement; destroy: () => void } | null = null;

setSound(loadSettings().sound);

function nav(hash: string) {
  if (location.hash === hash) route(); else location.hash = hash;
}

function mount(screen: { el: HTMLElement; destroy: () => void }) {
  current?.destroy();
  clear(app);
  current = screen;
  app.append(screen.el);
  window.scrollTo(0, 0);
}

function route() {
  const parts = location.hash.replace(/^#\/?/, "").split("/");
  const [page, a, b] = parts;
  document.querySelectorAll(".modal").forEach((m) => m.remove());
  if (page === "ai" || page === "learn" || page === "local") {
    const saved = loadSaved();
    const resume = a === "resume" && saved && saved.mode === page ? saved : null;
    const level = resume?.level ?? (a && a !== "resume" ? a : "mudah");
    const human = (resume?.human ?? (b === "w" ? -1 : 1)) as Color;
    mount(localGame({ mode: page as LocalMode, level, human, moves: resume?.moves }, nav));
    // muat ulang halaman = lanjutkan permainan yang sama
    history.replaceState(null, "", `#/${page}/resume`);
    return;
  }
  if (page === "online") return mount(onlineScreen(a ? a.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8) : null, nav));
  if (page === "about") return mount(about());
  mount(home());
}

// ---------- menu utama ----------
function home() {
  const saved = loadSaved();
  const stats = loadStats();
  const card = (icon: string, title: string, desc: string, onClick: () => void, cls = "") =>
    h("button", { class: "menu-card " + cls, type: "button", on: { click: () => { sfx.click(); onClick(); } } },
      h("span", { class: "mc-icon", "aria-hidden": "true" }, icon), h("span", { class: "mc-text" }, h("b", null, title), h("small", null, desc)), h("span", { class: "mc-go", "aria-hidden": "true" }, "→"));
  const modeName: Record<string, string> = { ai: "Lawan AI", learn: "Mode Belajar", local: "2 Pemain" };
  const el = h("div", { class: "screen home" },
    h("section", { class: "hero" },
      h("div", { class: "logo-discs", "aria-hidden": "true" }, ...[0, 1, 2, 3].map((i) => h("span", { class: "disc " + (i % 3 === 0 ? "w" : "b"), style: { "--i": String(i) } }, h("span", { class: "face fb" }), h("span", { class: "face fw" })))),
      h("h1", { class: "logo" }, "Mini", h("span", null, "Thello")),
      h("p", { class: "tagline" }, "Reversi dengan otak minimax. Lahir dari skripsi 2013, kini hidup kembali di web.")),
    h("nav", { class: "menu" },
      saved && saved.moves.length ? card("▶", "Lanjutkan permainan", `${modeName[saved.mode]} · ${saved.moves.length} langkah`, () => nav(`#/${saved.mode}/resume`), "resume") : null,
      card("🤖", "Lawan AI", "5 level: dari Retro 2013 sampai Sulit (d9)", () => pickLevel("ai")),
      card("🧠", "Mode Belajar Minimax", "Lihat cara AI berpikir: nilai langkah, rumus, pohon α-β", () => pickLevel("learn"), "learn"),
      card("🌐", "Main Online", "Undang teman lewat link atau cari lawan acak", () => nav("#/online")),
      card("👥", "2 Pemain", "Bergantian di satu perangkat", () => nav("#/local"))),
    stats.played ? h("p", { class: "stats-line" }, `Rekor vs AI: ${stats.won} menang · ${stats.lost} kalah · ${stats.draw} seri`) : null,
    h("footer", { class: "home-foot" },
      h("button", { class: "link", type: "button", on: { click: rules } }, "Cara bermain"),
      h("a", { class: "link", href: "#/about" }, "Kisah MiniThello"),
      h("a", { class: "link", href: REPO, target: "_blank", rel: "noopener" }, "GitHub")));
  return { el, destroy() {} };
}

function pickLevel(mode: "ai" | "learn") {
  let level = mode === "learn" ? "mudah" : "sedang";
  let color: "b" | "w" | "r" = "b";
  const levelBtns = LEVELS.map((l) => h("button", { class: "level" + (l.id === level ? " on" : ""), type: "button", dataset: { id: l.id },
    on: { click: () => { level = l.id; levelBtns.forEach((b) => b.classList.toggle("on", b.dataset.id === level)); sfx.click(); } } },
    h("span", { class: "lv-top" }, h("b", null, l.name), h("span", { class: "chip" }, l.tag)), h("small", null, l.desc)));
  const colorBtns = (["b", "w", "r"] as const).map((c) => h("button", { class: "color-opt" + (c === color ? " on" : ""), type: "button", dataset: { c },
    on: { click: () => { color = c; colorBtns.forEach((b) => b.classList.toggle("on", b.dataset.c === color)); } } },
    h("span", { class: "swatch " + c, "aria-hidden": "true" }), c === "b" ? "Hitam (jalan dulu)" : c === "w" ? "Putih" : "Acak"));
  let close = () => {};
  close = modal(h("div", { class: "setup" },
    h("h2", null, mode === "learn" ? "Mode Belajar Minimax" : "Lawan AI"),
    mode === "learn" ? h("p", { class: "muted" }, "Bermain melawan AI sambil melihat nilai setiap langkah, rumus evaluasi skripsi, dan pohon pencarian alpha-beta.") : null,
    h("h3", null, "Pilih level"),
    h("div", { class: "levels" }, ...levelBtns),
    h("h3", null, "Kamu main sebagai"),
    h("div", { class: "colors" }, ...colorBtns),
    h("div", { class: "modal-actions" },
      h("button", { class: "btn", type: "button", on: { click: () => close() } }, "Batal"),
      h("button", { class: "btn primary", type: "button", on: { click: () => {
        const c = color === "r" ? (Math.random() < 0.5 ? "b" : "w") : color;
        close();
        nav(`#/${mode}/${level}/${c}`);
      } } }, "Mulai"))), { cls: "setup-card" });
}

function rules() {
  modal(h("div", { class: "rules" },
    h("h2", null, "Cara bermain"),
    h("ol", null,
      h("li", null, "Hitam jalan duluan. Pemain bergantian meletakkan satu bidak."),
      h("li", null, "Bidak harus diletakkan sehingga MENJEPIT satu atau lebih bidak lawan dalam garis lurus (horizontal, vertikal, atau diagonal)."),
      h("li", null, "Semua bidak lawan yang terjepit dibalik menjadi warnamu."),
      h("li", null, "Jika tidak ada langkah legal, giliranmu dilewati (pass)."),
      h("li", null, "Permainan selesai saat kedua pemain tidak bisa jalan. Bidak terbanyak menang.")),
    h("p", { class: "muted" }, "Tips: sudut sangat berharga karena tidak bisa dibalik. Hindari petak di sebelah sudut (X-square) bila sudut masih kosong."),
    h("div", { class: "modal-actions" }, h("button", { class: "btn primary", type: "button", on: { click: (e: Event) => (e.currentTarget as HTMLElement).closest(".modal")?.remove() } }, "Mengerti"))));
}

// ---------- kisah ----------
function about() {
  const el = h("div", { class: "screen about" },
    h("header", { class: "topbar" },
      h("button", { class: "icon-btn", type: "button", "aria-label": "Kembali", on: { click: () => nav("#/") } }, "←"),
      h("h1", { class: "top-title" }, "Kisah MiniThello"), h("div", { class: "top-actions" })),
    h("article", { class: "prose glass" },
      h("p", { class: "lead" }, "MiniThello lahir pada 2013 sebagai skripsi S1 Sistem Informasi UNIKOM: ",
        h("i", null, "“Penerapan Algoritma Minimax Menggunakan Metode DFS pada Permainan Reversi Berbasis Windows Phone”"), " oleh Rahmat Kurnia — ditulis, diriset, dan diprogram manual dalam C#, jauh sebelum ada LLM."),
      h("h2", null, "Yang terjadi di 2013"),
      h("p", null, "Rancangannya sudah benar: minimax dengan penelusuran DFS dan fungsi evaluasi lima faktor. Namun di aplikasi akhirnya minimax tidak bisa berjalan — beberapa bug kecil (koordinat yang dijumlahkan, bukan digabung; array berukuran tetap; kedalaman yang tidak pernah dipakai) membuatnya crash, sehingga AI di versi rilis hanya mengambil langkah legal pertama dari kiri-atas. Perilaku itu dipertahankan sebagai level ‘Retro 2013’."),
      h("h2", null, "Yang hidup kembali di 2026"),
      h("ul", null,
        h("li", null, "Rumus evaluasi asli skripsi — ", h("code", null, "−3·disc + 5·sudut + 9·stabil + 7·mobilitas − 5·frontier"), " — dihitung relatif terhadap lawan."),
        h("li", null, "Minimax dengan alpha-beta pruning, iterative deepening, dan perhitungan endgame sempurna. Di kedalaman 6, alpha-beta hanya perlu ±1% simpul minimax biasa."),
        h("li", null, "Level kedalaman 3 / 6 / 9 sesuai rancangan skripsi; AI berjalan di Web Worker sehingga layar tidak pernah macet."),
        h("li", null, "Mode Belajar Minimax: lihat nilai setiap langkah, rincian rumus, dan pohon pencarian yang bisa diputar ulang langkah demi langkah."),
        h("li", null, "Main online lawan sesama manusia, bisa dipasang sebagai aplikasi (PWA).")),
      h("p", null, "Kode sumber: ", h("a", { href: REPO, target: "_blank", rel: "noopener" }, "github.com/kurniarahmattt/minithello"), ". ‘Othello’ adalah merek dagang pemiliknya; MiniThello adalah permainan Reversi."),
    ));
  return { el, destroy() {} };
}

window.addEventListener("hashchange", route);
route();

if ("serviceWorker" in navigator && location.protocol === "https:") {
  window.addEventListener("load", () => { void navigator.serviceWorker.register("/sw.js").catch(() => {}); });
}
