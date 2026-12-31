/* VideoLab service worker — offline app shell (network-first for API calls).
   The shell is small on purpose: if the cache serves a stale file, the ?v=9
   query strings on every asset force a fresh fetch on the next load. */
var CACHE = "videolab-shell-v1";
var SHELL = [
  "./",
  "./index.html",
  "./youtube.html",
  "./facebook.html",
  "./others.html",
  "./history.html",
  "./css/shared.css",
  "./js/shared.js",
  "./js/settings.js",
  "./js/admin.js",
  "./js/youtube-engine.js",
  "./js/facebook-engine.js",
  "./js/others-engine.js",
  "./js/history.js",
  "./favicon.svg",
  "./favicon.png",
  "./manifest.webmanifest"
];

self.addEventListener("install", function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }));
  self.skipWaiting();
});

self.addEventListener("activate", function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }))
    })
  );
  self.clients.claim();
});

// Notify clients when a new SW is ready
self.addEventListener("controllerchange", function () {
  self.clients.matchAll().then(function (clients) {
    clients.forEach(function (client) {
      client.postMessage({ type: "SW_UPDATED" });
    });
  });
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return; // API calls always hit the network
  var url = new URL(req.url);
  if (url.origin !== location.origin) return; // never touch provider/worker traffic

  // navigation: cache-first shell fallback so the app opens offline
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).catch(function () { return caches.match("./index.html"); })
    );
    return;
  }
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      });
    })
  );
});