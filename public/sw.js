// Service worker MiniThello: network-first, cadangan cache agar bisa dimainkan offline (kecuali mode online).
const CACHE = "minithello-__VERSION__";
const CORE = ["/", "/index.html", "/app.css", "/main.js", "/ai.worker.js", "/manifest.webmanifest", "/icon.svg",
  "/fonts/outfit-400.woff2", "/fonts/outfit-600.woff2", "/fonts/outfit-800.woff2", "/fonts/jbmono-500.woff2"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname === "/ws" || url.pathname === "/healthz") return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok && res.type === "basic") { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match("/index.html"))));
});
