/* Red primero para JS, CSS y HTML. Así el navegador no se queda con la copia vieja. */
var BUILD = "8";
var CACHE = "para-ti-v" + BUILD;
var PRECACHE = [
  "index.html",
  "crear.html",
  "leer.html",
  "carta-pareja.html",
  "carta-familia.html",
  "carta-amigo.html",
  "carta-gisela.html",
  "carta-neida.html",
  "assets/carta.css?v=8",
  "assets/crear.css?v=8",
  "assets/favicon.svg",
  "assets/apple-touch-icon.png",
  "assets/icon-192.png",
  "assets/icon-512.png",
  "assets/og-image.png",
  "assets/site.webmanifest",
  "assets/pwa.js?v=8",
  "assets/caja.js?v=8",
  "assets/share.js?v=8",
  "assets/crear.js?v=8",
  "assets/leer.js?v=8",
  "assets/banner.js?v=8",
  "assets/inicio.js?v=8",
  "assets/reloj.js?v=8",
  "assets/apertura.js?v=8",
  "assets/regalos.js?v=8",
  "assets/llave.js?v=8",
  "assets/brindis.js?v=8",
  "assets/cuenta.js?v=8",
  "assets/una-carta.js?v=8"
];

function esCodigo(pathname) {
  return /\.(js|mjs|css|html)$/.test(pathname) || /\/$/.test(pathname);
}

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
    }).then(function () {
      return self.clients.claim();
    }).then(function () {
      return self.clients.matchAll({ type: "window", includeUncontrolled: true });
    }).then(function (clients) {
      return Promise.all(clients.map(function (client) {
        if (client.url.indexOf("r=" + BUILD) !== -1) return null;
        var destino = new URL(client.url);
        destino.searchParams.set("r", BUILD);
        return client.navigate(destino.toString());
      }));
    })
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

  if (req.mode === "navigate" || esCodigo(url.pathname)) {
    event.respondWith(
      fetch(req, { cache: "no-store" }).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy).catch(function () {}); });
        }
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          if (hit) return hit;
          if (req.mode === "navigate") return caches.match("index.html");
          return fetch(req);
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
          caches.open(CACHE).then(function (cache) { cache.put(req, copy).catch(function () {}); });
        }
        return res;
      });
    })
  );
});
