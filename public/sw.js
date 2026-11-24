// Stackora service worker: makes the app installable and quick to open, and lets an offline table start with no
// network. It only caches the app's own files. Game data (Supabase, the local server) always goes straight to the
// network: a table must never be stale.
const CACHE = "stackora-shell-v4";
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];
const SHELL = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/favicon.ico"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

/** Save a copy, and keep the worker alive until it is saved (a reload right after must find it). */
function keep(event, key, res) {
  if (!res || !(res.ok || res.type === "opaque")) return;
  const copy = res.clone();
  event.waitUntil(caches.open(CACHE).then((cache) => cache.put(key, copy)));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET") return;

  // the app's fonts: kept so an offline table looks the same (they never change)
  if (FONT_HOSTS.includes(url.hostname)) {
    event.respondWith(
      caches.match(req, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            keep(event, req, res);
            return res;
          }),
      ),
    );
    return;
  }
  if (url.origin !== self.location.origin) return; // game data (Supabase): always the network

  // the page: the newest version when online, the saved one when offline
  if (req.mode === "navigate" || url.pathname === "/") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          keep(event, "/", res);
          return res;
        })
        .catch(() => caches.match("/", { ignoreVary: true })),
    );
    return;
  }

  // built files have a hash in their name, so a saved copy is always the right one
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(
      // match by address only: some servers add "Vary: Origin", and module imports send an Origin header
      caches.match(req, { ignoreVary: true }).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            keep(event, req, res);
            return res;
          }),
      ),
    );
  }
});
