(function () {
  var IDS = { pareja: 1, familia: 1, amigo: 1, gisela: 1, neida: 1 };
  var fallidos = {};

  function guardarLlave(id, llave) {
    try { sessionStorage.setItem("carta-llave-" + id, llave); } catch (e) {}
  }

  function leerLlave(id) {
    try { return sessionStorage.getItem("carta-llave-" + id) || ""; } catch (e) { return ""; }
  }

  window.llaveGuardada = leerLlave;

  window.abrirSello = function (id, llave) {
    if (!IDS[id] || !window.Caja) return Promise.reject(new Error("carta"));
    return fetch("assets/sellos/" + id + ".json", { cache: "no-store", credentials: "same-origin" })
      .then(function (r) {
        if (!r.ok) throw new Error("red");
        return r.json();
      })
      .then(function (pack) { return Caja.descifrarTexto(llave, pack); })
      .then(function (json) {
        var datos = JSON.parse(json);
        if (!datos || typeof datos.titulo !== "string" || !Array.isArray(datos.parrafos)) throw new Error("carta");
        return datos;
      });
  };

  window.pedirLlave = function (id, alPasar) {
    if (!IDS[id] || !window.Caja) return;
    var previa = document.querySelector(".puerta");
    if (previa) previa.remove();

    var puerta = document.createElement("div");
    puerta.className = "puerta";
    var form = document.createElement("form");
    form.setAttribute("autocomplete", "off");

    var kicker = document.createElement("p");
    kicker.className = "kicker";
    kicker.textContent = "la llave";
    var titulo = document.createElement("h2");
    titulo.textContent = "Escribe la llave";
    var pista = document.createElement("p");
    pista.className = "pista";
    pista.textContent = "Solo se abre con la llave que te dio Pedro. El nombre del sobre no sirve.";
    var label = document.createElement("label");
    label.className = "sr";
    label.htmlFor = "llave-carta";
    label.textContent = "Llave";
    var input = document.createElement("input");
    input.id = "llave-carta";
    input.name = "llave-carta";
    input.type = "text";
    input.required = true;
    input.maxLength = 80;
    input.enterKeyHint = "go";
    input.setAttribute("autocomplete", "off");
    input.setAttribute("autocapitalize", "none");
    input.setAttribute("autocorrect", "off");
    input.setAttribute("spellcheck", "false");
    input.setAttribute("inputmode", "text");
    var fallo = document.createElement("p");
    fallo.className = "fallo";
    fallo.hidden = true;
    fallo.setAttribute("role", "alert");
    fallo.textContent = "Esa llave no abre esta carta.";
    var boton = document.createElement("button");
    boton.type = "submit";
    boton.textContent = "Abrir";

    form.appendChild(kicker);
    form.appendChild(titulo);
    form.appendChild(pista);
    form.appendChild(label);
    form.appendChild(input);
    form.appendChild(fallo);
    form.appendChild(boton);
    puerta.appendChild(form);
    document.body.appendChild(puerta);
    input.focus();

    var ocupado = false;
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      if (ocupado) return;
      var llave = Caja.normalizarLlave(input.value);
      fallo.hidden = true;
      if (llave.length < 8) {
        fallo.hidden = false;
        return;
      }
      ocupado = true;
      boton.disabled = true;
      boton.textContent = "Abriendo…";
      var pausa = Math.min(fallidos[id] || 0, 6) * 500;
      setTimeout(function () {
        window.abrirSello(id, llave).then(function (datos) {
          fallidos[id] = 0;
          guardarLlave(id, llave);
          puerta.remove();
          alPasar(datos);
        }).catch(function () {
          fallidos[id] = (fallidos[id] || 0) + 1;
          ocupado = false;
          boton.disabled = false;
          boton.textContent = "Abrir";
          fallo.hidden = false;
          input.select();
        });
      }, pausa);
    });
  };
})();
