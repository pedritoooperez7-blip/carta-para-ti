// Registra el service worker. La ruta es relativa a la página (todas están en la raíz del sitio).
(function () {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", function () {
    navigator.serviceWorker.register("sw.js").catch(function () {});
  });
})();
