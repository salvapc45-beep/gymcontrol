// =====================================================================
// Service worker: GymControl funciona como app instalable y abre
// aunque la conexión esté lenta. Firestore maneja sus propios datos.
// Cambia VERSION en cada despliegue para refrescar el caché.
// =====================================================================
const VERSION = "gc-v1.0.1";
const SHELL = [
  "./", "./index.html", "./css/app.css", "./manifest.webmanifest",
  "./fonts/inter-latin-wght-normal.woff2", "./icons/icon.svg", "./icons/icon-192.png",
  "./js/app.js", "./js/config.js", "./js/core/backend.js", "./js/core/util.js", "./js/core/ui.js", "./js/core/icons.js", "./js/core/domain.js", "./js/core/session.js",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return; // Firebase y CDN pasan directo
  // Red primero para HTML y JS (siempre la versión nueva), caché si no hay red
  const fresh = e.request.mode === "navigate" || /\.(js|html|css|webmanifest)$/.test(url.pathname);
  if (fresh) {
    e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match("./index.html"))));
  } else {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); return res; })));
  }
});
