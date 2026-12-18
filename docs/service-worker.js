"use strict";

const CACHE_PREFIX = "carta-para-ti-shell-";
const CACHE_NAME = CACHE_PREFIX + "v7";
const MUSIC_CACHE = "carta-para-ti-music-v1";
const REVALIDATE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const SHELL_URLS = [
  "/",
  "/index.html",
  "/css/app.css",
  "/js/config.js",
  "/js/caja.js",
  "/js/app.js",
  "/assets/favicon.svg",
  "/assets/apple-touch-icon.png",
  "/assets/icon-192.png",
  "/assets/icon-512.png",
  "/assets/site.webmanifest",
  "/assets/fonts/cormorant-garamond-latin.woff2",
  "/assets/fonts/cormorant-garamond-italic-latin.woff2",
  "/assets/fonts/great-vibes-latin.woff2"
];
const SHELL_PATHS = new Set(SHELL_URLS);

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_URLS))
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

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin ||
      request.headers.has("Authorization") || url.pathname.startsWith("/api/")) return;

  if (request.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html")) {
    event.respondWith(serveNavigation(event, request));
    return;
  }

  if (url.pathname === "/assets/musica.mp3" || url.pathname.endsWith("/musica.mp3")) {
    event.respondWith(serveMusic(event, request));
    return;
  }

  if (SHELL_PATHS.has(url.pathname) && url.pathname !== "/" && url.pathname !== "/index.html") {
    event.respondWith(serveShellAsset(event, request));
  }
});
