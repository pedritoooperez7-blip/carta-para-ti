/* Cache de la app. Los sellos cifrados no se guardan aquí: siempre se piden de nuevo. */
var CACHE = "para-ti-v6";
var PRECACHE = [
  "index.html",
  "crear.html",
  "leer.html",
  "carta-pareja.html",
  "carta-familia.html",
  "carta-amigo.html",
  "carta-gisela.html",
  "carta-neida.html",
  "assets/carta.css?v=5",
  "assets/crear.css?v=2",
  "assets/favicon.svg",
  "assets/apple-touch-icon.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/og-image.png",
  "assets/site.webmanifest",
  "assets/pwa.js",
  "assets/caja.js?v=1",
  "assets/share.js?v=5",
  "assets/crear.js?v=5",
  "assets/leer.js?v=5",
  "assets/banner.js",
  "assets/inicio.js?v=4",
  "assets/reloj.js?v=1",
  "assets/apertura.js?v=5",
  "assets/regalos.js?v=3",
  "assets/llave.js?v=4",
  "assets/brindis.js",
  "assets/cuenta.js?v=5",
  "assets/una-carta.js?v=4"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      return cache.addAll(PRECACHE);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) {
        return caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/sellos/") !== -1 || url.searchParams.has("reloj")) {
    event.respondWith(fetch(req, { cache: "no-store" }));
    return;
  }

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req, { cache: "no-store" }).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match("index.html");
        });
      })
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res.ok && url.pathname.indexOf("/assets/") !== -1 && !url.pathname.endsWith(".mp3")) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      });
    })
  );
});
