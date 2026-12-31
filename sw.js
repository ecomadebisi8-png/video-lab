/* VideoLab service worker — offline app shell (network-first for API calls).
   Bump CACHE version on every deploy to force fresh shell. */
var CACHE = "videolab-shell-v3";
var SHELL = [
  "./",
  "./index.html",
  "./youtube.html",
  "./facebook.html",
  "./others.html",
  "./history.html",
  "./admin.html",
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

  // navigation: network-first for HTML so new pages appear immediately
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then(function (res) {
          if (res.ok) {
            var copy = res.clone();
            caches.open(CACHE).then(function (c) { c.put(req, copy); });
          }
          return res;
        })
        .catch(function () {
          // Network failed: try cache for the EXACT requested URL first
          return caches.match(req.url).then(function (cached) {
            if (cached) return cached;
            // Only fall back to index.html for root path
            var path = new URL(req.url).pathname;
            if (path === "/" || path === "/index.html" || path === "") {
              return caches.match("./index.html");
            }
            // For other pages, let the browser handle 404 naturally
            return new Response("", { status: 404, statusText: "Not Found" });
          });
        })
    );
    return;
  }

  // static assets: cache-first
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