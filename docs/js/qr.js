/**
 * Generador mínimo de QR (modo byte, corrección M, versiones 1–6 → hasta 106 bytes).
 * Sin dependencias; se carga bajo demanda solo cuando el autor pide el QR de la llave.
 * API: QRLlave.svg(texto, {modulo, margen}) → cadena SVG | lanza Error si no cabe.
 *      QRLlave.matriz(texto) → array de filas de 0/1 (para tests).
 */
(function (root) {
  "use strict";

  // [bytes EC por bloque, bloques, bytes de datos por bloque] — nivel M, versiones 1..6
  var TABLA = [null, [10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27]];
  var ALINEACION = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34]];

  // GF(256) con polinomio 0x11d
  var EXP = new Array(512), LOG = new Array(256);
  (function () {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x; LOG[x] = i;
      x <<= 1; if (x & 256) x ^= 0x11d;
    }
    for (i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  })();

  function mul(a, b) { return a === 0 || b === 0 ? 0 : EXP[LOG[a] + LOG[b]]; }

  function generador(n) {
    var g = [1];
    for (var i = 0; i < n; i++) {
      var sig = new Array(g.length + 1).fill(0);
      for (var j = 0; j < g.length; j++) {
        sig[j] ^= g[j];
        sig[j + 1] ^= mul(g[j], EXP[i]);
      }
      g = sig;
    }
    return g;
  }

  function resto(datos, nEc) {
    var g = generador(nEc);
    var r = datos.concat(new Array(nEc).fill(0));
    for (var i = 0; i < datos.length; i++) {
      var c = r[i];
      if (c !== 0) for (var j = 0; j < g.length; j++) r[i + j] ^= mul(g[j], c);
    }
    return r.slice(datos.length);
  }

  function utf8(texto) {
    var s = unescape(encodeURIComponent(texto)), out = [];
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }

  function codewords(bytes, version) {
    var t = TABLA[version], nEc = t[0], bloques = t[1], porBloque = t[2];
    var capacidad = bloques * porBloque;
    var bits = [];
    function poner(v, n) { for (var i = n - 1; i >= 0; i--) bits.push((v >> i) & 1); }
    poner(4, 4); poner(bytes.length, 8);
    for (var i = 0; i < bytes.length; i++) poner(bytes[i], 8);
    poner(0, Math.min(4, capacidad * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    var datos = [];
    for (i = 0; i < bits.length; i += 8) {
      var b = 0; for (var k = 0; k < 8; k++) b = (b << 1) | bits[i + k];
      datos.push(b);
    }
    for (var pad = 0; datos.length < capacidad; pad++) datos.push(pad % 2 ? 0x11 : 0xec);
    var dBloques = [], eBloques = [];
    for (i = 0; i < bloques; i++) {
      var d = datos.slice(i * porBloque, (i + 1) * porBloque);
      dBloques.push(d); eBloques.push(resto(d, nEc));
    }
    var res = [];
    for (i = 0; i < porBloque; i++) for (var j = 0; j < bloques; j++) res.push(dBloques[j][i]);
    for (i = 0; i < nEc; i++) for (j = 0; j < bloques; j++) res.push(eBloques[j][i]);
    return res;
  }

  function nuevaMatriz(n) {
    var m = [], r = [];
    for (var i = 0; i < n; i++) { m.push(new Array(n).fill(0)); r.push(new Array(n).fill(false)); }
    return { m: m, reservado: r, n: n };
  }

  function poner(q, x, y, v) { q.m[y][x] = v ? 1 : 0; q.reservado[y][x] = true; }

  function buscador(q, cx, cy) {
    for (var dy = -1; dy <= 7; dy++) for (var dx = -1; dx <= 7; dx++) {
      var x = cx + dx, y = cy + dy;
      if (x < 0 || y < 0 || x >= q.n || y >= q.n) continue;
      var en = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
      var oscuro = en && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
      poner(q, x, y, oscuro);
    }
  }

  function funciones(q, version) {
    var n = q.n, i, j;
    buscador(q, 0, 0); buscador(q, n - 7, 0); buscador(q, 0, n - 7);
    for (i = 8; i < n - 8; i++) { poner(q, i, 6, i % 2 === 0); poner(q, 6, i, i % 2 === 0); }
    var pos = ALINEACION[version];
    for (i = 0; i < pos.length; i++) for (j = 0; j < pos.length; j++) {
      var cx = pos[i], cy = pos[j];
      if (q.reservado[cy][cx]) continue; // coincide con un buscador
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) {
        var d = Math.max(Math.abs(dx), Math.abs(dy));
        poner(q, cx + dx, cy + dy, d !== 1);
      }
    }
    // zonas de formato (se rellenan después)
    for (i = 0; i < 9; i++) { q.reservado[8][i] = true; q.reservado[i][8] = true; }
    for (i = 0; i < 8; i++) { q.reservado[8][n - 1 - i] = true; q.reservado[n - 1 - i][8] = true; }
    poner(q, 8, n - 8, true); // módulo oscuro
  }

  function colocarDatos(q, cw) {
    var bits = [];
    cw.forEach(function (b) { for (var i = 7; i >= 0; i--) bits.push((b >> i) & 1); });
    var n = q.n, k = 0, arriba = true;
    for (var x = n - 1; x > 0; x -= 2) {
      if (x === 6) x--;
      for (var f = 0; f < n; f++) {
        var y = arriba ? n - 1 - f : f;
        for (var c = 0; c < 2; c++) {
          var xx = x - c;
          if (q.reservado[y][xx]) continue;
          q.m[y][xx] = k < bits.length ? bits[k++] : 0;
        }
      }
      arriba = !arriba;
    }
  }

  var MASCARAS = [
    function (x, y) { return (x + y) % 2 === 0; },
    function (x, y) { return y % 2 === 0; },
    function (x, y) { return x % 3 === 0; },
    function (x, y) { return (x + y) % 3 === 0; },
    function (x, y) { return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0; },
    function (x, y) { return ((x * y) % 2) + ((x * y) % 3) === 0; },
    function (x, y) { return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0; },
    function (x, y) { return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0; }
  ];

  function aplicarMascara(q, id) {
    var res = q.m.map(function (f) { return f.slice(); });
    for (var y = 0; y < q.n; y++) for (var x = 0; x < q.n; x++)
      if (!q.reservado[y][x] && MASCARAS[id](x, y)) res[y][x] ^= 1;
    return res;
  }

  function formato(m, n, mascara) {
    // nivel M = 00; BCH(15,5) con generador 0x537 y máscara 0x5412
    var datos = (0 << 3) | mascara, r = datos << 10;
    for (var i = 14; i >= 10; i--) if ((r >> i) & 1) r ^= 0x537 << (i - 10);
    var bits = ((datos << 10) | r) ^ 0x5412;
    function bit(i) { return (bits >> i) & 1; }
    var i2;
    for (i2 = 0; i2 <= 5; i2++) m[i2][8] = bit(i2);
    m[7][8] = bit(6); m[8][8] = bit(7); m[8][7] = bit(8);
    for (i2 = 9; i2 < 15; i2++) m[8][14 - i2] = bit(i2);
    for (i2 = 0; i2 < 8; i2++) m[8][n - 1 - i2] = bit(i2);
    for (i2 = 8; i2 < 15; i2++) m[n - 15 + i2][8] = bit(i2);
    m[n - 8][8] = 1;
  }

  function penalizacion(m, n) {
    var p = 0, x, y, i;
    function racha(get) {
      for (var a = 0; a < n; a++) {
        var run = 1;
        for (var b = 1; b < n; b++) {
          if (get(a, b) === get(a, b - 1)) { run++; if (b === n - 1 && run >= 5) p += run - 2; }
          else { if (run >= 5) p += run - 2; run = 1; }
        }
      }
    }
    racha(function (a, b) { return m[a][b]; });
    racha(function (a, b) { return m[b][a]; });
    for (y = 0; y < n - 1; y++) for (x = 0; x < n - 1; x++) {
      var v = m[y][x];
      if (v === m[y][x + 1] && v === m[y + 1][x] && v === m[y + 1][x + 1]) p += 3;
    }
    var pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], pat2 = pat.slice().reverse();
    function coincide(get, a, b, pt) {
      for (var k = 0; k < 11; k++) if (get(a, b + k) !== pt[k]) return false;
      return true;
    }
    for (y = 0; y < n; y++) for (x = 0; x <= n - 11; x++) {
      if (coincide(function (a, b) { return m[a][b]; }, y, x, pat)) p += 40;
      if (coincide(function (a, b) { return m[a][b]; }, y, x, pat2)) p += 40;
      if (coincide(function (a, b) { return m[b][a]; }, y, x, pat)) p += 40;
      if (coincide(function (a, b) { return m[b][a]; }, y, x, pat2)) p += 40;
    }
    var oscuros = 0;
    for (y = 0; y < n; y++) for (x = 0; x < n; x++) oscuros += m[y][x];
    p += Math.floor(Math.abs(oscuros * 100 / (n * n) - 50) / 5) * 10;
    return p;
  }

  function matriz(texto) {
    var bytes = utf8(String(texto));
    var version = 0;
    for (var v = 1; v <= 6; v++) if (bytes.length <= TABLA[v][1] * TABLA[v][2] - 2) { version = v; break; }
    if (!version) throw new Error("Texto demasiado largo para el QR");
    var n = 17 + 4 * version, q = nuevaMatriz(n);
    funciones(q, version);
    colocarDatos(q, codewords(bytes, version));
    var mejor = null, mejorP = Infinity;
    for (var id = 0; id < 8; id++) {
      var m = aplicarMascara(q, id);
      formato(m, n, id);
      var p = penalizacion(m, n);
      if (p < mejorP) { mejorP = p; mejor = m; }
    }
    return mejor;
  }

  function svg(texto, opts) {
    opts = opts || {};
    var m = matriz(texto), n = m.length, margen = opts.margen == null ? 4 : opts.margen;
    var t = n + margen * 2, d = "";
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++)
      if (m[y][x]) d += "M" + (x + margen) + " " + (y + margen) + "h1v1h-1z";
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + t + " " + t + '" width="' + (opts.modulo ? t * opts.modulo : 224) +
      '" height="' + (opts.modulo ? t * opts.modulo : 224) + '" shape-rendering="crispEdges" role="img" aria-label="Código QR de la llave">' +
      '<rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#000"/></svg>';
  }

  var API = { svg: svg, matriz: matriz };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.QRLlave = API;
})(typeof window !== "undefined" ? window : globalThis);
