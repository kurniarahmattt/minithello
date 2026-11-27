// Membuat ikon PNG (PWA) dan gambar pratinjau sosial dari public/icon.svg.
// Jalankan sekali bila ikon berubah: bun run scripts/icons.ts
import { GlobalFonts, createCanvas, loadImage } from "@napi-rs/canvas";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const pub = resolve(import.meta.dir, "../public");
const fontDir = resolve(import.meta.dir, "../node_modules/@fontsource/outfit/files");
GlobalFonts.registerFromPath(join(fontDir, "outfit-latin-800-normal.woff2"), "OutfitX");
GlobalFonts.registerFromPath(join(fontDir, "outfit-latin-400-normal.woff2"), "OutfitR");
const svg = readFileSync(join(pub, "icon.svg"));
const img = await loadImage(svg);

function icon(size: number, file: string, pad = 0, bg = "") {
  const c = createCanvas(size, size);
  const g = c.getContext("2d");
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, size, size); }
  g.drawImage(img, pad, pad, size - pad * 2, size - pad * 2);
  writeFileSync(join(pub, file), c.toBuffer("image/png"));
}
icon(192, "icon-192.png");
icon(512, "icon-512.png");
icon(512, "icon-maskable-512.png", 56, "#0b101b");

// gambar Open Graph 1200×630
const W = 1200, H = 630;
const c = createCanvas(W, H);
const g = c.getContext("2d");
const bg = g.createLinearGradient(0, 0, W, H);
bg.addColorStop(0, "#04120d"); bg.addColorStop(.55, "#081022"); bg.addColorStop(1, "#160b2e");
g.fillStyle = bg; g.fillRect(0, 0, W, H);
const glow = g.createRadialGradient(300, 160, 10, 300, 160, 520);
glow.addColorStop(0, "rgba(52,211,153,.35)"); glow.addColorStop(1, "rgba(52,211,153,0)");
g.fillStyle = glow; g.fillRect(0, 0, W, H);
g.drawImage(img, 80, 135, 360, 360);
g.fillStyle = "#e8eefc";
g.font = "112px OutfitX";
g.fillText("MiniThello", 490, 300);
g.fillStyle = "#93a1bd";
g.font = "38px OutfitR";
g.fillText("Reversi dengan AI minimax alpha-beta", 495, 370);
g.fillText("Mode Belajar · PvP Online", 495, 425);
writeFileSync(join(pub, "og.png"), c.toBuffer("image/png"));
console.log("ikon dibuat");
