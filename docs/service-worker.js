"use strict";

const CACHE_PREFIX = "carta-para-ti-shell-";
const CACHE_NAME = CACHE_PREFIX + "v20";
const MUSIC_CACHE = "carta-para-ti-music-v2";
const API_CACHE_PREFIX = "carta-para-ti-sobres-v1-";
const API_CACHE_TTL_MS = 5 * 60 * 1000;
const API_ORIGIN = "https://carta-para-ti-production.up.railway.app";
const REVALIDATE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
// Cola de acciones pendientes (IndexedDB). La crea y la lee la PÁGINA (js/app.js), no el SW:
//   base «carta-para-ti-pending-actions», almacenes «acciones» (cartas ya cifradas por enviar) y «borradores».
// El SW no la abre porque el envío necesita el token de sesión, que vive en localStorage (no accesible aquí).
// Lo que sí hace: con Background Sync (Chrome/Android) avisa a la página abierta para que reintente el envío.
const PENDING_ACTIONS_DB = "carta-para-ti-pending-actions";
const PENDING_SYNC_TAG = "carta-enviar-pendientes";
// Núcleo: se descarga al instalar. Si falla algo de aquí, la instalación falla.
const SHELL_URLS = [
  "/",
  "/index.html",
  "/css/app.css?v=20",
  "/js/config.js?v=8",
  "/js/tema.js?v=20",
  "/js/caja.min.js?v=20",
  "/js/llaves.min.js?v=1",
  "/js/app.min.js?v=20",
  "/assets/favicon.svg?v=8",
  "/assets/apple-touch-icon.png?v=8",
  "/assets/icon-192.png?v=8",
  "/assets/icon-512.png?v=8",
  "/assets/site.webmanifest?v=9",
  "/assets/fonts/cormorant-garamond-latin.woff2?v=8",
  "/assets/fonts/cormorant-garamond-italic-latin.woff2?v=8",
  "/assets/fonts/great-vibes-latin.woff2?v=8"
];
// Módulos y QR: solo se precargan con buena conexión (ver install). Con ahorro de datos / 2G-3G se
// guardan en caché la primera vez que la página los pide (serveShellAsset), no antes.
const LAZY_URLS = [
  "/js/modulos/escribir.min.js?v=20",
  "/js/modulos/miscartas.min.js?v=20",
  "/js/modulos/ajustes.min.js?v=20",
  "/js/modulos/ayuda.min.js?v=20",
  "/js/modulos/entregar.min.js?v=20",
  "/js/modulos/recibidas.min.js?v=20",
  "/js/qr.min.js?v=20"
];
function conexionAhorra() {
  const c = self.navigator && (self.navigator.connection || self.navigator.mozConnection || self.navigator.webkitConnection);
  if (!c) return false;
  const tipo = String(c.effectiveType || "").toLowerCase();
  return !!c.saveData || tipo === "slow-2g" || tipo === "2g" || tipo === "3g" ||
    (typeof c.downlink === "number" && c.downlink > 0 && c.downlink < 1);
}
const SHELL_PATHS = new Set(SHELL_URLS.concat(LAZY_URLS).map((path) => new URL(path, self.location.origin).pathname));
const META_CACHE = "carta-para-ti-meta";

self.addEventListener("install", (event) => {
  const actualizar = !!self.registration.active;
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_URLS).then(() => {
        // Opcionales: si no hay ahorro de datos se precargan; si alguno falla no se cancela la instalación.
        if (conexionAhorra()) return null;
        return Promise.all(LAZY_URLS.map((url) => cache.add(url).catch(() => {})));
      }))
      .then(() => caches.open(META_CACHE))
      .then((meta) => actualizar ? meta.put("actualizar-v9", new Response("1")) : meta.delete("actualizar-v9"))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names
        .filter((name) => (name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME) ||
                          (name.startsWith("carta-para-ti-music-") && name !== MUSIC_CACHE))
        .map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
      .then(() => caches.open(META_CACHE))
      .then((meta) => Promise.all([meta.match("actualizar-v9"), meta.match("reloaded-v9")]).then((marks) => {
        if (!marks[0] || marks[1]) return null;
        return meta.put("reloaded-v9", new Response("1")).then(() =>
          self.clients.matchAll({ type: "window", includeUncontrolled: true })
        );
      }))
      .then((clients) => {
        if (!clients) return null;
        return Promise.all(clients.map((client) => {
          if (client.url && typeof client.navigate === "function") return client.navigate(client.url);
          return null;
        }));
      })
  );
});

function cacheResponse(cache, request, response) {
  const headers = new Headers(response.headers);
  headers.set("X-SW-Cached-At", String(Date.now()));
  const stored = new Response(response.clone().body, {
    status: response.status,
    statusText: response.statusText,
    headers: headers
  });
  return cache.put(request, stored);
}

