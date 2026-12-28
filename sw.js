/* Sila – Service Worker: hält alle Dateien für den Offline-Betrieb vor. */
var CACHE = 'sila-v0.10.0';
var FLAGS = ['gb', 'us', 'de', 'at', 'ch', 'pk', 'in', 'bd', 'id', 'tr', 'ir', 'ng', 'ne', 'sn', 'ml', 'fr'];
var LANGS = ['ar', 'ur', 'id', 'tr', 'bn', 'fa', 'ha', 'fr'];
var FILES = ['./', 'index.html', 'styles.css', 'content.js', 'app.js', 'vendor/qrcode.js', 'manifest.webmanifest', 'icon.svg']
  .concat(LANGS.map(function (c) { return 'lang/' + c + '.js'; }))
  .concat(FLAGS.map(function (c) { return 'vendor/flags/' + c + '.svg'; }))
  .concat(['vendor/fonts/fonts.css'])
  .concat([300, 400, 600, 700].reduce(function (a, w) {
    return a.concat(['arabic', 'latin', 'latin-ext'].map(function (s) { return 'vendor/fonts/plex-arabic-' + w + '-' + s + '.woff2'; }));
  }, []));

// Entwicklung am eigenen Rechner (localhost, 127.0.0.1): erst Netz, damit jede Änderung sofort zu sehen ist.
// Überall sonst läuft die App aus dem Speicher. Zum Prüfen des Betriebs am eigenen Rechner: http://prod.localhost:PORT/
var DEV = /^(localhost|127[.]0[.]0[.]1|[\[]::1[\]])$/.test(self.location.hostname || '');

// Einrichten: alle Dateien dieser Fassung in einen eigenen Speicher. „reload" holt jede Datei frisch vom Server
// statt aus dem Zwischenspeicher des Browsers. addAll gilt ganz oder gar nicht: Der Speicher einer Fassung ist
// deshalb immer vollständig und nie aus zwei Fassungen gemischt. Scheitert eine Datei, bleibt die alte Fassung.
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // Der Zusatz „?v=Fassung" macht jede Adresse je Fassung einmalig: Auch ein Zwischenspeicher im Netz (das
    // Verteilnetz des Anbieters) kann dann keine ältere Kopie einer einzelnen Datei ausliefern. Beim Beantworten der
    // Anfragen zählt der Zusatz nicht (ignoreSearch).
    return c.addAll(FILES.map(function (f) { return new Request(f + '?v=' + CACHE, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

// Übernehmen: Speicher älterer Fassungen löschen und offene Seiten übernehmen. Die Seite merkt das
// (controllerchange in app.js) und lädt auf der Startseite einmal neu, nie mitten in einem Fall.
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

var WAIT_MS = 3000;
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  if (!DEV) {
    // Betrieb: immer aus dem Speicher der eigenen Fassung, ohne auf das Netz zu warten. Die App startet so auch bei
    // schlechtem oder hängendem Netz sofort. Nur was im Speicher fehlt, kommt aus dem Netz.
    e.respondWith(caches.open(CACHE).then(function (c) { return c.match(e.request, { ignoreSearch: true }); })
      .then(function (hit) { return hit || fetch(e.request); }));
    return;
  }
  // Entwicklung: erst Netz („no-cache" fragt beim Server nach, statt eine ältere Kopie des Browsers zu nehmen) und
  // den Speicher auffrischen. Ohne Netz aus dem Speicher. Hängt das Netz, höchstens WAIT_MS warten.
  var net = fetch(e.request, { cache: 'no-cache' }).then(function (resp) {
    if (resp && resp.ok) {
      var copy = resp.clone();
      var key = new URL(e.request.url);
      key.search = '';
      return caches.open(CACHE).then(function (c) { return c.put(key.toString(), copy); }).then(function () { return resp; });
    }
    return resp;
  });
  if (e.waitUntil) e.waitUntil(net.then(function () {}, function () {}));   // eine späte Antwort darf den Speicher noch auffrischen
  e.respondWith(new Promise(function (resolve) {
    var done = false;
    function give(resp) { if (!done) { done = true; resolve(resp); } }
    function stored() { return caches.match(e.request, { ignoreSearch: true }); }
    var timer = setTimeout(function () {
      stored().then(function (hit) { if (hit) give(hit); });   // nichts im Speicher: weiter auf das Netz warten
    }, WAIT_MS);
    net.then(function (resp) { clearTimeout(timer); give(resp); }, function () { clearTimeout(timer); stored().then(give); });
  }));
});
