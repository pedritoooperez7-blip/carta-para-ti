// Se abre a las 12 de la noche del 31 de diciembre de 2026, hora de Cuba.
// Eso es el instante en que el reloj de La Habana marca las 00:00 del 1 de enero.
(function () {
  function medianocheCuba(anio, mes, dia) {
    var objetivo = Date.UTC(anio, mes - 1, dia, 0, 0, 0);
    var fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Havana",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    var t = objetivo;
    for (var i = 0; i < 6; i++) {
      var map = {};
      fmt.formatToParts(new Date(t)).forEach(function (p) { map[p.type] = p.value; });
      var visto = Date.UTC(+map.year, +map.month - 1, +map.day, +map.hour, +map.minute, +map.second);
      var delta = objetivo - visto;
      if (delta === 0) return t;
      t += delta;
    }
    return t;
  }

  window.APERTURA_EN = medianocheCuba(2027, 1, 1);

  if (Date.now() >= window.APERTURA_EN) {
    document.documentElement.classList.add("abierta");
  }
})();