function refrescar(cache, request, cached) {
  return fetch(request).then((response) => {
    if (response.ok) return cacheResponse(cache, request, response).then(() => response);
    return cached || response;
  }).catch(() => cached || Response.error());
}

function serveShellAsset(event, request) {
  const versionado = new URL(request.url).searchParams.has("v");
  return caches.open(CACHE_NAME).then((cache) => cache.match(request).then((cached) => {
    if (cached) {
      if (!versionado) {
        const cachedAt = Number(cached.headers.get("X-SW-Cached-At"));
        const isFresh = Number.isFinite(cachedAt) && Date.now() - cachedAt < REVALIDATE_AFTER_MS;
        if (!isFresh) event.waitUntil(refrescar(cache, request, cached).catch(() => {}));
      }
      return cached;
    }
    return refrescar(cache, request, null);
  }));
}

function serveNavigation(event, request) {
  return caches.open(CACHE_NAME).then((cache) => cache.match("/index.html").then((cached) => {
    const actualizar = fetch(request).then((response) => {
      if (!response.ok) return cached || response;
      return cache.put("/index.html", response.clone()).then(() => response);
    }).catch(() => cached || Response.error());
    if (cached) {
      event.waitUntil(actualizar.catch(() => {}));
      return cached;
    }
    return actualizar;
  }));
}

// Música: cache-first. La primera descarga exitosa se guarda;
// si la red se corta después, se sirve de caché sin bloquear.
function serveMusic(event, request) {
  return caches.open(MUSIC_CACHE).then((cache) =>
    cache.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          event.waitUntil(cache.put(request, response.clone()).catch(() => {}));
        }
        return response;
      }).catch(() => Response.error());
    })
  );
}

function nombreCacheSobres(request) {
  const authorization = request.headers.get("Authorization");
  if (!authorization || !self.crypto || !self.crypto.subtle || typeof TextEncoder !== "function") {
    return Promise.resolve(null);
  }
  return self.crypto.subtle.digest("SHA-256", new TextEncoder().encode(authorization))
    .then((digest) => {
      const bytes = new Uint8Array(digest);
      const hash = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
      return API_CACHE_PREFIX + hash;
    });
}

function serveApiSobres(event, request) {
  return nombreCacheSobres(request).then((cacheName) => {
    if (!cacheName) return fetch(request);
    return caches.open(cacheName).then((cache) => cache.match(request).then((cached) => {
      const actualizar = fetch(request).then((response) => {
        if (response.status === 401) {
          return cache.delete(request).then(() => response, () => response);
        }
        if (!response.ok) return cached && response.status >= 500 ? cached : response;
        return cacheResponse(cache, request, response).then(() => response, () => response);
      }).catch(() => cached || Response.error());

      if (cached) {
        const cachedAt = Number(cached.headers.get("X-SW-Cached-At"));
        const isFresh = Number.isFinite(cachedAt) && Date.now() - cachedAt < API_CACHE_TTL_MS;
        if (isFresh) {
          event.waitUntil(actualizar.then(() => {}));
          return cached;
        }
      }
      return actualizar;
    }));
  });
}

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "CLEAR_PRIVATE_CACHES") {
    event.waitUntil(caches.keys().then((names) => Promise.all(names
      .filter((name) => name.startsWith(API_CACHE_PREFIX))
      .map((name) => caches.delete(name)))));
  }
});

// Background Sync: cuando vuelve la conexión, el navegador despierta al SW y este avisa a las páginas abiertas.
// Si no hay ninguna abierta no puede enviar (no tiene el token): se reintenta al abrir la app.
self.addEventListener("sync", (event) => {
  if (event.tag !== PENDING_SYNC_TAG) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      clients.forEach((client) => client.postMessage({ type: "FLUSH_PENDING" }));
    })
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET") return;

  if (url.pathname === "/api/sobres" &&
      (url.origin === self.location.origin || url.origin === API_ORIGIN) &&
      request.headers.has("Authorization")) {
    event.respondWith(serveApiSobres(event, request));
    return;
  }

  if (url.origin !== self.location.origin || request.headers.has("Authorization") ||
      url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html")) {
    event.respondWith(serveNavigation(event, request));
    return;
  }

  if (url.pathname.endsWith("/musica.mp3") || url.pathname.endsWith("/musica-ligera.mp3")) {
    event.respondWith(serveMusic(event, request));
    return;
  }

  if (SHELL_PATHS.has(url.pathname) && url.pathname !== "/" && url.pathname !== "/index.html") {
    event.respondWith(serveShellAsset(event, request));
  }
});
