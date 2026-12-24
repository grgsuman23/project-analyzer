// Network-first service worker: works offline with the last loaded version, never serves stale API data.
const CACHE = "hydro-analyzer-54";
const SHELL = ["./", "index.html", "assets/css/styles.css", "assets/js/config.js", "assets/js/app.js", "assets/js/engine.js", "assets/js/benchmarks.js", "assets/js/fields.js", "assets/js/extract.js", "assets/js/charts.js", "assets/js/report.js", "assets/js/snapshot.js", "assets/js/ipo.js", "assets/js/advice.js", "assets/fonts/archivo.woff2", "assets/icon.svg", "manifest.webmanifest"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // revalidate with the server every time (cheap 304s) so a new release is never hidden behind the HTTP cache
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
