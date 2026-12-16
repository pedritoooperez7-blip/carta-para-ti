// Banner de aviso al cargar la página. Se puede cerrar y no vuelve a aparecer.
(function () {
  var CLAVE = "para-ti:banner-cerrado:v1";
  try { if (localStorage.getItem(CLAVE)) return; } catch (e) {}

  var b = document.createElement("div");
  b.className = "banner-nuevo";
  b.setAttribute("role", "region");
  b.setAttribute("aria-label", "Novedad");

  var txt = document.createElement("span");
  txt.textContent = "Nuevo: ahora puedes escribir tu propia carta y enviarla con un enlace.";

  var ir = document.createElement("a");
  ir.href = "crear.html";
  ir.textContent = "Escribir";

  var cerrar = document.createElement("button");
  cerrar.type = "button";
  cerrar.setAttribute("aria-label", "Cerrar aviso");
  cerrar.textContent = "×";
  cerrar.addEventListener("click", function () {
    try { localStorage.setItem(CLAVE, "1"); } catch (e) {}
    b.remove();
  });

  b.appendChild(txt);
  b.appendChild(ir);
  b.appendChild(cerrar);
  document.body.insertBefore(b, document.body.firstChild);
})();
