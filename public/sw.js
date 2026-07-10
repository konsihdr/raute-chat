/*
 * Minimaler Service Worker für die PWA-Installierbarkeit.
 * Strategie bewusst konservativ, damit Updates nie hängen bleiben:
 *   - Navigation + config.json: network-first (Fallback: Cache)
 *   - /assets/ (von Vite content-gehasht): cache-first
 * Es wird nichts vorab gecacht — der Chat selbst braucht ohnehin Netz.
 */
const CACHE = "raute-chat-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;

  // gehashte Assets: einmal geladen = für immer gültig
  if (url.pathname.includes("/assets/")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(event.request);
        if (hit) return hit;
        const res = await fetch(event.request);
        if (res.ok) cache.put(event.request, res.clone());
        return res;
      }),
    );
    return;
  }

  // Startseite & Konfiguration: frisch vom Netz, Cache nur als Offline-Fallback
  if (event.request.mode === "navigate" || url.pathname.endsWith("config.json")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        try {
          const res = await fetch(event.request);
          if (res.ok) cache.put(event.request, res.clone());
          return res;
        } catch {
          const hit = await cache.match(event.request);
          if (hit) return hit;
          throw new Error("offline");
        }
      }),
    );
  }
});
