// Build klien: bundel TypeScript → dist/, salin aset publik & font.
import { cpSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const dist = join(root, "dist");
rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, "fonts"), { recursive: true });

const res = await Bun.build({
  entrypoints: [join(root, "src/client/main.ts"), join(root, "src/client/ai.worker.ts")],
  outdir: dist,
  target: "browser",
  minify: true,
  naming: "[name].[ext]",
});
if (!res.success) { for (const l of res.logs) console.error(l); process.exit(1); }

for (const f of readdirSync(join(root, "public"))) cpSync(join(root, "public", f), join(dist, f));

const fonts: [string, string][] = [
  ["@fontsource/outfit/files/outfit-latin-400-normal.woff2", "outfit-400.woff2"],
  ["@fontsource/outfit/files/outfit-latin-600-normal.woff2", "outfit-600.woff2"],
  ["@fontsource/outfit/files/outfit-latin-800-normal.woff2", "outfit-800.woff2"],
  ["@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2", "jbmono-500.woff2"],
];
for (const [src, dst] of fonts) cpSync(join(root, "node_modules", src), join(dist, "fonts", dst));

// versi cache service worker = hash isi build
const h = new Bun.CryptoHasher("sha256");
for (const f of ["main.js", "ai.worker.js", "app.css", "index.html"]) h.update(readFileSync(join(dist, f)));
const version = h.digest("hex").slice(0, 10);
const sw = join(dist, "sw.js");
writeFileSync(sw, readFileSync(sw, "utf8").replace("__VERSION__", version));

const size = (f: string) => (readFileSync(join(dist, f)).length / 1024).toFixed(1) + " KB";
console.log(`build ${version}: main.js ${size("main.js")}, ai.worker.js ${size("ai.worker.js")}, app.css ${size("app.css")}`);
