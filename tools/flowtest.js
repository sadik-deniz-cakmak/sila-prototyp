/*
 * Sila – automatischer Test ohne Browser.
 * Lädt qrcode.js, die Sprachdateien, content.js und app.js in eine Node-VM mit einer kleinen
 * DOM-Attrappe, spielt vollständige Fälle in allen Betriebsarten durch und prüft die Inhalte.
 *
 * Aufruf im Ordner 05_prototyp:
 *   node tools/flowtest.js            Ablauf und Inhalte
 *   node tools/flowtest.js --strict   zusätzlich: alle Sprachdateien vollständig, Arabisch für das Personal
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { performance } = require('perf_hooks');

const root = path.join(__dirname, '..');
const STRICT = process.argv.includes('--strict');
let failures = 0;
let checks = 0;
function ok(cond, msg) {
  checks++;
  if (!cond) { failures++; console.log('FEHLER: ' + msg); }
}
const LANG_FILES = fs.readdirSync(path.join(root, 'lang')).filter(f => /^[a-z]{2}\.js$/.test(f)).sort();

// sofort(v): eine Zusage, die sofort eingelöst ist, damit der Test ohne Warten auskommt
function sofort(v) { return { then(f) { const r = f ? f(v) : v; return r && typeof r.then === 'function' ? r : sofort(r); } }; }

// ---------- DOM-Attrappe ----------
function boot(opts) {
  opts = opts || {};
  const ctx = { scanText: '', store: opts.store || {}, session: opts.session || {}, win: {}, doc: {}, swl: {}, timers: [] };
  if (opts.voices) opts.speech = { getVoices: () => opts.voices.map(l => (typeof l === 'string' ? { lang: l } : l)), cancel() {}, speak(u) { ctx.utter = u; ctx.spoken = (ctx.spoken || 0) + 1; (ctx.said = ctx.said || []).push(u && u.text); (ctx.usedVoices = ctx.usedVoices || []).push(u && u.voice ? u.voice.name || u.voice.lang : null); } };
  const appEl = {
    innerHTML: '', listeners: {},
    addEventListener(t, f) { this.listeners[t] = f; },
    querySelector(sel) { return sel.indexOf('scanText') >= 0 ? { value: ctx.scanText } : null; }
  };
  const sandbox = {
    console, performance, URLSearchParams, Intl,
    location: { search: opts.search || '', protocol: opts.protocol || 'file:', origin: 'null', pathname: '/index.html', reload() { ctx.reloads = (ctx.reloads || 0) + 1; } },
    // opts.wake: Gerät, das den Bildschirm wach halten kann (Antwort sofort, damit der Test ohne Warten auskommt)
    // opts.sw: Browser mit Offline-Speicher; controller sagt, ob beim Laden schon eine Fassung die Seite bedient
    // opts.lang: Sprache des Browsers (Voreinstellung Deutsch, weil die meisten Prüfungen deutsche Texte erwarten)
    navigator: Object.assign({ language: opts.lang || 'de-DE' },
      opts.wake ? { wakeLock: { request() { ctx.wakeReq = (ctx.wakeReq || 0) + 1; const lock = { release() { ctx.wakeRel = (ctx.wakeRel || 0) + 1; } }; return { then(yes) { yes(lock); } }; } } } : {},
      // opts.clipboard: Browser mit Zwischenablage; der kopierte Text landet in ctx.clip
      opts.clipboard ? { clipboard: { writeText(t) { ctx.clip = t; return sofort(); } } } : {},
      // opts.camera: Gerät mit Kamera-Lesen; 'denied' = die Kamera wird nicht freigegeben
      opts.camera ? { mediaDevices: { getUserMedia: () => ({ then() { return { catch(f) { if (opts.camera === 'denied') f(new Error('NotAllowedError')); } }; } }) } } : {},
      opts.sw ? { serviceWorker: { controller: opts.sw.controller ? {} : null, register: () => new Promise(() => {}), addEventListener(t, f) { ctx.swl[t] = f; } } } : {}),
    // Verlauf des Browsers: zählt nur, wie oft die App einen Eintrag anlegt (opts.history === false: Browser ohne Verlauf)
    history: opts.history === false ? undefined : { pushState() { ctx.pushed = (ctx.pushed || 0) + 1; } },
    localStorage: { getItem: k => (k in ctx.store ? ctx.store[k] : null), setItem: (k, v) => { ctx.store[k] = String(v); } },
    sessionStorage: { getItem: k => (k in ctx.session ? ctx.session[k] : null), setItem: (k, v) => { ctx.session[k] = String(v); }, removeItem: k => { delete ctx.session[k]; } },
    document: { getElementById: id => (id === 'app' ? appEl : id === 'scan-video' && opts.camera ? {} : null), documentElement: {}, visibilityState: 'visible', addEventListener(t, f) { ctx.doc[t] = f; } },
    scrollTo() {},
    innerWidth: 1024, innerHeight: 768,
    addEventListener(t, f) { ctx.win[t] = f; },   // Ereignisse des Fensters (z. B. „storage" aus einem anderen Fenster)
    print() { ctx.printed = (ctx.printed || 0) + 1; },
    // ohne opts.timers läuft jeder Zeitgeber sofort (simulierte Dolmetsch-Verbindung sofort „verbunden");
    // mit opts.timers wartet er, bis der Test ctx.runTimers() ruft
    setTimeout: opts.timers ? (fn => { ctx.timers.push(fn); return ctx.timers.length; }) : (fn => { fn(); return 0; }),
    clearTimeout: id => { if (id) ctx.timers[id - 1] = null; },
    setInterval: () => 0, clearInterval() {}
  };
  // opts.caches: Zahl der Dateien im Offline-Speicher dieser Fassung (0 = Speicher nicht eingerichtet)
  if (opts.caches !== undefined) sandbox.caches = { has: () => sofort(opts.caches > 0), open: () => sofort({ keys: () => sofort(new Array(opts.caches)) }) };
  if (opts.camera) sandbox.BarcodeDetector = function () {};
  // opts.audio: Gerät, das Aufnahmen abspielen kann; 'fail' = das Abspielen scheitert. ctx.clips sind die gestarteten Aufnahmen.
  if (opts.audio) {
    ctx.clips = [];
    sandbox.Audio = function (src) {
      const a = this;
      a.src = src;
      a.play = () => { ctx.clips.push(a); return opts.audio === 'fail' ? { then(yes, no) { if (no) no(new Error('NotSupportedError')); } } : undefined; };
      a.pause = () => { a.paused = true; };
    };
  }
  // Vorlesen gibt es in der Attrappe nur, wenn der Test Stimmen vorgibt (opts.voices)
  if (opts.speech) { sandbox.speechSynthesis = opts.speech; sandbox.SpeechSynthesisUtterance = function (t) { this.text = t; }; }
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  const files = ['vendor/qrcode.js']
    .concat(LANG_FILES.filter(f => !(opts.skipLangs || []).includes(f.slice(0, 2))).map(f => 'lang/' + f))
    .concat(['content.js', 'app.js']);
  for (const f of files) vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
  ctx.C = sandbox.SILA;
  ctx.html = () => appEl.innerHTML;
  ctx.listeners = appEl.listeners;
  // advance: die Uhr der App um ms Millisekunden vorstellen (für die Sperrzeit gegen Doppeltippen)
  ctx.advance = ms => vm.runInContext('(function (d) { var n = Date.now; Date.now = function () { return n() + d; }; })(' + Number(ms) + ')', sandbox);
  // raw: Ereignis ohne Prüfung auslösen (für Eingaben, die es auf der Seite gar nicht gibt)
  ctx.raw = (act, val) => appEl.listeners.click({ target: { closest: () => ({ disabled: false, getAttribute: k => (k === 'data-act' ? act : val === undefined ? null : String(val)) }) } });
  // click: wie im Browser nur, wenn der Knopf auf der Seite steht und nicht gesperrt ist
  ctx.click = (act, val) => {
    const h = appEl.innerHTML;
    const at = h.indexOf(`data-act="${act}"` + (val === undefined ? '' : ` data-val="${val}"`));
    ok(at >= 0, `Klick auf etwas, das nicht auf der Seite steht: ${act}${val === undefined ? '' : ' ' + val}`);
    if (at < 0 || /\sdisabled(\s|>|$)/.test(h.slice(at, h.indexOf('>', at) + 1))) return;
    ctx.raw(act, val);
  };
  ctx.runTimers = () => { const t = ctx.timers.slice(); ctx.timers.forEach((f, i) => { ctx.timers[i] = null; }); t.forEach(f => f && f()); };
  ctx.sandbox = sandbox;
  // fire: Ereignis am Fenster auslösen, wie es der Browser täte
  ctx.fire = (t, e) => { ok(typeof ctx.win[t] === 'function', 'kein Empfänger für das Fenster-Ereignis ' + t); if (ctx.win[t]) ctx.win[t](e); };
  ctx.type = (attr, key, value) => appEl.listeners.input({ target: { value: String(value), getAttribute: k => (k === attr ? key : null) } });
  ctx.has = (s, msg) => ok(ctx.html().includes(s), msg + ` (erwartet: „${s}")`);
  ctx.hasNot = (s, msg) => ok(!ctx.html().includes(s), msg + ` (unerwartet: „${s}")`);
  return ctx;
}
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function qrData(html) {
  const json = (html.match(/<pre id="qr-json"[^>]*>([^<]*)<\/pre>/) || [])[1] || '';
  const decoded = json.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  try { return { data: JSON.parse(decoded), text: decoded }; } catch (e) { ok(false, 'QR-Inhalt ist kein JSON: ' + e.message); return { data: null, text: decoded }; }
}

const A = boot();
const C = A.C;
const { click, type, has, hasNot, html } = A;
const store = A.store;

// ---------- 1. Inhaltsprüfung ----------
const src = ['en', 'de'];
for (const [dictName, dict] of [['P', C.P], ['S', C.S]]) {
  for (const id of Object.keys(dict)) {
    for (const l of src) ok(typeof dict[id][l] === 'string' && dict[id][l].length > 0, `${dictName}.${id} ohne Text für ${l}`);
  }
}
const label = id => C.S[id] || C.P[id];
for (const [qid, q] of Object.entries(C.Q)) {
  ok(C.P[q.text], `Frage ${qid}: Text ${q.text} fehlt`);
  ok(C.S[q.label], `Frage ${qid}: Beschriftung ${q.label} fehlt`);
  if (q.icon) ok(C.ICONS[q.icon], `Frage ${qid}: Piktogramm ${q.icon} fehlt`);
  (q.options || []).forEach(o => ok(label(o), `Frage ${qid}: Option ${o} fehlt`));
  if (q.then) Object.values(q.then).flat().forEach(id => ok(C.Q[id], `Frage ${qid}: Folgefrage ${id} fehlt`));
}
for (const s of C.SYMPTOMS.concat(C.SYMPTOMS2)) {
  ok(C.P[s.id], `Leitsymptom ${s.id} fehlt in P`);
  ok(C.ICONS[s.icon], `Leitsymptom ${s.id}: Piktogramm ${s.icon} fehlt`);
  s.follow.forEach(id => ok(C.Q[id], `Leitsymptom ${s.id}: Frage ${id} fehlt`));
}
C.SAFETY.forEach(id => ok(C.Q[id], `Sicherheitsfrage ${id} fehlt`));
// Rückbestätigung: Allergie, Medikamente, Vorerkrankungen, Schwangerschaft ja; Fasten und letzte Mahlzeit seit v0.7.0 nein
['allergy', 'allergy_what', 'meds', 'meds_what', 'cond', 'preg'].forEach(id => ok(C.Q[id].safety === true, `Rückbestätigung fehlt bei ${id}`));
['fasting', 'meal', 'meds_list', 'age'].forEach(id => ok(!C.Q[id].safety, `${id} soll ohne Rückbestätigung sein`));
C.PILGRIM.forEach(id => ok(C.Q[id] && C.Q[id].pilgrim, `Pilgerfrage ${id} fehlt oder nicht markiert`));
C.BODY.forEach(r => ok(C.P[r.id], `Körperregion ${r.id} fehlt`));
for (const profile of Object.keys(C.TALK)) {
  for (const cat of C.TALK[profile]) {
    ok(C.S[cat.label], `Gespräch ${profile}/${cat.id}: Beschriftung ${cat.label} fehlt`);
    ok(C.ICONS[cat.icon], `Gespräch ${profile}/${cat.id}: Piktogramm ${cat.icon} fehlt`);
    ok(cat.items.length >= 3, `Gespräch ${profile}/${cat.id}: zu wenige Sätze`);
    for (const item of cat.items) {
      ok(C.P[item.p], `Gespräch ${profile}/${cat.id}: Satz ${item.p} fehlt in P`);
      ok(['say', 'yn', 'body', 'scale'].includes(item.k), `Gespräch ${profile}/${cat.id}: Art ${item.k} unbekannt`);
      if (item.safety) ok(item.k === 'yn', `Gespräch ${profile}/${cat.id}: Sicherheitsfrage ${item.p} muss Ja/Nein sein`);
    }
  }
}
// Grundsatz: keine Triage-Kategorien oder Diagnosen in den Patientenphrasen
const forbidden = /\b(triage level|category [1-5]|kategorie [1-5]|diagnos)/i;
Object.entries(C.P).forEach(([id, t]) => src.forEach(l => ok(!forbidden.test(t[l]), `P.${id} enthält Triage-/Diagnosebegriff`)));
// Jeder feste Schlüssel, den app.js benutzt, muss es geben; Piktogramme ebenso
const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
for (const m of appSrc.matchAll(/\b(?:S|ts)\('([a-z0-9_]+)'\s*[,)]/g)) ok(C.S[m[1]] || C.P[m[1]], `app.js nutzt S('${m[1]}'), den es nicht gibt`);
for (const m of appSrc.matchAll(/\b(?:P|tp)\('([a-z0-9_]+)'\s*[,)]/g)) ok(C.P[m[1]], `app.js nutzt P('${m[1]}'), den es nicht gibt`);
for (const m of appSrc.matchAll(/look\(C\.(S|P), '([a-z0-9_]+)'/g)) ok(C[m[1]][m[2]], `app.js nutzt look(C.${m[1]}, '${m[2]}'), den es nicht gibt`);
for (const m of appSrc.matchAll(/\b(?:ic|tic)\('([a-z]+)'/g)) ok(C.ICONS[m[1]], `app.js nutzt Piktogramm '${m[1]}', das es nicht gibt`);
// S-Schlüssel, die nirgends vorkommen (weder fest noch über zusammengesetzte Namen), sind Ballast für die Übersetzung
const dynamic = /^(mode_|row_|ab_|st_|sum_mode_|persist_)/;
Object.keys(C.S).forEach(k => {
  const viaData = Object.values(C.Q).some(q => q.label === k) || Object.values(C.TALK).flat().some(c => c.label === k);
  ok(appSrc.includes("'" + k + "'") || dynamic.test(k) || viaData, `S.${k} wird in app.js nicht benutzt`);
});

// ---------- 2. Startseite ----------
has('Verständigung in jeder Sprache.', 'Startseite');
has('Die Person antwortet selbst', 'Startseite: Selbstauskunft');
has('Das Personal führt das Gespräch', 'Startseite: Gespräch');
has('Satzbuch für Freiwillige', 'Startseite: Helfer im Feld');
has('data-act="staffLang" data-val="ar"', 'Startseite: Arabisch als Sprache des Personals wählbar');
has('Noch keine Fälle.', 'Startseite: Zähler leer');
ok(/\d{4}/.test(html()) && html().includes(' · '), 'Startseite: Datum mit zweitem Kalender');

// ---------- 3. Selbstauskunft, vollständiger Fall (Frau, Englisch) ----------
click('new-self');
has('class="langwords"', 'Sprachwahl');
has('اردو', 'Sprachwahl zeigt Urdu in eigener Schrift');
C.LANGS.forEach(l => has(`data-act="say" data-val="lang:${l.code}"`, `Lautsprecher für ${l.code}`));
const flagCount = (html().match(/class="flag"/g) || []).length;
const flagExpected = C.LANGS.reduce((n, l) => n + l.flags.length, 0);
ok(flagCount === flagExpected, `Flaggen auf der Sprachwahl: ${flagCount}, erwartet ${flagExpected}`);
ok(C.LANGS.find(l => l.code === 'ar').flags.length === 0, 'Arabisch ohne Flagge');
ok(!C.LANGS.some(l => l.flags.includes('af')), 'keine Afghanistan-Flagge ohne Entscheidung');
C.LANGS.forEach(l => l.flags.forEach(c => ok(fs.existsSync(path.join(root, 'vendor/flags', c + '.svg')), `Flaggendatei ${c}.svg fehlt`)));
ok(C.LANGS[0].code === 'ur', 'Urdu steht in der Sprachwahl vorn');
click('say', 'lang:ur');
has('class="langwords"', 'Lautsprecher auf der Sprachwahl wechselt die Seite nicht');
click('lang', 'en');
has('Your language: English. Is that right?', 'Sprachbestätigung');
click('langconfirm', 'yes');
has('Before we start', 'Einwilligung');
has('This tablet asks you short questions', 'Einwilligung: Text für das Tablet der Klinik');
click('human');
has('Please give the tablet back to the staff.', 'Mensch anfordern (Patientenseite): bittet, das Gerät dem Personal zu geben');
hasNot('The staff has been told', 'Mensch anfordern: verspricht nicht, das Personal sei schon informiert');
has('Die Person möchte mit einem Menschen sprechen', 'Mensch anfordern (Hinweis Personal)');
has('Sprache: Englisch (⁨English⁩).', 'Mensch anfordern nennt die Sprache');
has('Video-Dolmetschung für Englisch (⁨English⁩) rufen (simuliert)', 'Knopf Video-Dolmetschung');
click('interp');
has('Verbunden (simuliert)', 'Video-Dolmetschung simuliert verbunden');
click('resume');
has('Before we start', 'zurück zur Einwilligung');
click('consent', 'yes');
has('Are you a woman or a man?', 'Frage nach Frau oder Mann');
click('sex', 'f');
has('What is your main problem?', 'Leitsymptom nach der Angabe zum Geschlecht');
has('Ask for a woman', 'Frau: Knopf „Eine Frau anfordern" oben');
has('Cough or sore throat', 'Leitsymptom Husten oder Halsschmerzen');
// Lautsprecher-Knöpfe: einer je Kachel plus einer neben der Frage; Antippen wählt nichts aus
const sayCount = (html().match(/data-act="say"/g) || []).length;
ok(sayCount === C.SYMPTOMS.length + 1, `Lautsprecher auf der Leitsymptom-Seite: ${sayCount}, erwartet ${C.SYMPTOMS.length + 1}`);
click('say', 'sym_heat');
click('say', '@screen');
has('What is your main problem?', 'Lautsprecher wechselt die Seite nicht');
ok(!html().includes('aria-pressed="true"'), 'Lautsprecher wählt keine Kachel aus');
click('sym', 'sym_chest');
click('sym', 'sym_heat');
click('sym-done');
const steps = [
  ['When did it start?', 'ans', 'on_today'],
  ['How strong is the pain?', 'ans', 7],
  ['Does the pain go to the arm', 'ans', 'no'],
  ['Is it hard to breathe?', 'ans', 'yes'],
  ['Are you sweating a lot?', 'ans', 'yes'],
  ['Were you in the sun for a long time today?', 'ans', 'yes'],
  ['Do you have a headache?', 'ans', 'yes'],
  ['Do you feel sick, as if you have to vomit?', 'ans', 'no'],
  ['Did you faint?', 'ans', 'no'],
  ['Do you feel very weak?', 'ans', 'yes'],
  ['Can you drink water?', 'ans', 'yes'],
  ['How old are you?', 'ans', 'age_65'],
  ['Are you allergic to anything?', 'ans', 'yes'],
  ['You answered: Yes. Is that right?', 'confirm', 'yes'],
  ['What are you allergic to?', 'sel', 'al_med'],
  [null, 'sel-done'],
  ['You answered: Medicine. Is that right?', 'confirm', 'yes'],
  ['Do you take medicine every day?', 'ans', 'no'],
  ['You answered: No. Is that right?', 'confirm', 'no'],
  ['Do you take medicine every day?', 'ans', 'yes'],
  [null, 'confirm', 'yes'],
  ['Which medicine?', 'sel', 'md_heart'],
  [null, 'sel-done'],
  [null, 'confirm', 'yes'],
  ['Do you have a list of your medicines with you?', 'ans', 'no'],
  ['Do you have one of these illnesses?', 'sel', 'cd_bp'],
  [null, 'sel', 'cd_none'],
  [null, 'sel-done'],
  ['You answered: None of these. Is that right?', 'confirm', 'yes'],
  ['Could you be pregnant?', 'ans', 'unknown'],
  [null, 'confirm', 'no'],
  ['Could you be pregnant?', 'ans', 'unknown'],
  [null, 'confirm', 'no'],
  ['Are you fasting today?', 'ans', 'yes'],
  ['When did you last eat?', 'ans', 'ml_2'],
  ['Are you here with a group?', 'ans', 'yes'],
  ['If you have a pilgrim card or a wristband', 'info-ok']
];
steps.forEach(([expect, act, val], i) => {
  if (expect) has(expect, `Schritt ${i + 1}`);
  ok(html().includes('data-val="@screen"'), `Schritt ${i + 1}: Lautsprecher neben der Frage`);
  ok(html().includes('data-act="back"'), `Schritt ${i + 1}: Zurück-Knopf`);
  ok(html().includes('class="prog"'), `Schritt ${i + 1}: Fortschrittsanzeige`);
  click(act, val);
});
has('Thank you. The staff will now look at your answers.', 'Abschluss Patientenseite');
has('Gespräch beginnen', 'Abschluss: Gespräch im selben Fall möglich (noch keins geführt: „beginnen")');
hasNot('Gespräch fortsetzen', 'Abschluss: ohne bisheriges Gespräch steht nicht „fortsetzen" da');
click('go', 'vitals');
has('Es fehlen Pflichtwerte', 'Vitalzeichen-Erinnerung');
has('Sila schlägt keine Triage-Kategorie vor', 'Hinweis keine Kategorie (Vitalzeichen)');
type('data-vital', 'temp', '38.9');
type('data-vital', 'pulse', '112');
type('data-vital', 'sys', '135');
type('data-vital', 'spo2', '95');
has('data-act="companion-staff"', 'Begleitperson trägt das Personal bei den Vitalzeichen ein');
click('companion-staff', 'no');
click('to-summary');
const sum = html();
has('Übergabe', 'Übergabe');
has('Englisch (⁨English⁩)', 'Sprache in der Übergabe');
has('Erfasst über</dt><dd>Selbstauskunft', 'Betriebsart in der Übergabe');
has('Geschlecht (Angabe der Person)</dt><dd>Frau', 'Geschlecht in der Übergabe');
has('Schmerz oder Druck in der Brust, Zu viel Hitze oder Sonne', 'Leitsymptome in der Übergabe');
has('7 / 10', 'Schmerzwert');
has('Heute lange in der Sonne</dt><dd>Ja', 'Hitzefrage in der Übergabe');
has('Medikamente <span class="okmark">✓ von der Person bestätigt', 'Allergie bestätigt');
has('Mittel für Herz oder Blutdruck', 'Medikamentenart');
has('Keine davon', 'exklusive Option ersetzt andere');
ok(!sum.includes('Bluthochdruck <span'), 'Bluthochdruck wurde durch „Keine davon" ersetzt');
has('NICHT bestätigt, mit Dolmetscher klären', 'zweimal nicht bestätigt');
// Kasten „Noch zu klären": nur Offenes der Verständigung, keine klinische Wertung
has('<div class="openbox"><strong>Noch zu klären</strong>', 'Übergabe: Kasten für offene Punkte');
has('<li>Mögliche Schwangerschaft: NICHT bestätigt, mit Dolmetscher klären</li>', 'offene Punkte: nicht bestätigte Sicherheitsantwort');
ok(!/<li>[^<]*(Temperatur|Puls)/.test(sum.split('class="sum-grid"')[0]), 'offene Punkte: vollständige Pflichtwerte erscheinen nicht');
ok(!/openbox[^]*?(dringend|kritisch|Warnung|urgent|critical)/i.test(sum.split('class="sum-grid"')[0]), 'offene Punkte: keine Wertung der Dringlichkeit');
has('Fastet heute</dt><dd>Ja</dd>', 'Fasten steht im Sicherheitsblock, ohne Vermerk zur Bestätigung');
has('Letzte Mahlzeit</dt><dd>Vor weniger als 2 Stunden</dd>', 'Letzte Mahlzeit ohne Vermerk zur Bestätigung');
has('Medikamentenliste dabei</dt><dd>Nein</dd>', 'Medikamentenliste im Sicherheitsblock');
ok(/class="sum-who">[^<]*65 oder älter/.test(html()), 'Alter im Kopf der Übergabe');
hasNot('Alter</dt><dd>65 oder älter</dd>', 'Alter steht nicht noch einmal unter den Antworten');
has('Starke Schwäche</dt><dd>Ja', 'neue Hitzefrage in der Übergabe');
has('Angaben zur Pilgerreise', 'Abschnitt Pilgerreise');
has('Mit einer Gruppe hier</dt><dd>Ja', 'Gruppe in der Übergabe');
has('Pilgerkarte oder Armband</dt><dd>gebeten, sie dem Personal zu zeigen', 'Hinweis zur Pilgerkarte in der Übergabe');
has('38.9', 'Temperatur');
has('Begleitperson, die übersetzen kann</dt><dd>Nein', 'Begleitperson in der Übergabe');
has('Video-Dolmetschung angefordert bei', 'Dolmetschung in der Übergabe');
has('<svg version="1.1"', 'QR-Code erzeugt');
has('Keine Diagnose und kein Triage-Vorschlag durch das System', 'Hinweis in der Übergabe');
ok(!/Kategorie [1-5]|Triage-Stufe/.test(sum), 'keine Triage-Kategorie vom System');
hasNot('Gespräch (vom Personal geführt)', 'ohne Gespräch kein Gesprächsabschnitt');
let qr = qrData(sum);
if (qr.data) {
  const d = qr.data;
  ok(d.l === 'en' && d.ui === 'en' && d.x === 'f', 'QR: Sprache und Geschlecht');
  ok(d.m.join() === 'self', 'QR: Betriebsart');
  ok(d.a.pain === 7 && d.a.sun === 'yes' && d.a.group === 'yes', 'QR: Antworten');
  ok(d.s.preg[1] === 0, 'QR: Schwangerschaft nicht bestätigt');
  ok(d.a.fasting === 'yes' && d.a.meal === 'ml_2' && !d.s.fasting, 'QR: Fasten und letzte Mahlzeit als einfache Antworten');
  ok(d.a.age === 'age_65', 'QR: Alter');
  ok(d.s.allergy_what[0][0] === 'al_med', 'QR: Allergie');
  ok(d.h === 1, 'QR: eine Anfrage nach einem Menschen');
  ok(d.cp === 'no' && d.i === 1, 'QR: Begleitperson und Dolmetschung');
  ok(!/name/i.test(qr.text), 'QR: keine Namensfelder');
  ok(qr.text.length < 1200, 'QR: Datensatz kompakt (' + qr.text.length + ' Zeichen)');
}
const selfCode = qr.text;
type('data-field', 'triageCat', 'ESI 3 (Personal)');
// Sprache des Personals: dieselbe Übergabe auf Englisch
click('staffLang', 'en');
has('Handover', 'Übergabe auf Englisch');
has('Fasting today</dt><dd>Yes', 'Übergabe auf Englisch: Inhalte');
click('staffLang', 'de');
// Fall beenden nur mit Rückfrage in der App (kein Browser-Dialog)
click('end');
has('Fall beenden? Alle Antworten auf diesem Gerät werden gelöscht.', 'Rückfrage vor dem Löschen');
click('print');
ok(!A.printed, 'bei offener Rückfrage ist alles andere gesperrt');
click('dlg-no');
has('38.9', 'Abbrechen behält den Fall');
click('end');
click('dlg-yes');
has('Verständigung in jeder Sprache.', 'nach Fallende zurück am Start');
ok(!html().includes('38.9'), 'Falldaten nach Fallende gelöscht');
ok(Object.keys(store).every(k => ['sila.staffLang', 'sila.women', 'sila.tts', 'sila.netvoice', 'sila.stats'].includes(k)), 'Browser-Speicher enthält nur Einstellungen und Zähler: ' + Object.keys(store).join(', '));
let stats = JSON.parse(store['sila.stats']);
ok(stats.n === 1 && stats.lang.en === 1 && stats.mode.self === 1 && stats.human === 1, 'anonymer Zähler nach dem ersten Fall');
ok(Object.keys(stats).sort().join() === 'human,lang,mode,n,since', 'Zähler enthält nur Sprache, Betriebsart und Anfragen');
has('1 Fälle seit', 'Zähler auf der Startseite');

// ---------- 4. Zurück-Knopf nimmt die letzte Antwort zurück ----------
click('new-self');
click('lang', 'de');
click('langconfirm', 'yes');
click('consent', 'yes');
click('sex', 'm');
has('Person anfordern', 'Mann: Knopf „Person anfordern"');
click('sym', 'sym_pain');
click('sym-done');
has('Wo ist es?', 'Körperkarte');
click('back');
has('Was ist Ihr Hauptproblem?', 'Zurück von der ersten Frage führt zur Auswahl');
click('sym-done');
click('sel', 'reg_chest');
click('sel-done');
has('Wann hat es angefangen?', 'Beginn');
click('ans', 'on_today');
has('Wie stark ist der Schmerz?', 'Schmerzskala');
click('back');
has('Wann hat es angefangen?', 'Zurück zeigt die vorige Frage');
click('ans', 'on_long');
click('ans', 4);
has('Wie alt sind Sie?', 'Alter nach den Folgefragen');
click('ans', 'age_50_64');
has('Haben Sie eine Allergie?', 'Sicherheitsfragen');
click('ans', 'yes');
has('Ihre Antwort: Ja. Stimmt das?', 'Rückbestätigung');
click('back');
has('Haben Sie eine Allergie?', 'Zurück aus der Rückbestätigung');
click('ans', 'no');
click('confirm', 'yes');
click('ans', 'no'); click('confirm', 'yes');            // Medikamente
click('sel', 'cd_none'); click('sel-done'); click('confirm', 'yes');   // Vorerkrankungen
hasNot('Könnten Sie schwanger sein?', 'Mann: keine Frage nach Schwangerschaft');
has('Fasten Sie heute?', 'Mann: weiter mit dem Fasten');
click('ans', 'no');
hasNot('Stimmt das?', 'Fasten ohne Rückbestätigung');
click('ans', 'ml_6');
hasNot('Stimmt das?', 'Letzte Mahlzeit ohne Rückbestätigung');
has('Sind Sie mit einer Gruppe hier?', 'Frage nach der Gruppe');
click('ans', 'no');
has('Danke. Das Personal sieht sich jetzt Ihre Antworten an.', 'ohne Gruppe kein Hinweis zur Pilgerkarte');
click('to-summary');
has('Beginn</dt><dd>Vor mehr als 3 Tagen', 'korrigierte Antwort steht in der Übergabe');
has('Allergie</dt><dd>Nein', 'korrigierte Sicherheitsantwort');
has('Geschlecht (Angabe der Person)</dt><dd>Mann', 'Mann in der Übergabe');
hasNot('Mögliche Schwangerschaft', 'Mann: keine Schwangerschaft in der Übergabe');
click('end'); click('dlg-yes');

// ---------- 5. Zweite Bildtafel, automatische Hilfe, Sprechmodus ----------
click('new-self');
click('lang', 'de');
click('langconfirm', 'yes');
click('consent', 'yes');
click('sex', 'skip');
click('sym', 'sym_other');
click('sym-done');
has('Was ist es noch?', 'zweite Bildtafel');
ok((html().match(/data-act="sel"/g) || []).length === C.SYMPTOMS2.length + 1, 'zweite Bildtafel: alle Kacheln plus Weiß nicht');
has('Füße: Blasen, Verbrennung oder Wunden', 'zweite Bildtafel: Füße');
click('sel', 'sym_feet');
click('sel', 'sym_lost');
click('sel', 'sym_other2');
click('sel-done');
has('Wann hat es angefangen?', 'Folgefrage zu den Füßen');
click('ans', 'on_today');
has('Wie stark ist der Schmerz?', 'Schmerzfrage');
click('ans', 3);
has('Können Sie gehen?', 'Füße: Frage nach dem Gehen');
click('ans', 'yes');
has('Blutet es oder ist Eiter da?', 'Füße: Blutung oder Eiter');
click('ans', 'no');
has('Ist es geschwollen?', 'Füße: Schwellung');
click('ans', 'no');
has('Das Personal hilft Ihnen, Ihre Gruppe zu erreichen.', 'Hinweis Gruppe verloren');
click('info-ok');
has('Die Person hat ihre Gruppe verloren', 'automatische Hilfe bei verlorener Gruppe');
click('resume');
// „Noch etwas anderes": Der Sprechmodus ist seit v0.7.1 abgeschaltet, damit kein Ton an den Browser-Anbieter geht
// und die Einwilligung („Es wird nichts aufgenommen") stimmt. Die Seite verweist auf „Person anfordern".
has('Sprechen gibt es für Ihre Sprache noch nicht.', 'ohne Sprechmodus: Hinweis statt Aufforderung zum Sprechen');
hasNot('Bitte sagen Sie in Ihren eigenen Worten', 'ohne Sprechmodus: keine Aufforderung zum Sprechen');
hasNot('data-act="mic"', 'ohne Sprechmodus: kein Mikrofon-Knopf');
hasNot('data-field="freeText"', 'ohne Sprechmodus: kein Textfeld');
hasNot('schickt Ton an den Browser-Anbieter', 'ohne Sprechmodus: kein Hinweis auf Ton an den Browser-Anbieter');
has('class="ans a-next" data-act="human"', 'ohne Sprechmodus: Knopf „Person anfordern"');
// auch ein Ereignis von außen darf den Sprechmodus nicht auslösen
type('data-field', 'freeText', 'Test');
A.raw('mic'); A.raw('free-done');
hasNot('So haben wir Sie verstanden:', 'ohne Sprechmodus: freie Angabe lässt sich nicht von außen auslösen');
click('free-skip');
has('Wie alt sind Sie?', 'nach „Noch etwas anderes" folgt das Alter');
click('ans', 'age_u50');
has('Haben Sie eine Allergie?', 'danach weiter mit den Sicherheitsfragen');
click('ans', 'no'); click('confirm', 'yes');
click('ans', 'no'); click('confirm', 'yes');
click('sel', 'cd_none'); click('sel-done'); click('confirm', 'yes');
has('Könnten Sie schwanger sein?', 'ohne Angabe zum Geschlecht wird nach Schwangerschaft gefragt');
click('staffmenu');
has('Menü für das Personal', 'Menü für das Personal');
has('Zurück zu den Fragen', 'Menü: zurück zu den Fragen');
click('to-summary');
has('Etwas anderes, Füße: Blasen, Verbrennung oder Wunden, Ich habe meine Gruppe verloren, Noch etwas anderes', 'weitere Anliegen als Hauptproblem');
has('· Gruppe verloren', 'Anfrage wegen Gruppe in der Übergabe');
has('Freie Angabe: nicht beschrieben, persönlich klären', 'ohne Sprechmodus: „Noch etwas anderes" steht unter „Noch zu klären"');
hasNot('maschinell übersetzt, ungeprüft', 'ohne Sprechmodus: keine maschinelle Übersetzung in der Übergabe');
has('Dolmetschung</dt><dd>keine', 'keine Dolmetschung angefordert');
has('Geschlecht (Angabe der Person)</dt><dd>–', 'ohne Angabe zum Geschlecht');
// aus der Übergabe zurück in die offene Selbstauskunft
click('staffmenu');
click('talk-self');
has('Könnten Sie schwanger sein?', 'Selbstauskunft lässt sich aus dem Menü fortsetzen');
click('staffmenu'); click('end'); click('dlg-yes');

// ---------- 6. Entwurfssprachen ----------
['tr', 'id', 'ur'].forEach(code => {
  ok(C.LANGS.find(l => l.code === code).draft === true, `${code} als Entwurf markiert`);
  ok(C.P.lang_confirm[code].includes('{lang}') && C.P.confirm_q[code].includes('{answer}'), `Platzhalter in ${code} erhalten`);
});
click('new-self');
click('lang', 'ur');
has(escHtml(C.P.lang_confirm.ur.replace('{lang}', 'اردو')), 'Sprachbestätigung auf Urdu, ohne Zwischenseite für das Personal');
has('dir="rtl" lang="ur"', 'Urdu von rechts nach links');
has('Urdu (⁨اردو⁩): Entwurfsübersetzung von Claude', 'Entwurfshinweis in der Fußzeile');
click('langconfirm', 'yes');
click('consent', 'yes');
click('sex', 'f');
has(escHtml(C.P.q_main.ur_f || C.P.q_main.ur), 'Leitsymptom-Frage auf Urdu');
has(escHtml(C.P.women_btn.ur), 'Urdu: Knopf „Eine Frau anfordern"');
click('sym', 'sym_other');
click('sym-done');
click('sel', 'sym_other2');
click('sel-done');
has(escHtml(C.P.free_no_speech.ur_f || C.P.free_no_speech.ur), 'kein Sprechmodus für Urdu, stattdessen Person anfordern');
click('free-skip');
has(escHtml(C.P.q_age.ur), 'Altersfrage auf Urdu');
click('ans', 'age_u50');
has(escHtml(C.P.q_allergy.ur_f || C.P.q_allergy.ur), 'weiter mit Sicherheitsfrage auf Urdu');
click('staffmenu'); click('end'); click('dlg-yes');
// weibliche Formen: werden genutzt, wenn die Person eine Frau ist, sonst die allgemeine Form
const femKey = Object.keys(C.P).find(k => C.P[k].ur_f && C.Q[Object.keys(C.Q).find(q => C.Q[q].text === k && C.Q[q].type === 'yn' && !C.Q[q].safety)]);
if (femKey) {
  const qid = Object.keys(C.Q).find(q => C.Q[q].text === femKey);
  const sym = C.SYMPTOMS.find(s => s.follow.includes(qid));
  for (const sex of ['f', 'm']) {
    click('new-self'); click('lang', 'ur'); click('langconfirm', 'yes'); click('consent', 'yes'); click('sex', sex);
    click('sym', sym.id); click('sym-done');
    let guard = 0;
    while (!html().includes(escHtml(C.P[femKey].ur_f)) && !html().includes(escHtml(C.P[femKey].ur)) && guard++ < 8) {
      if (html().includes('data-act="sel"')) { click('sel', 'unknown'); click('sel-done'); } else click('ans', 'unknown');
    }
    ok(html().includes(escHtml(sex === 'f' ? C.P[femKey].ur_f : C.P[femKey].ur)), `Urdu ${femKey}: ${sex === 'f' ? 'weibliche' : 'allgemeine'} Form`);
    click('staffmenu'); click('end'); click('dlg-yes');
  }
} else if (STRICT) ok(false, 'Urdu ohne weibliche Formen (Schlüssel mit |f)');

// Türkisch: ohne Schalter auch hier kein Sprechmodus
click('new-self');
click('lang', 'tr');
click('langconfirm', 'yes');
click('consent', 'yes');
click('sex', 'm');
click('sym', 'sym_other');
click('sym-done');
click('sel', 'sym_other2');
click('sel-done');
has(escHtml(C.P.free_no_speech.tr), 'Türkisch: ohne Schalter kein Sprechmodus');
hasNot('data-act="mic"', 'Türkisch: ohne Schalter kein Mikrofon');
click('free-skip');
click('staffmenu');
click('to-summary');
has('Türkisch (⁨Türkçe⁩) · Entwurfsübersetzung, ungeprüft', 'Entwurf in der Übergabe');
click('end'); click('dlg-yes');

// ---------- 6b. Sprechmodus nur für Vorführungen mit gespielten Fällen (?speech=1) ----------
{
  const V = boot({ search: '?speech=1' });
  const startOther = (code, sex) => {
    V.click('new-self'); V.click('lang', code); V.click('langconfirm', 'yes'); V.click('consent', 'yes'); V.click('sex', sex);
    V.click('sym', 'sym_other'); V.click('sym-done');
    V.click('sel', 'sym_other2'); V.click('sel-done');
  };
  // Deutsch: Mikrofon, Textfeld, Rückbestätigung, Kennzeichnung in der Übergabe
  startOther('de', 'skip');
  V.has('Bitte sagen Sie in Ihren eigenen Worten, was los ist.', 'Sprechmodus mit Schalter bei „Noch etwas anderes"');
  V.has('data-act="mic"', 'Sprechmodus: Mikrofon-Knopf');
  V.has('schickt Ton an den Browser-Anbieter', 'Sprechmodus: Hinweis für das Personal, dass Ton an den Browser-Anbieter geht');
  V.has('id="free-done" class="primary done" data-act="free-done" disabled', 'Sprechmodus: „Fertig" gesperrt ohne Text');
  V.click('mic');
  V.has('Das Mikrofon ist nicht verfügbar', 'Sprechmodus: Hinweis ohne Mikrofon (Testumgebung)');
  V.type('data-field', 'freeText', 'Ich habe seit gestern starke Kopfschmerzen');
  V.raw('free-done');   // im Browser gibt die Eingabe den Knopf frei; die Attrappe zeichnet nicht neu
  V.has('So haben wir Sie verstanden:', 'Sprechmodus: Rückbestätigung der freien Angabe');
  V.has('Ich habe seit gestern starke Kopfschmerzen', 'Sprechmodus: freie Angabe wird angezeigt');
  V.click('freeok', 'yes');
  V.has('Wie alt sind Sie?', 'Sprechmodus: nach der freien Angabe folgt das Alter');
  V.click('staffmenu');
  V.click('to-summary');
  V.has('Freie Angabe <span class="small">(maschinell übersetzt, ungeprüft)</span>', 'Sprechmodus: freie Angabe gekennzeichnet');
  V.has('Ich habe seit gestern starke Kopfschmerzen', 'Sprechmodus: freie Angabe in der Übergabe');
  V.click('end'); V.click('dlg-yes');
  // Urdu: auch mit Schalter kein Sprechmodus, die Sprache ist dafür nicht vorgesehen
  startOther('ur', 'f');
  V.has(escHtml(C.P.free_no_speech.ur_f || C.P.free_no_speech.ur), 'Sprechmodus: für Urdu auch mit Schalter nicht');
  V.hasNot('data-act="mic"', 'Sprechmodus: für Urdu kein Mikrofon');
  V.click('free-skip');
  V.click('staffmenu'); V.click('end'); V.click('dlg-yes');
  // Türkisch: ohne Übersetzer im Browser bleibt der Originaltext
  startOther('tr', 'm');
  V.has(escHtml(C.P.q_free.tr), 'Sprechmodus auf Türkisch');
  V.type('data-field', 'freeText', 'Dünden beri başım çok ağrıyor');
  V.raw('free-done');   // im Browser gibt die Eingabe den Knopf frei; die Attrappe zeichnet nicht neu
  V.has(escHtml(C.P.free_heard.tr), 'Rückbestätigung auf Türkisch');
  V.click('freeok', 'no');
  V.has(escHtml(C.P.q_free.tr), 'nach „Nein" zurück zum Sprechmodus');
  V.has('Dünden beri başım çok ağrıyor', 'Text bleibt zum Korrigieren erhalten');
  V.raw('free-done');   // im Browser gibt die Eingabe den Knopf frei; die Attrappe zeichnet nicht neu
  V.click('freeok', 'no');
  V.has('Automatisch angefordert: Die freie Angabe ließ sich nicht bestätigen.', 'nach zweitem „Nein" automatisch eine Person');
  V.click('resume');
  V.click('staffmenu');
  V.click('to-summary');
  V.has('keine Übersetzung in diesem Browser, nur Originaltext', 'Hinweis ohne Übersetzung');
  V.has('NICHT bestätigt, mit Dolmetscher klären', 'freie Angabe nicht bestätigt');
  V.click('end'); V.click('dlg-yes');
  // eigenes Handy: der Schalter wirkt dort nicht
  const VO = boot({ search: '?self=1&speech=1' });
  VO.click('lang', 'en'); VO.click('langconfirm', 'yes'); VO.click('consent', 'yes'); VO.click('sex', 'f');
  VO.click('sym', 'sym_other'); VO.click('sym-done');
  VO.click('sel', 'sym_other2'); VO.click('sel-done');
  VO.hasNot('data-act="mic"', 'eigenes Handy: auch mit Schalter kein Mikrofon');
}

// ---------- 6c. Sprache des Personals aus der Adresse gilt für den ganzen Besuch (seit v0.7.2) ----------
{
  // Link aus den Anfragen: Startseite auf Englisch, und Englisch bleibt nach dem Start eines Falls und nach dem Fallende
  const E = boot({ search: '?demo=home&staff=en' });
  E.has(escHtml(C.S.home_title.en), 'Link mit staff=en: Startseite auf Englisch');
  E.click('new-self');
  E.click('lang', 'ur'); E.click('langconfirm', 'yes');
  E.hasNot('Entwurfsübersetzung von Claude', 'Link mit staff=en: Hinweis unten nach dem Start nicht auf Deutsch');
  E.click('consent', 'yes'); E.click('sex', 'm');
  E.click('staffmenu');
  E.has(escHtml(C.S.staff_menu.en), 'Link mit staff=en: Menü für das Personal auf Englisch');
  E.hasNot(escHtml(C.S.staff_menu.de), 'Link mit staff=en: Menü nicht auf Deutsch');
  E.click('to-summary');
  E.has(escHtml(C.S.summary_title.en), 'Link mit staff=en: Übergabe auf Englisch');
  E.click('end'); E.click('dlg-yes');
  E.has(escHtml(C.S.home_title.en), 'Link mit staff=en: nach dem Fallende weiter Englisch');
  E.click('new-talk');
  E.has(escHtml(C.S.tlang_title.en), 'Link mit staff=en: zweiter Fall weiter Englisch');
  ok(!('sila.staffLang' in E.store), 'Link mit staff=en: die Einstellung des Geräts wird nicht überschrieben');
  // ohne Schauseite, auf Arabisch
  const R = boot({ search: '?staff=ar' });
  R.has(escHtml(C.S.home_title.ar), 'staff=ar ohne demo: Startseite auf Arabisch');
  R.click('new-self');
  R.click('lang', 'id'); R.click('langconfirm', 'yes'); R.click('consent', 'yes'); R.click('sex', 'f');
  R.click('staffmenu');
  R.has(escHtml(C.S.staff_menu.ar), 'staff=ar: Menü nach dem Start auf Arabisch');
  // Die eigene Wahl auf der Startseite geht vor, auch gegenüber dem Link
  const W = boot({ search: '?staff=en' });
  W.click('staffLang', 'de');
  W.has(escHtml(C.S.home_title.de), 'eigene Wahl: Startseite auf Deutsch trotz staff=en');
  W.click('new-talk');
  W.has(escHtml(C.S.tlang_title.de), 'eigene Wahl gilt auch im nächsten Fall');
  ok(W.store['sila.staffLang'] === 'de', 'eigene Wahl wird als Einstellung des Geräts gespeichert');
  // Link schlägt die gespeicherte Einstellung für diesen Besuch, ändert sie aber nicht
  const G = boot({ search: '?staff=en', store: { 'sila.staffLang': 'de' } });
  G.has(escHtml(C.S.home_title.en), 'Link geht für diesen Besuch vor der gespeicherten Einstellung');
  ok(G.store['sila.staffLang'] === 'de', 'gespeicherte Einstellung bleibt unverändert');
  // unbekannte Angabe: wie ohne Angabe
  const X = boot({ search: '?staff=xx' });
  X.has(escHtml(C.S.home_title.de), 'unbekannte Sprache in der Adresse: wie ohne Angabe');
  X.click('new-self');
  X.click('lang', 'tr'); X.click('langconfirm', 'yes'); X.click('consent', 'yes'); X.click('sex', 'm');
  X.click('staffmenu');
  X.has(escHtml(C.S.staff_menu.de), 'unbekannte Sprache in der Adresse: Menü wie ohne Angabe');
}

// ---------- 6d. Fehler aus der Prüfrunde vom 27.12.2026, die eine falsche Übergabe erzeugen konnten ----------
{
  // tippt „Ja" bei Rückbestätigungen, sonst „Nein", „Weiß nicht" oder die erste Auswahl, bis der Text auf der Seite steht
  const bis = (ctx, text) => {
    let n = 0;
    while (!ctx.html().includes(text) && n++ < 60) {
      const h = ctx.html();
      let m;
      if (h.includes('data-act="confirm" data-val="yes"')) ctx.click('confirm', 'yes');
      else if (h.includes('data-act="ans" data-val="no"')) ctx.click('ans', 'no');
      else if (h.includes('data-act="ans" data-val="unknown"')) ctx.click('ans', 'unknown');
      else if ((m = h.match(/data-act="ans" data-val="([^"]+)"/))) ctx.click('ans', m[1]);
      else if ((m = h.match(/data-act="sel" data-val="([^"]+)"/))) { ctx.click('sel', m[1]); ctx.click('sel-done'); }
      else if (h.includes('data-act="info-ok"')) ctx.click('info-ok');
      else break;
    }
    ok(ctx.html().includes(text), 'Hilfslauf erreicht die Seite „' + text + '"');
  };
  const qText = id => escHtml(C.P[C.Q[id].text].de);
  const lbl = id => C.S[C.Q[id].label].de;
  const start = (ctx, lang, sex, sym) => {
    ctx.click('new-self'); ctx.click('lang', lang); ctx.click('langconfirm', 'yes'); ctx.click('consent', 'yes'); ctx.click('sex', sex);
    ctx.click('sym', sym); ctx.click('sym-done');
  };

  // „Weiß nicht" bei Allergie, Medikamenten und Vorerkrankungen bleibt ein offener Punkt, auch wenn es bestätigt ist
  const U = boot();
  start(U, 'de', 'm', 'sym_cough');
  bis(U, qText('allergy'));
  U.click('ans', 'unknown'); U.click('confirm', 'yes');
  U.has(qText('meds'), 'nach der Allergie folgt die Frage nach Medikamenten');
  U.click('ans', 'unknown'); U.click('confirm', 'yes');
  U.has(qText('cond'), 'danach die Vorerkrankungen');
  U.click('sel', 'unknown'); U.click('sel-done'); U.click('confirm', 'yes');
  U.click('staffmenu'); U.click('to-summary');
  ['allergy', 'meds', 'cond'].forEach(id => U.has(lbl(id) + ': ' + C.P.unknown.de, '„Weiß nicht" bei ' + id + ' steht unter „Noch zu klären"'));
  U.click('end'); U.click('dlg-yes');
  // ein klares „Nein" ist kein offener Punkt
  start(U, 'de', 'm', 'sym_cough');
  bis(U, qText('cond'));
  U.click('staffmenu'); U.click('to-summary');
  U.hasNot(lbl('allergy') + ': ', 'ein bestätigtes „Nein" bei der Allergie ist kein offener Punkt');
  U.click('end'); U.click('dlg-yes');
  // zweite Bildtafel nur mit „Weiß nicht": Das Anliegen gilt als nicht beschrieben
  start(U, 'de', 'm', 'sym_other');
  U.click('sel', 'unknown'); U.click('sel-done');
  U.click('staffmenu'); U.click('to-summary');
  U.has(C.S.lbl_more.de + ': ' + C.S.free_skipped.de, 'zweite Bildtafel „Weiß nicht": Vermerk „persönlich klären"');
  U.click('end'); U.click('dlg-yes');

  // Eine Auswahl, die nicht zur Frage gehört, wird nicht als Antwort angenommen (Körperstelle bei den Vorerkrankungen)
  start(U, 'de', 'm', 'sym_cough');
  bis(U, qText('cond'));
  U.raw('sel', 'reg_head'); U.raw('sel-done');
  U.has(qText('cond'), 'fremde Auswahl: Die Frage nach den Vorerkrankungen bleibt stehen');
  U.hasNot(escHtml(C.P.reg_head.de), 'fremde Auswahl: „Kopf" wird nicht zur Rückbestätigung vorgelegt');
  U.click('sel', 'cd_diab'); U.click('sel-done');
  U.has(escHtml(C.P.cd_diab.de), 'danach lässt sich die Frage normal beantworten');
  U.click('confirm', 'yes');
  U.click('staffmenu'); U.click('to-summary');
  U.hasNot(lbl('cond') + '</dt><dd>' + C.P.reg_head.de, 'fremde Auswahl steht nicht in der Übergabe');
  U.click('end'); U.click('dlg-yes');

  // Wählt mitten im Fall jemand noch einmal eine Sprache, erbt er nichts von der Person davor
  const N = boot();
  start(N, 'ur', 'm', 'sym_heat');
  let guard = 0;
  while (!N.html().includes('data-act="lang" data-val="id"') && guard++ < 12) N.click('back');
  ok(N.html().includes('data-act="lang" data-val="id"'), 'mit „Zurück" bis zur Sprachwahl');
  N.click('lang', 'id'); N.click('langconfirm', 'yes'); N.click('consent', 'yes');
  N.has('data-act="sex" data-val="f"', 'nach neuer Sprachwahl wird wieder nach Frau oder Mann gefragt');
  N.click('sex', 'f');
  N.has(escHtml(C.P.q_main.id), 'danach die Beschwerdetafel auf Indonesisch');
  N.click('sym', 'sym_fever'); N.click('sym-done');
  N.click('staffmenu'); N.click('to-summary');
  N.hasNot(C.P.sym_heat.de, 'die Beschwerde der vorigen Person steht nicht in der Übergabe');
  N.has(C.P.sym_fever.de, 'die Beschwerde der neuen Person steht in der Übergabe');
  N.click('end'); N.click('dlg-yes');
  // ein Fehltipp bei der Sprache (gleich korrigiert) setzt nichts zurück und braucht es auch nicht
  N.click('new-self'); N.click('lang', 'tr'); N.click('langconfirm', 'no'); N.click('lang', 'fr'); N.click('langconfirm', 'yes');
  N.has(escHtml(C.P.consent_title.fr), 'Fehltipp bei der Sprache: danach normal weiter zur Einwilligung');
  N.click('consent', 'yes'); N.click('sex', 'm'); N.click('staffmenu'); N.click('end'); N.click('dlg-yes');
}

// ---------- 6e. Fragen, deren Antwort schon feststeht, entfallen (seit v0.7.3) ----------
{
  // geht bis zum Text stopText und merkt sich alle Seiten davor; pick(h) darf für eine Seite die Antwort vorgeben
  const lauf = (ctx, stopText, pick) => {
    const seen = [];
    let n = 0;
    while (!ctx.html().includes(stopText) && n++ < 60) {
      const h = ctx.html();
      seen.push(h);
      let m;
      const p = pick && pick(h);
      if (p) ctx.click(p[0], p[1]);
      else if (h.includes('data-act="confirm" data-val="yes"')) ctx.click('confirm', 'yes');
      else if (h.includes('data-act="ans" data-val="no"')) ctx.click('ans', 'no');
      else if (h.includes('data-act="ans" data-val="unknown"')) ctx.click('ans', 'unknown');
      else if ((m = h.match(/data-act="ans" data-val="([^"]+)"/))) ctx.click('ans', m[1]);
      else if ((m = h.match(/data-act="sel" data-val="([^"]+)"/))) { ctx.click('sel', m[1]); ctx.click('sel-done'); }
      else if (h.includes('data-act="info-ok"')) ctx.click('info-ok');
      else break;
    }
    ok(ctx.html().includes(stopText), 'Hilfslauf erreicht die Seite „' + stopText + '"');
    return seen.join('\n');
  };
  const T = id => escHtml(C.P[C.Q[id].text].de);
  const begin = (ctx, syms) => {
    ctx.click('new-self'); ctx.click('lang', 'de'); ctx.click('langconfirm', 'yes'); ctx.click('consent', 'yes'); ctx.click('sex', 'm');
    syms.forEach(s => ctx.click('sym', s));
    ctx.click('sym-done');
  };
  const ende = ctx => { ctx.click('staffmenu'); ctx.click('end'); ctx.click('dlg-yes'); };
  const K = boot();
  // Kachel „Atemnot" gewählt: „Fällt Ihnen das Atmen schwer?" kommt nicht mehr
  begin(K, ['sym_chest', 'sym_breath']);
  let s = lauf(K, T('allergy'));
  ok(!s.includes(T('breath')), 'Atemnot gewählt: die gleichbedeutende Frage entfällt');
  ok(s.includes(T('tight')), 'Atemnot gewählt: die übrigen Folgefragen bleiben');
  ende(K);
  begin(K, ['sym_chest']);
  s = lauf(K, T('allergy'));
  ok(s.includes(T('breath')), 'nur Brust gewählt: die Frage nach dem Atmen bleibt');
  ende(K);
  begin(K, ['sym_heat', 'sym_head']);
  s = lauf(K, T('allergy'));
  ok(!s.includes(T('headache')), 'Kopfschmerzen gewählt: die gleichbedeutende Frage entfällt');
  ok(s.includes(T('nausea')), 'Kopfschmerzen gewählt: die übrigen Folgefragen bleiben');
  ende(K);
  begin(K, ['sym_heat']);
  s = lauf(K, T('allergy'));
  ok(s.includes(T('headache')), 'nur Hitze gewählt: die Frage nach Kopfschmerzen bleibt');
  ende(K);
  // „Gar nicht" erbrochen: keine Frage nach Blut im Erbrochenen; ebenso beim Durchfall
  const zaehl = (v, d) => h => (h.includes(T('vomit_count')) ? ['ans', v] : h.includes(T('diarr_count')) ? ['ans', d] : null);
  begin(K, ['sym_vomit']);
  s = lauf(K, T('allergy'), zaehl('cnt_0', 'cnt_0'));
  ok(s.includes(T('vomit_count')) && s.includes(T('diarr_count')), 'Erbrechen oder Durchfall: beide Zählfragen werden gestellt');
  ok(!s.includes(T('blood_vomit')) && !s.includes(T('blood_stool')), 'nach „Gar nicht" entfallen beide Fragen nach Blut');
  ende(K);
  begin(K, ['sym_vomit']);
  s = lauf(K, T('allergy'), zaehl('cnt_1', 'cnt_0'));
  ok(s.includes(T('blood_vomit')) && !s.includes(T('blood_stool')), 'erbrochen, kein Durchfall: nur die Frage nach Blut im Erbrochenen');
  ende(K);
  // „Zurück" nach „Gar nicht" und eine andere Antwort: Die Frage nach Blut kommt wieder
  begin(K, ['sym_vomit']);
  lauf(K, T('vomit_count'));
  K.click('ans', 'cnt_0');
  K.hasNot(T('blood_vomit'), 'nach „Gar nicht" geht es ohne die Frage nach Blut weiter');
  K.click('back');
  K.has(T('vomit_count'), '„Zurück" führt wieder zur Zählfrage');
  K.click('ans', 'cnt_3');
  K.has(T('blood_vomit'), 'nach einer anderen Antwort kommt die Frage nach Blut wieder');
  ende(K);
  // die Angaben in content.js zeigen auf Kacheln, Fragen und Antworten, die es gibt
  Object.entries(C.Q).forEach(([id, q]) => {
    if (q.sameAs) ok(C.SYMPTOMS.concat(C.SYMPTOMS2).some(x => x.id === q.sameAs), `Frage ${id}: sameAs nennt eine Kachel, die es gibt`);
    if (q.skipIf) Object.entries(q.skipIf).forEach(([k, v]) => ok(C.Q[k] && (C.Q[k].options || []).includes(v), `Frage ${id}: skipIf nennt eine Frage und Antwort, die es gibt`));
  });
}

// ---------- 6f. Abbruch ist in der Übergabe sichtbar; „Person anfordern" verspricht nichts (seit v0.7.4) ----------
{
  const L = id => C.S[C.Q[id].label].de;
  const B = boot();
  B.click('new-self'); B.click('lang', 'de'); B.click('langconfirm', 'yes'); B.click('consent', 'yes'); B.click('sex', 'm');
  B.click('sym', 'sym_chest'); B.click('sym-done');
  B.click('ans', 'on_today');
  B.click('ans', 4);
  B.click('staffmenu'); B.click('to-summary');
  B.has('<li>Selbstauskunft nicht abgeschlossen: 2 von ', 'Abbruch nach zwei Fragen: Die Übergabe sagt, wie weit die Selbstauskunft kam');
  const box = (B.html().match(/<li>Nicht gefragt: ([^<]*)<\/li>/) || [])[1] || '';
  ['spread', 'breath', 'sweat', 'age', 'allergy', 'group'].forEach(id => ok(box.includes(L(id)), 'Abbruch: „' + L(id) + '" steht unter „Nicht gefragt"'));
  ok(!box.includes(L('onset')) && !box.includes(L('pain')), 'Abbruch: beantwortete Fragen stehen nicht unter „Nicht gefragt"');
  ok(B.html().indexOf('Selbstauskunft nicht abgeschlossen') < B.html().indexOf('<li>Nicht gefragt'), 'Abbruch: der Hinweis steht vor der Liste');
  B.click('end'); B.click('dlg-yes');
  // abgeschlossene Selbstauskunft: kein Hinweis
  B.click('new-self'); B.click('lang', 'de'); B.click('langconfirm', 'yes'); B.click('consent', 'yes'); B.click('sex', 'm');
  B.click('sym', 'sym_cough'); B.click('sym-done');
  let n = 0;
  while (!B.html().includes('data-act="to-summary"') && n++ < 80) {
    const h = B.html();
    let m;
    if (h.includes('data-act="confirm" data-val="yes"')) B.click('confirm', 'yes');
    else if (h.includes('data-act="ans" data-val="no"')) B.click('ans', 'no');
    else if ((m = h.match(/data-act="ans" data-val="([^"]+)"/))) B.click('ans', m[1]);
    else if ((m = h.match(/data-act="sel" data-val="([^"]+)"/))) { B.click('sel', m[1]); B.click('sel-done'); }
    else if (h.includes('data-act="info-ok"')) B.click('info-ok');
    else break;
  }
  B.has(escHtml(C.P.end_patient.de), 'Selbstauskunft bis zum Abschluss durchgespielt');
  B.click('to-summary');
  B.hasNot('Selbstauskunft nicht abgeschlossen', 'abgeschlossene Selbstauskunft: kein Hinweis auf einen Abbruch');
  B.click('end'); B.click('dlg-yes');
  // „Person anfordern" auf Urdu: Bitte um Rückgabe des Geräts, Rückweg in der Sprache der Person, Vermerk bleibt
  B.click('new-self'); B.click('lang', 'ur'); B.click('langconfirm', 'yes'); B.click('consent', 'yes'); B.click('sex', 'm');
  B.click('human');
  B.has(escHtml(C.P.give_back.ur), 'Person anfordern: bittet auf Urdu, das Gerät dem Personal zu geben');
  B.hasNot(escHtml(C.P.human_wait.ur), 'Person anfordern: sagt nicht, das Personal sei schon informiert');
  B.has('<span>' + escHtml(C.P.back.ur) + '</span>', 'Person anfordern: Rückweg in der Sprache der Person');
  B.has(escHtml(C.S.human_req.de), 'Person anfordern: Hinweis für das Personal bleibt');
  B.click('resume');
  B.has(escHtml(C.P.q_main.ur), 'Rückweg führt zur Beschwerdetafel');
  B.click('staffmenu'); B.click('to-summary');
  B.hasNot('Anfragen nach einem Menschen</dt><dd>keine', 'die Anfrage bleibt in der Übergabe vermerkt');
  B.click('end'); B.click('dlg-yes');
}

// ---------- 6g. Übergabe: Kopf mit Hauptproblem, Geschlecht, Alter, Sprache; Erfassung am Ende (seit v0.8.0) ----------
{
  const H = boot();
  H.click('new-self'); H.click('lang', 'tr'); H.click('langconfirm', 'yes'); H.click('consent', 'yes'); H.click('sex', 'f');
  H.click('sym', 'sym_heat'); H.click('sym-done');
  // bis zur Frage nach Kopfschmerzen alles mit „Nein" beantworten, auch die Kopfschmerzen selbst
  let n = 0;
  const kopf = escHtml(C.P.q_headache.tr);
  while (!H.html().includes(kopf) && n++ < 20) {
    const m = H.html().match(/data-act="ans" data-val="([^"]+)"/);
    H.click('ans', H.html().includes('data-act="ans" data-val="no"') ? 'no' : m[1]);
  }
  H.has(kopf, 'Hitze: Frage nach Kopfschmerzen erreicht');
  H.click('ans', 'no');
  n = 0;
  while (!H.html().includes(escHtml(C.P.q_age.tr)) && n++ < 20) {
    const m = H.html().match(/data-act="ans" data-val="([^"]+)"/);
    H.click('ans', H.html().includes('data-act="ans" data-val="no"') ? 'no' : m[1]);
  }
  H.click('ans', 'age_65');
  H.click('staffmenu'); H.click('to-summary');
  let h = H.html();
  ok(h.includes('<p class="sum-main">' + C.P.sym_heat.de + '</p>'), 'Kopf der Übergabe: Hauptproblem groß an erster Stelle');
  ok(/<p class="sum-who">Frau · 65 oder älter · Türkisch/.test(h), 'Kopf der Übergabe: Geschlecht, Alter, Sprache in einer Zeile');
  ok(h.indexOf('class="sum-top"') < h.indexOf('class="openbox"') && h.indexOf('class="openbox"') < h.indexOf('>' + C.S.sum_vitals.de + '<'), 'Reihenfolge: Kopf, „Noch zu klären", Vitalzeichen');
  ok(h.indexOf('>' + C.S.sum_meta.de + '<') > h.indexOf('>' + C.S.sum_safety.de + '<'), 'Reihenfolge: Angaben zur Erfassung stehen nach den Sicherheitsfragen');
  ok(h.indexOf(C.S.sum_consent.de + '</dt>') > h.indexOf('>' + C.S.sum_meta.de + '<'), 'Einwilligung steht unter „Zur Erfassung"');
  H.hasNot(C.S.sum_companion.de + '</dt><dd>–', 'leere Zeile zur Begleitperson entfällt');
  H.hasNot(C.S.sum_main.de + '</dt>', 'Hauptproblem steht nicht mehr als gewöhnliche Zeile da');
  // dieselbe Frage im Gespräch anders beantwortet: offener Punkt
  H.hasNot(C.S[C.Q.headache.label].de + ': ' + C.S.sum_conflict.de, 'ohne Gespräch kein Widerspruch');
  H.click('to-talk');
  H.click('tcat', 'heat');
  H.click('tans', 'q_headache|yes');
  H.click('to-summary');
  H.has('<li>' + C.S[C.Q.headache.label].de + ': ' + C.S.sum_conflict.de + '</li>', 'Kopfschmerzen in Selbstauskunft „Nein", im Gespräch „Ja": steht unter „Noch zu klären"');
  // gleiche Antwort in beiden Wegen: kein offener Punkt
  H.click('to-talk');
  H.click('tans', 'q_headache|no');
  H.click('to-summary');
  H.hasNot(C.S[C.Q.headache.label].de + ': ' + C.S.sum_conflict.de, 'gleiche Antwort in beiden Wegen: kein Widerspruch');
  H.click('end'); H.click('dlg-yes');
  // Alter „Weiß nicht": steht nicht im Kopf, sondern bleibt bei den Antworten
  H.click('new-self'); H.click('lang', 'de'); H.click('langconfirm', 'yes'); H.click('consent', 'yes'); H.click('sex', 'm');
  H.click('sym', 'sym_cough'); H.click('sym-done');
  n = 0;
  while (!H.html().includes(escHtml(C.P.q_age.de)) && n++ < 20) {
    const m = H.html().match(/data-act="ans" data-val="([^"]+)"/);
    H.click('ans', H.html().includes('data-act="ans" data-val="no"') ? 'no' : m[1]);
  }
  H.click('ans', 'unknown');
  H.click('staffmenu'); H.click('to-summary');
  ok(/<p class="sum-who">Mann · Deutsch/.test(H.html()), 'Alter unbekannt: Kopf nennt nur Geschlecht und Sprache');
  H.has(C.S[C.Q.age.label].de + '</dt><dd>' + C.P.unknown.de, 'Alter unbekannt: bleibt als Zeile bei den Antworten');
  H.click('end'); H.click('dlg-yes');
}

// ---------- 6h. „Alles vorlesen“: Der Lautsprecher der Frage liest auch die Antworten der Reihe nach (seit v0.9.0) ----------
{
  const R = boot({ voices: C.LANGS.map(l => l.bcp) });
  R.click('new-self'); R.click('lang', 'de'); R.click('langconfirm', 'yes'); R.click('consent', 'yes'); R.click('sex', 'm');
  // Beschwerdetafel: Frage, dann alle Kacheln
  R.said = [];
  R.click('say', '@screen');
  ok(R.said.length === 1 + C.SYMPTOMS.length, 'Alles vorlesen auf der Beschwerdetafel: Frage und ' + C.SYMPTOMS.length + ' Kacheln (' + R.said.length + ' Stücke)');
  ok(R.said[0] === C.P.q_main.de && R.said[1] === C.P[C.SYMPTOMS[0].id].de && R.said[R.said.length - 1] === C.P[C.SYMPTOMS[C.SYMPTOMS.length - 1].id].de, 'Alles vorlesen: Reihenfolge wie auf der Seite');
  // eine einzelne Kachel liest weiter nur sich selbst
  R.said = [];
  R.click('say', C.SYMPTOMS[2].id);
  ok(R.said.length === 1 && R.said[0] === C.P[C.SYMPTOMS[2].id].de, 'Lautsprecher einer Kachel liest nur diese Kachel');
  // Ja-Nein-Frage: nur die Frage
  R.click('sym', 'sym_cough'); R.click('sym-done');
  let n = 0;
  while (!R.html().includes('data-act="ans" data-val="yes"') && n++ < 10) { const m = R.html().match(/data-act="ans" data-val="([^"]+)"/); R.click('ans', m[1]); }
  R.said = [];
  R.click('say', '@screen');
  ok(R.said.length === 1, 'Ja-Nein-Frage: Der Lautsprecher liest nur die Frage');
  R.hasNot('class="qicon opt-page"', 'Ja-Nein-Frage: Themenbild bleibt auch am Handy');
  // Auswahlfrage (Vorerkrankungen): Frage, alle Antworten und „Weiß nicht“
  n = 0;
  const cond = escHtml(C.P[C.Q.cond.text].de);
  while (!R.html().includes(cond) && n++ < 40) {
    const h = R.html();
    let m;
    if (h.includes('data-act="confirm" data-val="yes"')) R.click('confirm', 'yes');
    else if (h.includes('data-act="ans" data-val="no"')) R.click('ans', 'no');
    else if ((m = h.match(/data-act="ans" data-val="([^"]+)"/))) R.click('ans', m[1]);
    else break;
  }
  R.has(cond, 'Auswahlfrage erreicht');
  R.has('class="qicon opt-page"', 'Auswahlfrage: Themenbild darf am Handy weichen');
  R.said = [];
  R.click('say', '@screen');
  ok(R.said.length === 1 + C.Q.cond.options.length + 1, 'Alles vorlesen bei den Vorerkrankungen: Frage, ' + C.Q.cond.options.length + ' Antworten und „Weiß nicht“ (' + R.said.length + ' Stücke)');
  ok(R.said[R.said.length - 1] === C.P.unknown.de, 'Alles vorlesen: „Weiß nicht“ kommt zuletzt');
  R.click('staffmenu'); R.click('end'); R.click('dlg-yes');
  // Sprachkachel: Name der Sprache und danach die Aufforderung in dieser Sprache
  R.click('new-self');
  R.said = [];
  R.click('say', 'lang:ur');
  ok(R.said.length === 2 && R.said[0] === C.LANGS.find(l => l.code === 'ur').name && R.said[1] === C.P.lang_pick.ur, 'Sprachkachel: sagt den Namen und „Bitte tippen Sie auf Ihre Sprache“ auf Urdu');
  // fehlt die Stimme für die Sprache der Person, bleibt alles still
  const Q = boot({ voices: ['de-DE'] });
  Q.click('new-self'); Q.click('lang', 'ur'); Q.click('langconfirm', 'yes'); Q.click('consent', 'yes'); Q.click('sex', 'm');
  Q.click('say', '@screen');
  ok(!Q.spoken, 'Alles vorlesen ohne Stimme für die Sprache: nichts geht an die Sprachausgabe');
  // automatisches Vorlesen nutzt denselben Weg
  const T2 = boot({ voices: C.LANGS.map(l => l.bcp), store: { 'sila.tts': '1' } });
  T2.click('new-self'); T2.click('lang', 'de'); T2.click('langconfirm', 'yes'); T2.click('consent', 'yes');
  T2.said = [];
  T2.click('sex', 'm');
  ok(T2.said.length === 1 + C.SYMPTOMS.length, 'automatisches Vorlesen liest auf der Beschwerdetafel auch die Kacheln');
}

// ---------- 6i. Stimmen: ab Werk nur vom Gerät; Stimmen aus dem Netz nur mit Schalter (seit v0.9.1) ----------
{
  // ein Rechner wie ein Windows-PC mit Chrome: lokale Stimmen für Deutsch und amerikanisches Englisch, der Rest aus dem Netz
  const stimmen = [
    { name: 'Lokal Deutsch', lang: 'de-DE', localService: true, default: true },
    { name: 'Lokal Deutsch 2', lang: 'de-DE', localService: true },
    { name: 'Netz Deutsch Google', lang: 'de-DE', localService: false },
    { name: 'Netz Französisch Google', lang: 'fr-FR', localService: false },
    { name: 'Lokal Englisch US', lang: 'en-US', localService: true },
    { name: 'Netz Englisch UK Google', lang: 'en-GB', localService: false }
  ];
  const sagen = (ctx, code) => {
    ctx.click('new-talk'); ctx.click('lang', code);
    const vorher = ctx.spoken || 0;
    ctx.click('tplay', 't_hello');
    const gesprochen = (ctx.spoken || 0) > vorher;
    const stimme = gesprochen ? ctx.usedVoices[ctx.usedVoices.length - 1] : null;
    ctx.click('to-summary'); ctx.click('end'); ctx.click('dlg-yes');
    return stimme;
  };
  // der Schalter steht seit v0.10.0 im Gerätecheck; schalten heißt: Gerätecheck öffnen, umstellen, zurück zur Startseite
  const schalten = ctx => { ctx.click('go', 'check'); ctx.click('toggle', 'netvoice'); ctx.click('go', 'home'); };
  const N1 = boot({ voices: stimmen });
  N1.has('2 von 10 Sprachen', 'ohne Schalter: nur Deutsch und Englisch gelten als vorhanden (lokale Stimmen)');
  N1.hasNot('data-act="toggle" data-val="netvoice"', 'Startseite: der Schalter für Stimmen aus dem Netz steht nicht mehr hier');
  N1.has('data-act="go" data-val="check"', 'Startseite: Weg zum Gerätecheck');
  N1.click('go', 'check');
  N1.has('data-act="toggle" data-val="netvoice"', 'Gerätecheck: Schalter „Stimmen aus dem Netz zulassen"');
  N1.has(escHtml(C.S.netvoice.de), 'Gerätecheck: Beschriftung des Schalters');
  N1.click('go', 'home');
  ok(sagen(N1, 'de') === 'Lokal Deutsch', 'ohne Schalter: Deutsch liest die lokale Standardstimme, nicht die aus dem Netz');
  ok(sagen(N1, 'en') === 'Lokal Englisch US', 'ohne Schalter: Englisch liest die lokale Stimme, auch wenn sie amerikanisch ist');
  ok(sagen(N1, 'fr') === null, 'ohne Schalter: Französisch bleibt still, weil es nur eine Stimme aus dem Netz gibt');
  ok(!('sila.netvoice' in N1.store), 'ohne Schalter: nichts gespeichert');
  // Schalter an: die am besten klingende Stimme, auch aus dem Netz
  schalten(N1);
  N1.has('3 von 10 Sprachen', 'mit Schalter: Französisch zählt dazu');
  ok(N1.store['sila.netvoice'] === '1', 'mit Schalter: Einstellung des Geräts gespeichert');
  ok(sagen(N1, 'de') === 'Netz Deutsch Google', 'mit Schalter: Deutsch liest die Stimme aus dem Netz');
  ok(sagen(N1, 'en') === 'Netz Englisch UK Google', 'mit Schalter: Englisch liest die britische Stimme aus dem Netz');
  ok(sagen(N1, 'fr') === 'Netz Französisch Google', 'mit Schalter: Französisch wird vorgelesen');
  // Schalter wieder aus: zurück zu den lokalen Stimmen
  schalten(N1);
  ok(sagen(N1, 'de') === 'Lokal Deutsch', 'Schalter wieder aus: Deutsch liest wieder lokal');
  // eigenes Handy: der Schalter wirkt dort nicht, auch wenn er auf dem Gerät gespeichert wäre
  const N2 = boot({ voices: stimmen, search: '?self=1', store: { 'sila.netvoice': '1' } });
  N2.click('lang', 'fr'); N2.click('langconfirm', 'yes');
  const v0 = N2.spoken || 0;
  N2.click('say', '@screen');
  ok((N2.spoken || 0) === v0, 'eigenes Handy: Stimmen aus dem Netz bleiben aus');
}

// ---------- 6j. Startseite nennt je Sprache die Stimme, mit Hörprobe; der Schalter wirkt in jedem Fenster (seit v0.9.1) ----------
{
  const stimmen = [
    { name: 'Lokal Deutsch', lang: 'de-DE', localService: true, default: true },
    { name: 'Netz Deutsch Google', lang: 'de-DE', localService: false },
    { name: 'Netz Französisch Google', lang: 'fr-FR', localService: false },
    { name: 'Lokal Englisch US', lang: 'en-US', localService: true }
  ];
  const letzte = ctx => ctx.usedVoices[ctx.usedVoices.length - 1];
  const L1 = boot({ voices: stimmen });
  L1.hasNot('class="voicelist"', 'Startseite: die Liste der Stimmen steht nicht mehr hier');
  L1.click('go', 'check');
  L1.has('class="voicelist"', 'Gerätecheck: Liste der Stimmen');
  L1.has('<bdi>Lokal Deutsch</bdi> · ' + C.S.voice_local.de, 'ohne Schalter: Deutsch nennt die lokale Stimme und wo sie läuft');
  L1.hasNot('Netz Deutsch Google', 'ohne Schalter: die Stimme aus dem Netz steht nicht in der Liste');
  L1.has('data-act="say" data-val="lang:de"', 'ohne Schalter: Hörprobe für Deutsch');
  L1.hasNot('data-act="say" data-val="lang:fr"', 'ohne Schalter: keine Hörprobe für Französisch (nur Stimme aus dem Netz)');
  L1.hasNot('data-act="say" data-val="lang:ur"', 'keine Hörprobe für eine Sprache ohne Stimme');
  L1.click('say', 'lang:de');
  ok(L1.spoken === 2 && L1.said[0] === 'Deutsch' && L1.said[1] === C.P.lang_pick.de, 'Hörprobe: Name der Sprache und ein fester Satz in dieser Sprache');
  ok(letzte(L1) === 'Lokal Deutsch', 'Hörprobe ohne Schalter: es liest die genannte lokale Stimme');
  L1.click('toggle', 'netvoice');
  L1.has('<bdi>Netz Deutsch Google</bdi> · ' + C.S.voice_net.de, 'mit Schalter: die Liste nennt sofort die Stimme aus dem Netz');
  L1.has('<bdi>Lokal Englisch US</bdi> · ' + C.S.voice_local.de, 'mit Schalter: Sprache ohne Netz-Stimme bleibt bei der lokalen');
  L1.has('data-act="say" data-val="lang:fr"', 'mit Schalter: Hörprobe für Französisch');
  L1.click('say', 'lang:de');
  ok(letzte(L1) === 'Netz Deutsch Google', 'Hörprobe mit Schalter: es liest die genannte Stimme aus dem Netz');
  L1.click('say', 'lang:fr');
  ok(letzte(L1) === 'Netz Französisch Google', 'Hörprobe mit Schalter: Französisch');
  // die Hörprobe beginnt keinen Fall
  L1.has(escHtml(C.S.check_title.de) + '</h1>', 'nach der Hörprobe weiter im Gerätecheck');
  L1.click('go', 'home');
  L1.has('data-act="new-self"', 'vom Gerätecheck zurück zur Startseite');
  // Namen der Stimmen: Zusatz des Systems entfällt, fremde Zeichen werden maskiert
  const L2 = boot({ voices: [{ name: 'Microsoft Hedda - German (Germany)', lang: 'de-DE', localService: true }] });
  L2.click('go', 'check');
  L2.has('<bdi>Microsoft Hedda</bdi>', 'Name der Stimme ohne den Zusatz des Systems');
  L2.hasNot('German (Germany)', 'Zusatz des Systems steht nicht in der Liste');
  const L3 = boot({ voices: [{ name: '<img src=x onerror=1>', lang: 'de-DE', localService: true }] });
  L3.click('go', 'check');
  L3.hasNot('<img src=x', 'Name der Stimme wird maskiert');
  L3.has('&lt;img src=x', 'maskierter Name steht da');
  // Stimme ohne Namen: das Sprachkürzel
  const imCheck = o => { const x = boot(o); x.click('go', 'check'); return x; };
  imCheck({ voices: ['de-DE'] }).has('<bdi>de-DE</bdi>', 'Stimme ohne Namen: Sprachkürzel');
  // unbekannte Lage oder kein Vorlesen: keine Liste
  imCheck({ voices: [] }).hasNot('class="voicelist"', 'unbekannte Lage: keine Liste');
  imCheck().hasNot('class="voicelist"', 'Gerät ohne Vorlesen: keine Liste');
  // Schalter in einem anderen Fenster umgestellt: dieses Fenster zieht sofort nach, auch mitten im Fall
  // (der Browser hat den neuen Wert dann schon im gemeinsamen Speicher; die Attrappe setzt ihn deshalb mit)
  const L4 = boot({ voices: stimmen });
  const fremd = (ctx, k, v) => { ctx.store[k] = v; ctx.fire('storage', { key: k, newValue: v }); };
  L4.click('go', 'check');
  fremd(L4, 'sila.netvoice', '1');
  L4.has('<bdi>Netz Deutsch Google</bdi>', 'anderes Fenster schaltet ein: Gerätecheck zeigt die neue Stimme');
  L4.has('data-act="toggle" data-val="netvoice" aria-pressed="true"', 'anderes Fenster schaltet ein: Schalter steht auf An');
  L4.click('go', 'home');
  L4.click('new-talk'); L4.click('lang', 'de');
  L4.click('tplay', 't_hello');
  ok(letzte(L4) === 'Netz Deutsch Google', 'anderes Fenster schaltet ein: der Fall liest mit der Stimme aus dem Netz');
  fremd(L4, 'sila.netvoice', '0');
  L4.click('tplay', 't_hello');
  ok(letzte(L4) === 'Lokal Deutsch', 'anderes Fenster schaltet aus, mitten im Fall: sofort wieder die lokale Stimme');
  L4.has('data-act="tplay"', 'mitten im Fall wird die Seite dabei nicht gewechselt');
  fremd(L4, 'sila.tts', '1');
  L4.click('tplay', 't_hello');
  ok(letzte(L4) === 'Lokal Deutsch', 'andere Einstellungen aus einem anderen Fenster ändern die Stimme nicht');
  // eigenes Handy: Stimmen aus dem Netz bleiben aus, auch wenn ein anderes Fenster sie einschaltet
  const L5 = boot({ voices: stimmen, search: '?self=1' });
  fremd(L5, 'sila.netvoice', '1');
  L5.click('lang', 'fr'); L5.click('langconfirm', 'yes');
  const v5 = L5.spoken || 0;
  L5.click('say', '@screen');
  ok((L5.spoken || 0) === v5, 'eigenes Handy: Einschalten in einem anderen Fenster wirkt nicht');
}

// ---------- 6k. Betrieb auf echten Geräten (seit v0.9.2) ----------
{
  // Zurück-Taste und Wischgeste des Geräts: Abseits der Startseite liegt ein eigener Eintrag im Verlauf
  const H = boot();
  H.click('toggle', 'tts'); H.click('toggle', 'tts');
  ok(!H.pushed, 'Zurück des Geräts: auf der Startseite kein Eintrag im Verlauf');
  H.fire('popstate', {});
  ok(!H.pushed, 'Zurück des Geräts: auf der Startseite bleibt „Zurück" frei');
  H.click('new-self');
  ok(H.pushed === 1, 'Zurück des Geräts: Eintrag beim Start des Falls');
  H.click('say', 'lang:de');
  ok(H.pushed === 1, 'Zurück des Geräts: nur ein Eintrag, solange er liegt');
  H.fire('popstate', {});
  ok(H.pushed === 2, 'Zurück des Geräts: Eintrag wird sofort wieder angelegt');
  H.has('data-act="lang" data-val="de"', 'Zurück des Geräts auf der Sprachwahl (ohne Zurück-Knopf): Seite bleibt');
  H.click('lang', 'de');
  H.has('Ihre Sprache: Deutsch. Stimmt das?', 'Sprachbestätigung offen');
  H.fire('popstate', {});
  H.has('data-act="lang" data-val="de"', 'Zurück des Geräts auf einer Seite der Person: wie der eigene Zurück-Knopf');
  H.hasNot('Stimmt das?', 'Zurück des Geräts: Sprachbestätigung verlassen');
  H.click('lang', 'de'); H.click('langconfirm', 'yes'); H.click('consent', 'yes'); H.click('sex', 'm');
  H.has('Was ist Ihr Hauptproblem?', 'Beschwerdetafel offen');
  H.click('staffmenu');
  const menu = H.html();
  H.fire('popstate', {});
  ok(H.html() === menu, 'Zurück des Geräts im Menü für das Personal: nichts geschieht');
  H.click('go', 'vitals');
  H.hasNot(escHtml(C.S.staff_menu.de) + '</h1>', 'Vitalzeichen offen');
  H.fire('popstate', {});
  H.has(escHtml(C.S.staff_menu.de) + '</h1>', 'Zurück des Geräts auf einer Seite des Personals: Menü für das Personal');
  H.click('menu-back');
  H.has('data-vital=', 'Menü: „Zurück" führt wieder zu den Vitalzeichen');
  H.click('staffmenu'); H.click('to-summary');
  H.fire('popstate', {});
  H.has(escHtml(C.S.staff_menu.de) + '</h1>', 'Zurück des Geräts auf der Übergabe: Menü für das Personal, der Fall bleibt');
  H.click('end');
  const dlg = H.html();
  H.fire('popstate', {});
  ok(H.html() === dlg, 'Zurück des Geräts bei offener Rückfrage: nichts geschieht');
  H.click('dlg-yes');
  const n = H.pushed;
  H.fire('popstate', {});
  ok(H.pushed === n, 'Zurück des Geräts nach dem Ende des Falls: kein neuer Eintrag');
  H.has('Verständigung in jeder Sprache.', 'nach dem Ende des Falls: Startseite');
  // Seiten ohne Fall: „Zurück" führt zur Startseite, ohne neuen Eintrag
  for (const seite of ['about', 'poster', 'scan']) {
    const P1 = boot();
    P1.click('go', seite);
    ok(P1.pushed === 1, 'Zurück des Geräts: Eintrag auf der Seite ' + seite);
    P1.hasNot('data-act="new-self"', 'Seite ' + seite + ' offen');
    P1.fire('popstate', {});
    P1.has('data-act="new-self"', 'Zurück des Geräts auf der Seite ' + seite + ': Startseite');
    ok(P1.pushed === 1, 'Zurück des Geräts auf der Seite ' + seite + ': kein neuer Eintrag');
  }
  // Beispielfall: „Zurück" führt zur Startseite und zählt nichts
  const P2 = boot();
  P2.click('sample');
  P2.has('HKT472', 'Beispielfall offen');
  P2.fire('popstate', {});
  P2.has('data-act="new-self"', 'Zurück des Geräts im Beispielfall: Startseite');
  ok(!('sila.stats' in P2.store), 'Zurück des Geräts im Beispielfall: nichts gezählt');
  // eigenes Handy: nie zur Startseite des Personals
  const P3 = boot({ search: '?self=1' });
  P3.click('lang', 'de');
  P3.fire('popstate', {});
  P3.has('data-act="lang" data-val="de"', 'Zurück des Geräts auf dem eigenen Handy: wie der Zurück-Knopf');
  P3.fire('popstate', {});
  P3.has('data-act="lang" data-val="de"', 'Zurück des Geräts auf dem eigenen Handy, Sprachwahl: Seite bleibt');
  P3.hasNot('data-act="new-self"', 'eigenes Handy: nie die Startseite des Personals');
  // Browser ohne Verlauf: nichts bricht
  const H2 = boot({ history: false });
  H2.click('new-self'); H2.click('lang', 'de');
  H2.fire('popstate', {});
  H2.has('data-act="lang" data-val="de"', 'Browser ohne Verlauf: „Zurück" wirkt trotzdem wie der Zurück-Knopf');

  // Neue Fassung: Der Speicher übernimmt die Seite; neu geladen wird einmal, nur auf der Startseite ohne Fall
  const U1 = boot({ sw: { controller: true }, protocol: 'http:' });
  ok(typeof U1.swl.controllerchange === 'function', 'neue Fassung: Die Seite hört auf die Übernahme');
  U1.swl.controllerchange();
  ok(U1.reloads === 1, 'neue Fassung auf der Startseite: einmal neu laden');
  const U2 = boot({ sw: { controller: true }, protocol: 'http:' });
  U2.click('new-talk'); U2.click('lang', 'de'); U2.click('tans', 't_understand|yes');
  U2.swl.controllerchange();
  ok(!U2.reloads, 'neue Fassung mitten im Fall: kein Neuladen');
  U2.click('to-summary');
  ok(!U2.reloads, 'neue Fassung, Fall läuft weiter: kein Neuladen');
  U2.has(escHtml(C.P.t_understand.de), 'neue Fassung mitten im Fall: Die Angaben bleiben');
  U2.click('end');
  ok(!U2.reloads, 'neue Fassung, Rückfrage offen: kein Neuladen');
  U2.click('dlg-yes');
  ok(U2.reloads === 1, 'neue Fassung: neu laden, sobald der Fall beendet ist');
  const U3 = boot({ sw: { controller: false }, protocol: 'http:' });
  U3.swl.controllerchange();
  ok(!U3.reloads, 'erstes Einrichten des Speichers: kein Neuladen');
  U3.swl.controllerchange();
  ok(U3.reloads === 1, 'danach eine neue Fassung: neu laden');
  const U4 = boot({ sw: { controller: true }, protocol: 'http:' });
  U4.click('go', 'about');
  U4.swl.controllerchange();
  ok(!U4.reloads, 'neue Fassung auf einer Unterseite: kein Neuladen');
  U4.click('go', 'home');
  ok(U4.reloads === 1, 'neue Fassung: neu laden beim Zurück auf die Startseite');

  // Auffangnetz: Ein Fehler in einer Ansicht endet nicht in einer stummen Seite
  const F = boot();
  const still = console.error;
  console.error = () => {};
  F.raw('go', 'q');                                 // Frageseite ohne Fall: die Ansicht wirft
  F.has('class="failbar"', 'Auffangnetz: Balken erscheint');
  F.has(escHtml(C.S.err_text.de), 'Auffangnetz: Text in der Sprache des Personals');
  F.has('Verständigung in jeder Sprache.', 'Auffangnetz: die alte Seite bleibt stehen');
  F.raw('go', 'q');
  ok(F.html().split('class="failbar"').length === 2, 'Auffangnetz: zweiter Fehler, weiterhin ein Balken');
  F.click('new-talk');
  F.hasNot('class="failbar"', 'Auffangnetz: Die alte Seite ist weiter bedienbar, der Balken verschwindet mit der nächsten Seite');
  F.click('lang', 'de');
  F.click('tans', 't_understand|yes');
  F.raw('go', 'q');                                 // mitten im Fall
  F.has('class="failbar"', 'Auffangnetz mitten im Fall: Balken erscheint');
  ok(/class="failbar"[^>]*>.*?<strong>[A-Z]{3}\d{3}<\/strong>/.test(F.html()), 'Auffangnetz mitten im Fall: Balken nennt den Fall-Code');
  F.has('data-act="tplay"', 'Auffangnetz mitten im Fall: Gesprächsseite bleibt stehen');
  F.click('err-menu');
  F.hasNot('class="failbar"', 'Auffangnetz: Ausweg ins Menü, Balken weg');
  F.has(escHtml(C.S.staff_menu.de), 'Auffangnetz: Ausweg führt ins Menü für das Personal');
  F.click('to-summary');
  F.has(escHtml(C.P.t_understand.de), 'Auffangnetz: Die Angaben aus dem Gespräch sind nach dem Fehler noch da');
  console.error = still;
  // Starttext und Hinweis ohne JavaScript in drei Sprachen
  const startHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  ok(/<div id="app"[^>]*><p class="boot">[^<]*lädt/.test(startHtml) && startHtml.includes('lang="en">Sila is loading') && /lang="ar" dir="rtl">[^<]*تحميل/.test(startHtml), 'index.html: Starttext in drei Sprachen, solange die App lädt');
  ok(/<noscript>.*Sila braucht JavaScript.*Sila needs JavaScript.*JavaScript.*<\/noscript>/.test(startHtml), 'index.html: Hinweis ohne JavaScript in drei Sprachen');

  // Selbstauskunft aus dem Menü, bevor eine Sprache gewählt ist (Fall als Gespräch begonnen, erst gemessen):
  // zuerst die Sprachwahl der Person, nie eine Selbstauskunft auf Englisch ohne Wahl
  const T9 = boot();
  T9.click('new-talk'); T9.click('staffmenu'); T9.click('go', 'vitals'); T9.click('staffmenu'); T9.click('talk-self');
  T9.has('data-act="lang" data-val="ur"', 'Selbstauskunft ohne gewählte Sprache: Sprachwahl der Person erscheint');
  T9.hasNot(escHtml(C.P.consent_title.en), 'Selbstauskunft ohne gewählte Sprache: keine Einwilligung auf Englisch');
  T9.click('lang', 'de');
  T9.has('Ihre Sprache: Deutsch. Stimmt das?', 'Selbstauskunft ohne gewählte Sprache: danach die Sprachbestätigung');
  T9.click('langconfirm', 'yes'); T9.click('back');
  T9.has('Ihre Sprache: Deutsch. Stimmt das?', 'Zurück von der Einwilligung: Sprachbestätigung');
  T9.hasNot('class="failbar"', 'Selbstauskunft ohne gewählte Sprache: kein Fehler auf dem Weg');

  // Bildschirm wach halten: nur auf Seiten der Person, höchstens fünf Minuten nach dem letzten Tipp
  const W = boot({ wake: true, timers: true });
  W.click('toggle', 'tts'); W.click('toggle', 'tts');
  ok(!W.wakeReq, 'Wachhalten: ohne Fall nicht');
  W.click('new-self');
  ok(W.wakeReq === 1, 'Wachhalten: mit der ersten Seite der Person');
  W.click('lang', 'de'); W.click('langconfirm', 'yes');
  ok(W.wakeReq === 1 && !W.wakeRel, 'Wachhalten: bleibt über die Seiten der Person bestehen');
  W.click('staffmenu');
  ok(W.wakeRel === 1, 'Wachhalten: auf Seiten des Personals aufgehoben');
  W.click('menu-back');
  ok(W.wakeReq === 2, 'Wachhalten: zurück bei der Person wieder angefordert');
  W.runTimers();
  ok(W.wakeRel === 2, 'Wachhalten: nach der Frist ohne Tipp aufgehoben');
  W.click('consent', 'yes');
  ok(W.wakeReq === 3, 'Wachhalten: der nächste Tipp fordert es wieder an');
  W.sandbox.document.visibilityState = 'hidden';
  W.doc.visibilitychange();
  ok(W.wakeRel === 3, 'Wachhalten: Fenster im Hintergrund hebt es auf');
  W.sandbox.document.visibilityState = 'visible';
  W.doc.visibilitychange();
  ok(W.wakeReq === 4, 'Wachhalten: Fenster wieder vorn fordert es neu an');
  W.click('staffmenu'); W.click('end'); W.click('dlg-yes');
  ok(W.wakeRel === 4, 'Wachhalten: mit dem Ende des Falls aufgehoben');
  const W2 = boot({ wake: true, timers: true, search: '?self=1' });
  W2.click('lang', 'de'); W2.click('langconfirm', 'yes');
  ok(!W2.wakeReq, 'Wachhalten: nicht auf dem eigenen Handy');
}

// ---------- 6l. Erster Eindruck: Startsprache, Sprachleiste, Startseite, Wortlaut (seit v0.10.0) ----------
{
  const startseite = { ar: 'data-act="staffLang" data-val="ar" lang="ar" aria-pressed="true"', en: 'data-act="staffLang" data-val="en" lang="en" aria-pressed="true"', de: 'data-act="staffLang" data-val="de" lang="de" aria-pressed="true"' };
  // Startsprache des Personals nach der Sprache des Browsers
  boot({ lang: 'ar-SA' }).has(startseite.ar, 'Startsprache: arabischer Browser beginnt auf Arabisch');
  boot({ lang: 'en-US' }).has(startseite.en, 'Startsprache: englischer Browser beginnt auf Englisch');
  boot({ lang: 'fr-FR' }).has(startseite.en, 'Startsprache: jede andere Sprache beginnt auf Englisch');
  boot({ lang: 'ur-PK' }).has(startseite.en, 'Startsprache: Urdu im Browser beginnt auf Englisch (keine Sprache des Personals)');
  boot({ lang: 'de-AT' }).has(startseite.de, 'Startsprache: deutscher Browser beginnt auf Deutsch');
  boot({ lang: 'ar-SA', store: { 'sila.staffLang': 'en' } }).has(startseite.en, 'Startsprache: eine frühere Wahl geht dem Browser vor');
  boot({ lang: 'ar-SA', search: '?staff=de' }).has(startseite.de, 'Startsprache: die Angabe in der Adresse geht allem vor');
  // die Wahl bleibt über den Fall hinaus
  const E = boot({ lang: 'en-US' });
  E.click('new-talk'); E.click('lang', 'ur'); E.click('to-summary'); E.click('end'); E.click('dlg-yes');
  E.has(startseite.en, 'Startsprache: nach dem Fall weiter Englisch');
  // Deutsch steht nur in der Sprachleiste, wenn es gilt oder der Browser deutsch ist
  E.hasNot('data-act="staffLang" data-val="de"', 'Sprachleiste: kein Deutsch bei englischem Browser');
  boot({ lang: 'ar-SA' }).hasNot('data-act="staffLang" data-val="de"', 'Sprachleiste: kein Deutsch bei arabischem Browser');
  boot({ lang: 'ar-SA', search: '?staff=de' }).has('data-act="staffLang" data-val="de"', 'Sprachleiste: Deutsch, wenn die Adresse es verlangt');
  boot({ lang: 'en-US', store: { 'sila.staffLang': 'de' } }).has('data-act="staffLang" data-val="de"', 'Sprachleiste: Deutsch, wenn es früher gewählt wurde');
  boot().has('data-act="staffLang" data-val="de"', 'Sprachleiste: Deutsch bei deutschem Browser');
  const E2 = boot({ lang: 'en-US' });
  E2.click('staffLang', 'ar');
  E2.has(startseite.ar, 'Sprachleiste: Wechsel auf Arabisch');
  E2.has('data-act="staffLang" data-val="en"', 'Sprachleiste: Englisch bleibt wählbar');
  // Seitentitel in der Sprache des Personals
  ok(boot({ lang: 'en-US' }).sandbox.document.title === C.S.doc_title.en, 'Seitentitel auf Englisch');
  ok(boot().sandbox.document.title === C.S.doc_title.de, 'Seitentitel auf Deutsch');
  // Startseite: zwei große Karten für die Notaufnahme; das Satzbuch steht unter „Weiteres"
  const H0 = boot();
  ok(H0.html().split('class="mode"').length === 3, 'Startseite: zwei große Karten (Selbstauskunft, Gespräch)');
  H0.has('class="navrow" data-act="new-field"', 'Startseite: Satzbuch für Freiwillige unter „Weiteres"');
  H0.has(escHtml(C.S.row_field.de), 'Startseite: Beschriftung des Satzbuchs');
  H0.click('new-field'); H0.click('lang', 'ur');
  H0.has(escHtml(C.S.t_field_note.de), 'Satzbuch für Freiwillige lässt sich weiter starten');
  // Wortlaut: „Gespräch beginnen", solange keins geführt wurde, danach „fortsetzen"
  const G = boot();
  G.click('new-talk'); G.click('lang', 'de'); G.click('staffmenu'); G.click('go', 'vitals');
  G.has(escHtml(C.S.to_talk_start.de), 'Vitalzeichen ohne bisheriges Gespräch: „Gespräch beginnen"');
  G.click('to-talk'); G.click('tans', 't_understand|yes'); G.click('staffmenu'); G.click('go', 'vitals');
  G.has(escHtml(C.S.to_talk.de), 'Vitalzeichen nach einer Antwort im Gespräch: „Gespräch fortsetzen"');
  // „Über Sila": die rückbestätigten Angaben stimmen mit der Liste der Sicherheitsfragen überein
  ok(!/fasting|Fasten/.test(C.S.ab_7x.en + C.S.ab_7x.de) && /conditions/.test(C.S.ab_7x.en) && /Vorerkrankungen/.test(C.S.ab_7x.de), '„Über Sila" nennt Vorerkrankungen und nicht mehr das Fasten als rückbestätigt');
  ok(Object.keys(C.Q).filter(k => C.Q[k].safety).join() === 'allergy,allergy_what,meds,meds_what,cond,preg', 'rückbestätigt werden Allergien, Medikamente, Vorerkrankungen und Schwangerschaft (passt zu „Über Sila")');
  // ein Wort je Sache: in den Texten für das Personal heißt es „Sätze", nicht „Phrasen" („Satzbuch" bleibt)
  const phr = Object.keys(C.S).filter(k => /\bPhrasen\b/.test(C.S[k].de) || /\bphrases\b/i.test(C.S[k].en));
  ok(phr.length === 0, 'Texte für das Personal ohne „Phrasen"/„phrases": ' + phr.join(', '));
}

// ---------- 6m. Fassung sichtbar, Gerätecheck, Kopie als Text (seit v0.10.0) ----------
{
  const stimmen = [{ name: 'Lokal Deutsch', lang: 'de-DE', localService: true, default: true }, { name: 'Netz Französisch Google', lang: 'fr-FR', localService: false }];
  const ver = '<span class="ver" dir="ltr">Sila ' + C.VERSION + '</span>';
  const K = boot({ voices: stimmen, clipboard: true, caches: 45 });
  K.has(ver, 'Fassung in der Fußzeile der Startseite');
  K.click('go', 'check');
  K.has(escHtml(C.S.check_title.de) + '</h1>', 'Gerätecheck öffnet sich');
  K.has('>Sila ' + C.VERSION + '</span>', 'Gerätecheck nennt die Fassung');
  K.has('bereit: 45 Dateien dieser Fassung im Speicher', 'Gerätecheck: Zahl der Dateien im Offline-Speicher');
  K.has(escHtml(C.S.check_camera.de), 'Gerätecheck: Zeile zum Lesen mit der Kamera');
  K.has(escHtml(C.S.check_no.de), 'Gerätecheck: ohne Kamera-Lesen steht „nicht möglich"');
  K.has('1024 × 768', 'Gerätecheck: Bildschirmmaße');
  K.has('1 von 10 Sprachen', 'Gerätecheck: Stand der Stimmen');
  ok(K.html().split('<strong>' + escHtml(C.S.voices.de) + '</strong>').length === 2, 'Gerätecheck: Der Stand der Stimmen steht einmal da, nicht doppelt');
  K.hasNot(escHtml(C.S.copied.de), 'Gerätecheck: vor dem Kopieren keine Meldung');
  K.click('copy-check');
  ok(typeof K.clip === 'string' && K.clip.indexOf(C.S.version_lbl.de + ': Sila ' + C.VERSION) === 0, 'Gerätecheck kopieren: beginnt mit der Fassung');
  ok(/Offline-Speicher: bereit: 45 Dateien/.test(K.clip) && /Deutsch: Lokal Deutsch \(auf dem Gerät\)/.test(K.clip) && /Urdu[^\n]*: –/.test(K.clip), 'Gerätecheck kopieren: Offline-Stand und Stimme je Sprache');
  ok(!/[<>]/.test(K.clip) && !/&[a-z]+;/.test(K.clip), 'Gerätecheck kopieren: reiner Text ohne HTML');
  K.has(escHtml(C.S.copied.de), 'Gerätecheck: Meldung nach dem Kopieren');
  K.click('toggle', 'netvoice');
  K.has('2 von 10 Sprachen', 'Gerätecheck: Schalter wirkt auf den Stand der Stimmen');
  K.click('go', 'home'); K.click('go', 'check');
  K.hasNot(escHtml(C.S.copied.de), 'Gerätecheck: Meldung verschwindet beim Seitenwechsel');
  // Offline-Speicher nicht eingerichtet, Browser ohne Speicher, Browser ohne Zwischenablage
  const K0 = boot({ caches: 0 }); K0.click('go', 'check');
  K0.has(escHtml(C.S.check_offline_none.de), 'Gerätecheck: Speicher nicht eingerichtet');
  const K1 = boot(); K1.click('go', 'check');
  K1.has(escHtml(C.S.persist_na.de), 'Gerätecheck: Browser ohne Offline-Speicher');
  K1.click('copy-check');
  K1.has(escHtml(C.S.copy_failed.de), 'Gerätecheck: ohne Zwischenablage eine ehrliche Meldung');
  // Seiten der Person tragen die Fassung ebenfalls
  const KP = boot(); KP.click('new-self');
  KP.has(ver, 'Fassung in der Fußzeile der Seiten der Person');

  // Übergabe: Datum, Fassung und Kopie als Text
  const U = boot({ clipboard: true });
  U.click('new-self'); U.click('lang', 'de'); U.click('langconfirm', 'yes'); U.click('consent', 'yes'); U.click('sex', 'f');
  U.click('sym', 'sym_heat'); U.click('sym-done'); U.click('ans', 'on_hour'); U.click('staffmenu'); U.click('to-summary');
  ok(/<dt>Beginn und Dauer<\/dt><dd>\d{2}\.\d{2}\.\d{4}, \d{2}:\d{2} · /.test(U.html()), 'Übergabe: Zeile „Beginn und Dauer" trägt das Datum');
  U.has('<dt>' + C.S.version_lbl.de + '</dt><dd>Sila ' + C.VERSION + '</dd>', 'Übergabe nennt die Fassung');
  U.has('data-act="copy-summary"', 'Übergabe: Knopf „Als Text kopieren"');
  U.click('copy-summary');
  const t = U.clip || '';
  ok(t.indexOf(C.S.summary_title.de) === 0 && /Fall [A-Z]{3}\d{3}/.test(t.split('\n')[0]), 'Übergabe kopieren: erste Zeile mit Titel und Fall-Code');
  ok(t.indexOf(C.S.sum_main.de + ': ' + C.P.sym_heat.de) > 0, 'Übergabe kopieren: Hauptproblem');
  ok(t.indexOf(C.S.sum_open.de) > 0 && /\n- Selbstauskunft nicht abgeschlossen/.test(t), 'Übergabe kopieren: „Noch zu klären" als Aufzählung');
  ok(/\nBeginn: vor weniger als einer Stunde|\n[^\n]*: [^\n]*Stunde/.test(t), 'Übergabe kopieren: Antworten als „Bezeichnung: Wert"');
  ok(t.indexOf(C.S.version_lbl.de + ': Sila ' + C.VERSION) > 0, 'Übergabe kopieren: Fassung');
  ok(!/[<>]/.test(t) && !/&[a-z#0-9]+;/.test(t) && !/\n{3,}/.test(t), 'Übergabe kopieren: reiner Text ohne HTML und ohne Leerzeilen-Haufen');
  ok(t.indexOf(C.S.sum_note.de) > 0, 'Übergabe kopieren: Hinweis „Demo, nicht validiert" steht am Ende');
  U.has(escHtml(C.S.copied_sum.de), 'Übergabe: Meldung nach dem Kopieren nennt die Gesundheitsangaben');
  U.click('go', 'vitals'); U.click('staffmenu'); U.click('to-summary');
  U.hasNot(escHtml(C.S.copied_sum.de), 'Übergabe: Meldung verschwindet beim Seitenwechsel');
  // Kopie auf Arabisch: gleiche Stücke in der Sprache des Personals
  const UA = boot({ clipboard: true, search: '?staff=ar' });
  UA.click('sample'); UA.click('copy-summary');
  ok((UA.clip || '').indexOf(C.S.summary_title.ar) === 0 && UA.clip.indexOf('HKT472') > 0, 'Übergabe kopieren auf Arabisch: Titel und Fall-Code');

  // Die Fassung steht nur in content.js: keine zweite, abweichende Angabe in anderen Dateien
  for (const f of ['index.html', 'manifest.webmanifest']) {
    ok(!/\bv\d+\.\d+/.test(fs.readFileSync(path.join(root, f), 'utf8')), f + ' nennt keine eigene Fassungsnummer');
  }
  for (const f of ['app.js', 'content.js', 'styles.css', 'tools/flowtest.js']) {
    ok(!/\bv\d+\.\d+/.test(fs.readFileSync(path.join(root, f), 'utf8').split('\n').slice(0, 3).join('\n')), 'Kopf von ' + f + ' nennt keine eigene Fassungsnummer');
  }
}

// ---------- 6n. Der laufende Fall übersteht ein Neuladen (seit v0.10.0) ----------
{
  const gesichert = ctx => (ctx.session['sila.case'] ? JSON.parse(ctx.session['sila.case']) : null);
  // neuladen: dieselbe Sitzung (dasselbe Fenster), neue Seite
  const neuladen = (ctx, extra) => boot(Object.assign({ session: ctx.session, store: ctx.store }, extra || {}));
  const R = boot();
  ok(!gesichert(R), 'Startseite: nichts gesichert');
  R.click('new-self');
  ok(gesichert(R) && gesichert(R).st.screen === 'lang', 'Fall begonnen: gesichert');
  R.click('lang', 'de'); R.click('langconfirm', 'yes'); R.click('consent', 'yes'); R.click('sex', 'f');
  R.click('sym', 'sym_heat'); R.click('sym-done'); R.click('ans', 'on_hour');
  const frage = R.html();
  const code = (frage.match(/Fall ([A-Z]{3}\d{3})/) || [])[1] || gesichert(R).st.code;
  // Neuladen mitten in der Selbstauskunft: dieselbe Frage, dieselben Angaben
  const R2 = neuladen(R);
  ok(R2.html() === frage, 'Neuladen mitten in der Selbstauskunft: dieselbe Seite steht wieder da');
  R2.click('staffmenu'); R2.click('to-summary');
  R2.has('Fall ' + code, 'nach dem Neuladen: derselbe Fall-Code');
  R2.has(escHtml(C.P.on_hour.de), 'nach dem Neuladen: die Antwort von vorher steht in der Übergabe');
  R2.has('<dt>' + C.S.sum_restored.de + '</dt><dd>1 Mal', 'Übergabe vermerkt das Neuladen');
  // zweites Neuladen auf der Übergabe: zählt weiter
  const R3 = neuladen(R2);
  R3.has('<dt>' + C.S.sum_restored.de + '</dt><dd>2 Mal', 'zweites Neuladen: Zähler steht auf 2');
  R3.has(escHtml(C.S.summary_title.de), 'Neuladen auf der Übergabe: Übergabe steht wieder da');
  // getippte Vitalzeichen überstehen das Neuladen
  R3.click('go', 'vitals'); R3.type('data-vital', 'temp', '38.4');
  const R4 = neuladen(R3);
  R4.has('value="38.4"', 'Neuladen bei den Vitalzeichen: getippter Wert steht wieder da');
  // offene Rückbestätigung übersteht das Neuladen
  const B = boot();
  B.click('new-self'); B.click('lang', 'de'); B.click('langconfirm', 'yes'); B.click('consent', 'yes'); B.click('sex', 'm');
  B.click('sym', 'sym_other'); B.click('sym-done');
  let guard = 0;
  while (B.html().indexOf('Haben Sie eine Allergie') < 0 && guard++ < 40) {
    const m = B.html().match(/data-act="(ans|info-ok|free-skip)"(?: data-val="([^"]*)")?/);
    if (!m) { B.click('sel', 'unknown'); B.click('sel-done'); } else B.click(m[1], m[2]);
  }
  B.click('ans', 'yes');
  B.has('Ihre Antwort: Ja. Stimmt das?', 'Rückbestätigung offen');
  const pend = B.html();
  const B2 = neuladen(B);
  ok(B2.html() === pend, 'Neuladen in der Rückbestätigung: dieselbe Rückfrage steht wieder da');
  B2.click('confirm', 'yes');
  B2.hasNot('Ihre Antwort: Ja. Stimmt das?', 'nach dem Neuladen lässt sich die Rückbestätigung beantworten');
  // Fall beenden löscht die Sicherung
  R4.click('staffmenu'); R4.click('end'); R4.click('dlg-yes');
  ok(!gesichert(R4), '„Fall beenden" löscht den gesicherten Fall');
  neuladen(R4).has('data-act="new-self"', 'nach „Fall beenden" und Neuladen: Startseite');
  // nach 60 Minuten ohne Tipp verfällt die Sicherung
  const alt = boot(); alt.click('new-talk'); alt.click('lang', 'ur'); alt.click('tans', 't_understand|yes');
  const o = gesichert(alt); o.at = Date.now() - 61 * 60 * 1000; alt.session['sila.case'] = JSON.stringify(o);
  const alt2 = neuladen(alt);
  alt2.has('data-act="new-self"', 'gesicherter Fall älter als 60 Minuten: Startseite');
  ok(!gesichert(alt2), 'gesicherter Fall älter als 60 Minuten: gelöscht');
  o.at = Date.now() - 59 * 60 * 1000; alt.session['sila.case'] = JSON.stringify(o);
  neuladen(alt).has('data-act="tplay"', 'gesicherter Fall jünger als 60 Minuten: wird fortgesetzt');
  // beschädigt, fremde Fassung, unbekannte Seite, fremde Felder: nie ein Fehler, immer die Startseite
  const fremde = [
    ['beschädigt', '{"v":'],
    ['kein Objekt', '"abc"'],
    ['andere Fassungsreihe', JSON.stringify(Object.assign({}, o, { at: Date.now(), v: '0.0.1' }))],
    ['Fassung ohne drei Zahlen', JSON.stringify(Object.assign({}, o, { at: Date.now(), v: C.VERSION.split('.').slice(0, 2).join('.') }))],
    ['unbekannte Seite', JSON.stringify(Object.assign({}, o, { at: Date.now(), st: Object.assign({}, o.st, { screen: 'gibtsnicht' }) }))],
    ['falscher Fall-Code', JSON.stringify(Object.assign({}, o, { at: Date.now(), st: Object.assign({}, o.st, { code: '<b>x</b>' }) }))],
    ['unbekannte Sprache', JSON.stringify(Object.assign({}, o, { at: Date.now(), st: Object.assign({}, o.st, { selLang: 'xx' }) }))],
    ['Zeit in der Zukunft', JSON.stringify(Object.assign({}, o, { at: Date.now() + 3600000 }))]
  ];
  for (const [was, text] of fremde) {
    const x = boot({ session: { 'sila.case': text } });
    x.has('data-act="new-self"', 'gesicherter Fall ' + was + ': Startseite');
    x.hasNot('class="failbar"', 'gesicherter Fall ' + was + ': kein Fehler');
    ok(!x.session['sila.case'], 'gesicherter Fall ' + was + ': gelöscht');
  }
  // kleine neue Fassung derselben Reihe (im Hintergrund übernommen, dann neu geladen): Der Fall bleibt
  const reihe = C.VERSION.split('.');
  const nachbar = JSON.stringify(Object.assign({}, o, { at: Date.now(), v: reihe[0] + '.' + reihe[1] + '.' + (Number(reihe[2]) + 7) }));
  boot({ session: { 'sila.case': nachbar } }).has('data-act="tplay"', 'gesicherter Fall aus derselben Fassungsreihe: wird fortgesetzt');
  // ein fremdes Feld im gesicherten Fall wird nicht übernommen
  const mit = JSON.parse(JSON.stringify(Object.assign({}, o, { at: Date.now() })));
  mit.st.fremdesFeld = '<script>x</script>';
  const M2 = boot({ session: { 'sila.case': JSON.stringify(mit) } });
  M2.has('data-act="tplay"', 'gesicherter Fall mit fremdem Feld: wird fortgesetzt');
  ok(!('fremdesFeld' in gesichert(M2).st), 'gesicherter Fall: ein fremdes Feld wird nicht übernommen');
  // nicht gesichert werden: Beispielfall, Satzbuch für Helfer, Schauseiten, eigenes Handy
  const S1 = boot(); S1.click('sample');
  ok(!gesichert(S1), 'Beispielfall: nicht gesichert');
  const S2 = boot(); S2.click('new-field'); S2.click('lang', 'ur');
  ok(!gesichert(S2), 'Satzbuch für Helfer: nicht gesichert (keine Falldaten)');
  const S3 = boot({ search: '?demo=q&q=age&lang=de' }); S3.click('ans', 'age_65');
  ok(!gesichert(S3), 'Schauseite: nicht gesichert');
  const S4 = boot({ search: '?self=1' }); S4.click('lang', 'de'); S4.click('langconfirm', 'yes');
  ok(!gesichert(S4), 'eigenes Handy: kein gesicherter Fall unter diesem Schlüssel');
  // eine Schauseite setzt keinen gesicherten Fall fort und löscht ihn auch nicht
  const D1 = boot(); D1.click('new-talk'); D1.click('lang', 'de'); D1.click('tans', 't_understand|yes');
  const D2 = neuladen(D1, { search: '?demo=home' });
  D2.has('data-act="new-self"', 'Schauseite: zeigt die Startseite, nicht den gesicherten Fall');
  // die Sprache des Personals und der Frauenbereich des Falls bleiben
  const F1 = boot({ store: { 'sila.women': '1' }, search: '?staff=en' });
  F1.click('new-self'); F1.click('lang', 'ur'); F1.click('langconfirm', 'yes');
  const F2 = neuladen(F1, { search: '?staff=en' });
  F2.click('staffmenu'); F2.click('to-summary');
  F2.has(escHtml(C.S.summary_title.en), 'nach dem Neuladen: Sprache des Personals bleibt');
  F2.has(escHtml(C.S.sum_women.en), 'nach dem Neuladen: Frauenbereich des Falls bleibt');
}

// ---------- 6o. Gespräch und Übergabe sagen genauer, was geschah (seit v0.10.0) ----------
{
  const alle = C.LANGS.map(l => l.bcp);
  const offen = escHtml(C.S.t_asked_noans.de);
  // Frage abgespielt, keine Antwort getippt: Karte und Übergabe sagen es
  const Q1 = boot({ voices: alle });
  Q1.click('new-talk'); Q1.click('lang', 'ur');
  Q1.hasNot(offen, 'Gespräch: vor dem Abspielen kein Vermerk');
  Q1.click('tplay', 't_understand');
  Q1.has('class="askedmark">' + offen, 'Gespräch: abgespielte Frage ohne Antwort trägt den Vermerk an der Karte');
  Q1.click('tplay', 't_understand');
  ok(Q1.html().split('class="askedmark"').length === 2, 'Gespräch: zweimal abgespielt, ein Vermerk');
  Q1.click('to-summary');
  Q1.has('<li>' + escHtml(C.P.t_understand.de) + ' ' + offen + '</li>', 'Übergabe: abgespielte Frage ohne Antwort steht unter „Noch zu klären"');
  Q1.click('to-talk'); Q1.click('tans', 't_understand|yes');
  Q1.hasNot(offen, 'Gespräch: mit getippter Antwort verschwindet der Vermerk');
  Q1.click('to-summary');
  Q1.hasNot(offen, 'Übergabe: mit getippter Antwort kein offener Punkt mehr');
  Q1.click('to-talk'); Q1.click('tans', 't_understand|yes');
  Q1.has('class="askedmark">' + offen, 'Gespräch: Antwort zurückgenommen, der Vermerk steht wieder da');
  // ein Satz ohne Antwort (kein Fragesatz) bekommt den Vermerk nie
  Q1.click('tplay', 't_hello');
  ok(Q1.html().split('class="askedmark"').length === 2, 'Gespräch: ein Satz ohne Antwort zählt nicht als offene Frage');
  // Gerät ohne Stimme: Abspielen fragt nichts, Zeigen schon
  const Q2 = boot({ voices: ['de-DE'] });
  Q2.click('new-talk'); Q2.click('lang', 'ur');
  Q2.has('class="ph ph-mute"', 'Gespräch ohne Stimme: Karten zeigen „Der Person zeigen" als Hauptknopf');
  Q2.click('tplay', 't_understand');
  Q2.hasNot(offen, 'Gespräch ohne Stimme: stummes Abspielen gilt nicht als gefragt');
  Q2.click('tshow', 't_understand'); Q2.click('tshow-back');
  Q2.has('class="askedmark">' + offen, 'Gespräch ohne Stimme: gezeigte Frage ohne Antwort trägt den Vermerk');
  const Q3 = boot({ voices: alle }); Q3.click('new-talk'); Q3.click('lang', 'ur');
  Q3.hasNot('ph-mute', 'Gespräch mit Stimme: Karten wie bisher');
  // gesagt oder gezeigt
  Q3.click('tshow', 't_hello'); Q3.click('tshow-back');
  Q3.has('✓ ' + C.S.t_shown.de, 'nur gezeigter Satz: „gezeigt"');
  Q3.click('tplay', 't_hello');
  Q3.has('✓ ' + C.S.t_said.de, 'danach abgespielt: „gesagt"');
  Q3.hasNot('✓ ' + C.S.t_shown.de, 'abgespielt geht vor gezeigt');
  Q3.click('tshow', 't_hello'); Q3.click('tshow-back');
  Q3.has('✓ ' + C.S.t_said.de, 'einmal abgespielt bleibt abgespielt');
  // Sprachwechsel mitten im Gespräch steht in der Übergabe
  const W1 = boot();
  W1.click('new-talk'); W1.click('lang', 'ur'); W1.click('tans', 't_understand|yes');
  W1.raw('lang', 'ar');
  W1.click('to-summary');
  W1.has('<dt>' + C.S.sum_lang_switch.de + '</dt><dd>Urdu', 'Übergabe: Sprachwechsel vermerkt');
  ok(/Urdu[^<]*→ Arabisch[^<]*\(\+\d+:\d\d\)/.test(W1.html()), 'Übergabe: Sprachwechsel nennt von, nach und Zeitpunkt');
  const W2 = boot();
  W2.click('new-talk'); W2.click('lang', 'ur'); W2.raw('lang', 'ar'); W2.click('tans', 't_understand|yes'); W2.click('to-summary');
  W2.hasNot(escHtml(C.S.sum_lang_switch.de), 'Sprachwechsel vor der ersten Antwort: kein Vermerk nötig');
  // Einlesen: Beginn und Dauer vom Handy stehen neben dem Einlesen
  const code = { v: 1, app: 'sila-demo-test', id: 'AB12', l: 'ur', ui: 'ur', x: 'f', xb: 1, m: ['self'], t: '2026-12-28T03:00Z', d: 250, c: ['heat'], a: { onset: 'on_hour' }, s: { allergy: ['no', 1] } };
  const I1 = boot();
  I1.click('go', 'scan'); I1.scanText = JSON.stringify(code); I1.click('scan-load'); I1.click('to-summary');
  ok(new RegExp('<dt>' + C.S.sum_own_time.de + '</dt><dd>\\d{2}\\.12\\.2026, \\d{2}:00 · 4:10 ').test(I1.html()), 'Übergabe nach dem Einlesen: wann und wie lange am Handy ausgefüllt');
  I1.has('<dt>' + C.S.sum_time_read.de + '</dt>', 'Übergabe nach dem Einlesen: die zweite Zeit heißt „Auf diesem Gerät eingelesen"');
  I1.hasNot('<dt>' + C.S.sum_time.de + '</dt>', 'Übergabe nach dem Einlesen: nicht „Beginn und Dauer"');
  I1.has('✓ ' + C.S.confirmed_code.de, 'Übergabe nach dem Einlesen: Bestätigung als Angabe aus dem Code');
  // unbrauchbare Zeitangaben im Code werden nicht übernommen
  for (const bad of [{ t: '<b>x</b>', d: 250 }, { t: '2026-13-45T99:99Z', d: -5 }, { t: 12345, d: '250' }, { t: null, d: null }]) {
    const I2 = boot();
    I2.click('go', 'scan'); I2.scanText = JSON.stringify(Object.assign({}, code, bad)); I2.click('scan-load'); I2.click('to-summary');
    I2.hasNot('<dt>' + C.S.sum_own_time.de + '</dt>', 'Einlesen: unbrauchbare Zeit vom Handy (' + JSON.stringify(bad.t) + ') wird nicht gezeigt');
    I2.hasNot('<b>x</b>', 'Einlesen: kein fremdes HTML aus der Zeitangabe');
    I2.hasNot('NaN', 'Einlesen: keine unsinnigen Werte aus der Zeitangabe');
  }
  // am Tablet erfasste Bestätigung heißt weiter „von der Person bestätigt"
  const T1 = boot(); T1.click('sample');
  T1.has('✓ ' + C.S.confirmed.de, 'am Gerät erfasst: „von der Person bestätigt"');
  T1.hasNot(C.S.confirmed_code.de, 'am Gerät erfasst: kein Vermerk „laut Code"');
}

// ---------- 6p. Rückmeldung, Schutzregel, Einlesen, Hilfsmittel (seit v0.10.0) ----------
{
  // Rückmeldung auf der Seite „Was Sila mitbringt": eine Adresse, kein Formular
  const A1 = boot();
  A1.click('go', 'about');
  ok(Array.isArray(C.FEEDBACK) && C.FEEDBACK.length === 2, 'Adresse für Rückmeldungen steht in zwei Teilen in content.js');
  const mail = C.FEEDBACK.join('@');
  A1.has('<a href="mailto:' + mail + '?subject=' + encodeURIComponent('Sila ' + C.VERSION) + '"', 'Über Sila: Rückmeldung als Mail-Link mit der Fassung im Betreff');
  A1.has(escHtml(C.S.ab_feedback.de), 'Über Sila: Beschriftung der Rückmeldung');
  A1.hasNot('<form', 'Über Sila: kein Formular');
  ok(fs.readFileSync(path.join(root, 'content.js'), 'utf8').indexOf(mail) < 0, 'die Adresse liegt nicht als fertige Adresse im Quelltext');
  ok(html().indexOf(mail) < 0, 'die Adresse steht nur auf der Seite „Was Sila mitbringt", nicht auf der Startseite');

  // Testprotokoll nur im Testbetrieb
  const X1 = boot(); X1.click('sample');
  X1.hasNot('data-act="export"', 'Übergabe: kein Knopf „Testprotokoll" im normalen Betrieb');
  X1.raw('export');
  X1.hasNot('class="failbar"', 'Testprotokoll ohne Testbetrieb: der Aufruf bewirkt nichts');
  const X2 = boot({ search: '?test=1' }); X2.click('sample');
  X2.has('data-act="export"', 'Übergabe: Knopf „Testprotokoll" mit ?test=1');
  boot({ search: '?self=1&test=1' }).hasNot('data-act="export"', 'eigenes Handy: nie ein Testprotokoll');

  // Seite „Einlesen": eingefügter Text und Hinweis
  const E1 = boot();
  E1.click('go', 'scan');
  E1.hasNot(escHtml(C.S.scan_bad.de), 'Einlesen: zu Beginn kein Hinweis');
  E1.scanText = 'kein <b>Code</b>';
  E1.click('scan-load');
  E1.has(escHtml(C.S.scan_bad.de), 'Einlesen: falscher Code wird gemeldet');
  E1.has('>kein &lt;b&gt;Code&lt;/b&gt;</textarea>', 'Einlesen: der eingefügte Text bleibt nach der Meldung stehen (maskiert)');
  E1.click('staffLang', 'en');
  E1.has('>kein &lt;b&gt;Code&lt;/b&gt;</textarea>', 'Einlesen: der eingefügte Text übersteht den Sprachwechsel');
  E1.click('go', 'home'); E1.click('go', 'scan');
  E1.hasNot(escHtml(C.S.scan_bad.en), 'Einlesen: nach dem Verlassen steht der alte Hinweis nicht wieder da');
  E1.hasNot('kein &lt;b&gt;', 'Einlesen: nach dem Verlassen ist der eingefügte Text weg');
  // Kamera nicht erlaubt: eigener Hinweis, nicht „kein gültiger Code"
  const E2 = boot({ camera: 'denied' });
  E2.click('go', 'scan');
  E2.has('data-act="scan-start"', 'Einlesen mit Kamera: Knopf zum Starten');
  E2.click('scan-start');
  E2.has(escHtml(C.S.scan_cam.de), 'Einlesen: verweigerte Kamera bekommt einen eigenen Hinweis');
  E2.hasNot(escHtml(C.S.scan_bad.de), 'Einlesen: verweigerte Kamera heißt nicht „kein gültiger Code"');

  // Hilfsmittel: Namen, Rollen, Beschriftung der Rückfrage
  const Z1 = boot();
  Z1.has('data-act="toggle" data-val="women" aria-pressed="false" aria-label="' + escHtml(C.S.women_mode.de) + '"', 'Schalter trägt den Namen der Einstellung');
  Z1.click('new-self'); Z1.click('lang', 'de'); Z1.click('langconfirm', 'yes'); Z1.click('consent', 'yes'); Z1.click('sex', 'f');
  Z1.click('sym', 'sym_heat'); Z1.click('sym-done');
  ok(/class="prog"[^>]*role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="\d+"/.test(Z1.html()), 'Fortschritt mit Rolle und Wert');
  Z1.click('staffmenu'); Z1.click('end');
  Z1.has('role="alertdialog" aria-modal="true" aria-labelledby="dlg-text"><p id="dlg-text">', 'Rückfrage ist beschriftet');
  // Escape bricht die Rückfrage ab
  let verhindert = false;
  Z1.listeners.keydown({ key: 'Escape', preventDefault() { verhindert = true; }, target: { matches: () => false } });
  Z1.hasNot('role="alertdialog"', 'Escape bricht die Rückfrage ab');
  ok(verhindert, 'Escape: die Taste wird verbraucht');
  Z1.has(escHtml(C.S.staff_menu.de), 'Escape: der Fall bleibt bestehen');
  // Eingabefelder ohne Vorschläge und ohne Rechtschreibprüfung
  Z1.click('go', 'vitals');
  ok((Z1.html().match(/data-vital="[a-z0-9]+" value="[^"]*" autocomplete="off"/g) || []).length === 6, 'Vitalzeichen: sechs Felder ohne Vorschläge des Browsers');
  Z1.click('staffmenu'); Z1.click('to-summary');
  Z1.has('data-field="triageCat" value="" autocomplete="off" spellcheck="false"', 'Übergabe: Feld der Kategorie ohne Vorschläge');

  // index.html: Schutzregel und kein Verweis nach außen
  const idx = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const csp = (idx.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
  ok(/default-src 'self'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'none'/.test(csp) && /form-action 'none'/.test(csp), 'index.html: Schutzregel erlaubt nur eigene Dateien');
  ok(!/script-src[^;]*unsafe/.test(csp) && !/default-src[^;]*(unsafe|\*|https?:)/.test(csp), 'index.html: Schutzregel ohne Ausnahme für Skripte');
  ok(/name="referrer" content="no-referrer"/.test(idx), 'index.html: kein Verweis auf die eigene Adresse nach außen');
  ok(!/<script(?![^>]*\ssrc=)[^>]*>/.test(idx) && !/\son[a-z]+="/.test(idx), 'index.html: kein eingebettetes Skript');
  ok(!/(src|href)="(https?:)?\/\//.test(idx), 'index.html: lädt nichts von einer fremden Adresse');
  ok(!/id="app"[^>]*aria-live/.test(idx), 'index.html: die ganze Seite wird nicht mehr bei jedem Tipp angesagt');
  // der Code der App erzeugt weder eingebettete Skripte noch Ereignis-Attribute (sonst griffe die Schutzregel)
  const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  ok(!/<script/.test(appSrc) && !/\son(click|load|error)=/.test(appSrc) && !/\beval\(|new Function\(/.test(appSrc), 'app.js: kein eingebettetes Skript, kein eval');
}

// ---------- 6q. Aufnahmen: vorbereitet, noch leer (seit v0.10.0) ----------
{
  const alle = C.LANGS.map(l => l.bcp);
  ok(Object.keys(C.AUDIO).length === 0, 'AUDIO ist leer: Heute liest überall die Stimme des Geräts');
  const srcs = ctx => ctx.clips.map(a => a.src);
  const fertig = ctx => { const a = ctx.clips[ctx.clips.length - 1]; if (a.onended) a.onended(); };
  const zurEinwilligung = (o, lang) => { const x = boot(o); x.click('new-self'); x.click('lang', lang || 'de'); x.click('langconfirm', 'yes'); return x; };

  // Einwilligung: drei Sätze, drei Aufnahmen nacheinander, keine Stimme des Geräts
  const A1 = zurEinwilligung({ voices: alle, audio: true });
  A1.C.AUDIO.de = { consent_title: 'audio/de/consent_title.mp3', consent_text: 'audio/de/consent_text.mp3', consent_q: 'audio/de/consent_q.mp3' };
  const vorher = A1.spoken || 0;
  A1.click('say', '@screen');
  ok(srcs(A1).join() === 'audio/de/consent_title.mp3', 'Aufnahmen: Die Seite beginnt mit der ersten Aufnahme');
  fertig(A1);
  ok(srcs(A1).length === 2 && srcs(A1)[1] === 'audio/de/consent_text.mp3', 'Aufnahmen: Nach dem Ende folgt die zweite');
  fertig(A1); fertig(A1);
  ok(srcs(A1).join() === 'audio/de/consent_title.mp3,audio/de/consent_text.mp3,audio/de/consent_q.mp3', 'Aufnahmen: drei Sätze der Einwilligung in der richtigen Reihenfolge');
  ok((A1.spoken || 0) === vorher, 'Aufnahmen: Die Stimme des Geräts bleibt dabei still');

  // Fehlt eine Aufnahme mitten in der Reihe, liest die Stimme des Geräts dieses Stück, danach geht es mit Aufnahmen weiter
  const A2 = zurEinwilligung({ voices: alle, audio: true });
  A2.C.AUDIO.de = { consent_title: 't.mp3', consent_q: 'q.mp3' };
  const v2 = A2.spoken || 0;
  A2.click('say', '@screen');
  fertig(A2);
  ok((A2.spoken || 0) === v2 + 1 && A2.said[A2.said.length - 1] === C.P.consent_text.de, 'Aufnahmen: fehlendes Stück liest die Stimme des Geräts');
  ok(srcs(A2).length === 1, 'Aufnahmen: währenddessen läuft keine Aufnahme');
  A2.utter.onend();
  ok(srcs(A2).join() === 't.mp3,q.mp3', 'Aufnahmen: danach geht es mit der nächsten Aufnahme weiter');

  // Aufnahme lässt sich nicht abspielen: Die Stimme des Geräts springt für dieses Stück ein
  const A3 = zurEinwilligung({ voices: alle, audio: 'fail' });
  A3.C.AUDIO.de = { consent_title: 't.mp3', consent_text: 'x.mp3', consent_q: 'q.mp3' };
  const v3 = A3.spoken || 0;
  A3.click('say', '@screen');
  ok((A3.spoken || 0) === v3 + 1 && A3.said[A3.said.length - 1] === C.P.consent_title.de, 'Aufnahmen: scheitert das Abspielen, liest die Stimme des Geräts das Stück');

  // Seitenwechsel hält die laufende Aufnahme an; ein spätes Ende startet nichts mehr
  const A4 = zurEinwilligung({ voices: alle, audio: true });
  A4.C.AUDIO.de = { consent_title: 't.mp3', consent_text: 'x.mp3', consent_q: 'q.mp3' };
  A4.click('say', '@screen');
  const erste = A4.clips[0];
  const endeErste = erste.onended;
  A4.click('consent', 'yes');
  ok(erste.paused === true, 'Aufnahmen: Seitenwechsel hält die laufende Aufnahme an');
  if (endeErste) endeErste();
  ok(A4.clips.length === 1, 'Aufnahmen: nach dem Seitenwechsel startet kein weiteres Stück der alten Seite');

  // Beschwerdetafel: Frage als Aufnahme, Kacheln einzeln; Kachel ohne Aufnahme über die Stimme des Geräts
  const A5 = zurEinwilligung({ voices: alle, audio: true });
  A5.C.AUDIO.de = { q_main: 'q_main.mp3', sym_pain: 'sym_pain.mp3' };
  A5.click('consent', 'yes'); A5.click('sex', 'm');
  const v5 = A5.spoken || 0;
  A5.click('say', '@screen');
  ok(srcs(A5).join() === 'q_main.mp3', 'Aufnahmen auf der Beschwerdetafel: zuerst die Frage');
  fertig(A5);
  const ersteKachel = C.SYMPTOMS[0].id;
  ok(ersteKachel === 'sym_pain' ? srcs(A5)[1] === 'sym_pain.mp3' : (A5.spoken || 0) === v5 + 1, 'Aufnahmen auf der Beschwerdetafel: danach die erste Kachel');
  // einzelne Kachel antippen
  const A6 = zurEinwilligung({ voices: alle, audio: true });
  A6.C.AUDIO.de = { sym_pain: 'sym_pain.mp3' };
  A6.click('consent', 'yes'); A6.click('sex', 'm');
  const v6 = A6.spoken || 0;
  A6.click('say', 'sym_pain');
  ok(srcs(A6).join() === 'sym_pain.mp3' && (A6.spoken || 0) === v6, 'Aufnahmen: Lautsprecher einer Kachel spielt ihre Aufnahme');
  A6.click('say', 'sym_heat');
  ok(A6.clips[0].paused === true && (A6.spoken || 0) === v6 + 1, 'Aufnahmen: Kachel ohne Aufnahme liest die Stimme des Geräts, die laufende Aufnahme hält an');

  // weibliche Form: eigene Aufnahme unter „satz|f"
  const F1 = zurEinwilligung({ voices: alle, audio: true }, 'ur');
  F1.C.AUDIO.ur = { q_main: 'm.mp3', 'q_main|f': 'f.mp3' };
  F1.click('consent', 'yes'); F1.click('sex', 'f');
  F1.click('say', '@screen');
  ok(srcs(F1)[0] === 'f.mp3', 'Aufnahmen: Für eine Frau spielt die Aufnahme der weiblichen Form');
  const F2 = zurEinwilligung({ voices: alle, audio: true }, 'ur');
  F2.C.AUDIO.ur = { q_main: 'm.mp3', 'q_main|f': 'f.mp3' };
  F2.click('consent', 'yes'); F2.click('sex', 'm');
  F2.click('say', '@screen');
  ok(srcs(F2)[0] === 'm.mp3', 'Aufnahmen: Für einen Mann spielt die Grundform');

  // Sprachwahl: Name der Sprache als Aufnahme, danach der Satz in dieser Sprache
  const L1 = boot({ voices: alle, audio: true });
  L1.C.AUDIO.ur = { lang_name: 'ur/lang_name.mp3', lang_pick: 'ur/lang_pick.mp3' };
  L1.click('new-self'); L1.click('say', 'lang:ur');
  fertig(L1);
  ok(srcs(L1).join() === 'ur/lang_name.mp3,ur/lang_pick.mp3', 'Aufnahmen auf der Sprachwahl: Name der Sprache, dann der Satz');

  // Mit Aufnahmen gilt eine Sprache als vorlesbar, auch wenn das Gerät keine Stimme dafür hat
  const H1 = boot({ voices: ['de-DE'], audio: true });
  H1.C.AUDIO.ur = { t_hello: 'ur/t_hello.mp3' };
  H1.click('new-talk'); H1.click('lang', 'ur');
  H1.hasNot('ohne Ton', 'Aufnahmen: Sprache ohne Stimme des Geräts gilt mit Aufnahmen als vorlesbar');
  H1.click('tplay', 't_hello');
  ok(srcs(H1).join() === 'ur/t_hello.mp3', 'Aufnahmen im Gespräch: Abspielen nimmt die Aufnahme');
  H1.has('✓ ' + C.S.t_said.de, 'Aufnahmen im Gespräch: abgespielter Satz gilt als gesagt');
  H1.click('tplay', 't_staff');
  ok(H1.clips.length === 1 && !H1.spoken, 'Aufnahmen im Gespräch: Satz ohne Aufnahme und ohne Stimme bleibt still');

  // Gerät ohne Tonwiedergabe: AUDIO wird nicht benutzt, es bleibt bei der Stimme des Geräts
  const N1 = zurEinwilligung({ voices: alle });
  N1.C.AUDIO.de = { consent_title: 't.mp3', consent_text: 'x.mp3', consent_q: 'q.mp3' };
  const vn = N1.spoken || 0;
  N1.click('say', '@screen');
  ok((N1.spoken || 0) === vn + 1, 'Gerät ohne Tonwiedergabe: Die Stimme des Geräts liest wie bisher in einem Stück');

  // rückbestätigte Antwort (zusammengesetzter Satz): bleibt bei der Stimme des Geräts
  ok(C.P.confirm_q.de.indexOf('{answer}') > 0 && C.P.lang_confirm.de.indexOf('{lang}') > 0, 'zwei Sätze mit Platzhalter: Rückbestätigung und Sprachbestätigung');
}

// ---------- 6r. QR-Code fasst nicht alle Angaben: Hinweis in der Sprache des Personals (seit v0.10.0) ----------
{
  const Q = boot();
  Q.sandbox.qrcode = () => { throw new Error('code length overflow. (2600>2331)'); };
  Q.click('sample');
  Q.has(escHtml(C.S.qr_too_big.de), 'QR-Code zu groß: verständlicher Hinweis für das Personal');
  Q.hasNot('code length overflow', 'QR-Code zu groß: nicht die englische Meldung der Bibliothek');
  Q.has(escHtml(C.S.summary_title.de), 'QR-Code zu groß: Die Übergabe steht trotzdem da');
  Q.has('data-act="copy-summary"', 'QR-Code zu groß: Kopieren als Text bleibt möglich');
}

// ---------- 7. Frauenbereich und Ablehnung ----------
click('toggle', 'women');
click('new-self');
click('lang', 'de');
has('Ihre Sprache: Deutsch. Stimmt das?', 'Sprachbestätigung Deutsch');
click('langconfirm', 'yes');
click('consent', 'yes');
has('Was ist Ihr Hauptproblem?', 'Frauenbereich: keine Frage nach dem Geschlecht');
has('Eine Frau anfordern', 'Frauenbereich: Knopf oben');
click('human');
has(escHtml(C.P.give_back.de), 'Frauenbereich: Anfrage bittet, das Gerät dem Personal zu geben');
has(escHtml(C.S.human_req_f.de), 'Frauenbereich: Das Personal liest, dass eine Frau gewünscht ist');
has('Die Person wünscht eine Frau', 'Frauenbereich: Hinweis Personal');
has('Video-Dolmetscherin für', 'Frauenbereich: Dolmetscherin');
click('resume');
has('Was ist Ihr Hauptproblem?', 'Leitsymptom Deutsch');
click('staffmenu'); click('to-summary');
has('Frauenbereich</dt><dd>An', 'Frauenbereich in der Übergabe');
click('end'); click('dlg-yes');
click('toggle', 'women');
click('new-self');
click('lang', 'en');
click('langconfirm', 'yes');
click('consent', 'no');
has('That is fine. A staff member will help you.', 'Ablehnung: Patientenseite');
has('Die Person hat abgelehnt', 'Ablehnung: Hinweis Personal');
click('end-now');
has('Verständigung in jeder Sprache.', 'nach Ablehnung zurück am Start');

// ---------- 8. Gespräch: das Personal führt ----------
click('new-talk');
has('Welche Sprache spricht die Person?', 'Gespräch: Sprachwahl durch das Personal');
has('<strong>Urdu</strong>', 'Gespräch: Sprachen mit Namen für das Personal');
click('lang', 'ur');
has('class="talk"', 'Gesprächsansicht');
has('Urdu (⁨اردو⁩)', 'Gespräch: gewählte Sprache');
C.TALK.clinic.forEach(c => has(`data-act="tcat" data-val="${c.id}"`, `Gespräch: Kategorie ${c.id}`));
has('Guten Tag. Ich bin hier, um Ihnen zu helfen.', 'Gespräch: Satz in der Sprache des Personals');
has(escHtml(C.P.t_hello.ur || C.P.t_hello.en), 'Gespräch: Satz in der Sprache der Person');
has('Diagnose, Einwilligung und schlechte Nachrichten: immer mit Dolmetscher.', 'Gespräch: Regel sichtbar');
// Diese Testumgebung hat keine Stimme: Abspielen bleibt stumm und wird deshalb nicht als „gesagt" vermerkt (seit v0.8.1)
click('tplay', 't_hello');
hasNot('✓ gesagt', 'ohne Stimme: stummes Abspielen wird nicht als gesagt vermerkt');
click('tshow', 't_hello'); click('tshow-back');
has('✓ gezeigt', 'der Person gezeigter Satz wird als gezeigt vermerkt');
hasNot('✓ gesagt', 'ein nur gezeigter Satz gilt nicht als gesagt');
click('tshow', 't_hello'); click('tshow-back');
ok((html().match(/✓ gezeigt/g) || []).length === 1, 'zweites Zeigen erzeugt keinen zweiten Eintrag');
click('tcat', 'complaint');
has('Haben Sie Schmerzen?', 'Kategorie Beschwerden');
click('tans', 't_pain_q|yes');
has('class="chipbtn c-yes on" data-act="tans" data-val="t_pain_q|yes"', 'Antwort Ja markiert');
has('In diesem Gespräch erfasst', 'Protokoll im Gespräch');
click('tans', 't_pain_q|no');
has('class="chipbtn c-no on" data-act="tans" data-val="t_pain_q|no"', 'Antwort lässt sich ändern');
click('tans', 't_dizzy_q|unclear');
has('class="chipbtn c-unclear on" data-act="tans" data-val="t_dizzy_q|unclear"', 'Antwort Unklar');
// Zeige-Ansicht: Körperkarte und Zahlenskala
click('tshow', 'q_where');
has('data-val="reg_chest"', 'Zeige-Ansicht: Körperkarte');
has('Zurück zu den Sätzen', 'Zeige-Ansicht: zurück für das Personal');
has('<div class="staffbox" dir="ltr" lang="de">', 'Hinweis für das Personal auf der Patientenseite: eigene Sprache und Schreibrichtung');
has('class="screen patient v-tshow" dir="rtl" lang="ur"', 'Zeige-Ansicht: Seite in der Schreibrichtung der Person');
click('sel', 'reg_head');
click('sel', 'reg_chest');
click('tshow-body');
has('<span class="chip">Kopf, Brust</span>', 'Körperstellen im Gespräch erfasst');
click('tshow', 'q_pain');
has('class="scale"', 'Zeige-Ansicht: Zahlenskala');
click('tshow-ans', 8);
has('<span class="chip">8 / 10</span>', 'Schmerzwert im Gespräch erfasst');
click('tshow', 'q_breath');
has(escHtml(C.P.q_breath.ur), 'Zeige-Ansicht: Frage groß in der Sprache der Person');
has('class="ans a-yes" data-act="tshow-ans"', 'Zeige-Ansicht: großer Ja-Knopf');
click('tshow-ans', 'yes');
has('class="chipbtn c-yes on" data-act="tans" data-val="q_breath|yes"', 'Antwort aus der Zeige-Ansicht erfasst');
// Sicherheitsfragen: Rückbestätigung
click('tcat', 'safety');
click('tans', 'q_allergy|yes');
has('Rückbestätigung', 'Sicherheitsfrage im Gespräch: Rückbestätigung');
has(escHtml(C.P.confirm_q.ur.replace('{answer}', C.P.yes.ur)), 'Rückbestätigung in der Sprache der Person');
click('tconf', 'yes');
has('class="chipbtn c-yes on" data-act="tans" data-val="q_allergy|yes"', 'bestätigte Sicherheitsantwort');
has('✓ von der Person bestätigt', 'Bestätigung vermerkt');
click('tans', 'q_meds|yes');
click('tconf', 'no');
has('data-val="q_meds|yes" aria-pressed="true"', 'nicht bestätigt: Die Antwort bleibt stehen');
has('⚠ NICHT bestätigt, mit Dolmetscher klären', 'nicht bestätigte Antwort im Gespräch ist gekennzeichnet');
// Eine offene Rückbestätigung geht nicht verloren, wenn das Personal weitertippt (Review-Fund 2)
click('tans', 't_diab_q|yes');
has('Rückbestätigung', 'Diabetes: Rückbestätigung offen');
click('tcat', 'heat');
click('tcat', 'safety');
has('data-val="t_diab_q|yes" aria-pressed="true"', 'offene Rückbestätigung bleibt beim Wechsel der Kategorie erhalten');
ok((html().match(/⚠ NICHT bestätigt/g) || []).length >= 2, 'offene Rückbestätigung gilt als nicht bestätigt');
has('data-val="q_preg|yes"', 'ohne Angabe zum Geschlecht: Frage nach Schwangerschaft sichtbar');
// Rückbestätigung über die Zeige-Ansicht
click('tshow', 't_diab_q');
click('tshow-ans', 'no');
has(escHtml(C.P.confirm_q.ur.replace('{answer}', C.P.no.ur)), 'Zeige-Ansicht: Rückbestätigung für die Person');
click('tshow-conf', 'yes');
has('class="chipbtn c-no on" data-act="tans" data-val="t_diab_q|no"', 'Diabetes im Gespräch bestätigt');
// Fasten wird seit v0.7.0 auch im Gespräch nicht mehr rückbestätigt
click('tans', 'q_fasting|yes');
has('class="chipbtn c-yes on" data-act="tans" data-val="q_fasting|yes"', 'Fasten im Gespräch: Antwort steht sofort, ohne Rückbestätigung');
// Mann: Frauen-Kategorie und Schwangerschaft entfallen
click('tsex', 'm');
hasNot('data-act="tcat" data-val="women"', 'Mann: keine Kategorie Frauen');
hasNot('data-val="q_preg|yes"', 'Mann: keine Frage nach Schwangerschaft');
click('tsex', 'f');
has('data-act="tcat" data-val="women"', 'Frau: Kategorie Frauen');
click('tcat', 'heat');
has('Ich kühle Sie jetzt mit Wasser.', 'Kategorie Hitze');
click('tshow', 't_cool'); click('tshow-back');
click('human-staff');
has('Video-Dolmetscherin für Urdu (⁨اردو⁩) rufen (simuliert)', 'Dolmetscher aus dem Gespräch rufen');
click('resume');
has('class="talk"', 'zurück im Gespräch');
// Übergabe aus dem Gespräch
click('go', 'vitals');
type('data-vital', 'temp', '39.6');
click('to-summary');
has('Erfasst über</dt><dd>Gespräch durch das Personal', 'Übergabe: nur Gespräch');
has('Gespräch (vom Personal geführt)', 'Übergabe: Gesprächsabschnitt');
has('Haben Sie Schmerzen?</dt><dd>Nein', 'Übergabe: Frage und Antwort aus dem Gespräch');
has('Ist Ihnen schwindelig?</dt><dd>Unklar', 'Übergabe: unklare Antwort');
has('<li>Ist Ihnen schwindelig? Unklar</li>', 'offene Punkte: unklare Antwort aus dem Gespräch');
has('<li>Nehmen Sie jeden Tag Medikamente? NICHT bestätigt, mit Dolmetscher klären</li>', 'offene Punkte: nicht bestätigte Antwort aus dem Gespräch');
has('<li>Es fehlen Pflichtwerte: Puls (pro Minute), Blutdruck systolisch (mmHg), Sauerstoffsättigung (%)</li>', 'offene Punkte: fehlende Pflichtwerte');
has('Wo ist es? Tippen Sie im Bild auf die Stelle am Körper.</dt><dd>Kopf, Brust', 'Übergabe: Körperstellen');
has('Haben Sie eine Allergie?</dt><dd>Ja <span class="okmark">', 'Übergabe: bestätigte Sicherheitsantwort aus dem Gespräch');
has('Nehmen Sie jeden Tag Medikamente?</dt><dd>Ja <span class="warnmark">', 'Übergabe: nicht bestätigte Antwort aus dem Gespräch');
has('Abgespielte oder gezeigte Sätze</dt><dd>Guten Tag. Ich bin hier, um Ihnen zu helfen. · Ich kühle Sie jetzt mit Wasser.', 'Übergabe: abgespielte oder gezeigte Sätze');
hasNot('<h2>Antworten</h2>', 'Übergabe ohne Selbstauskunft: kein leerer Abschnitt');
qr = qrData(html());
if (qr.data) {
  ok(qr.data.m.join() === 'talk', 'QR: Betriebsart Gespräch');
  ok(qr.data.tk.some(e => e[0] === 'q_allergy' && e[1] === 'yes' && e[2] === 1), 'QR: bestätigte Antwort aus dem Gespräch');
  ok(qr.data.tk.some(e => e[0] === 'q_meds' && e[2] === 0), 'QR: nicht bestätigte Antwort aus dem Gespräch');
  ok(!qr.data.tk.some(e => e[1] === 'said'), 'QR: abgespielte Sätze stehen nicht im Code');
}
// derselbe Fall: Selbstauskunft nachholen
click('to-talk');
has('data-act="talk-self"', 'Gespräch: Selbstauskunft im selben Fall starten');
click('talk-self');
has(escHtml(C.P.consent_title.ur), 'Selbstauskunft startet in der gewählten Sprache mit der Einwilligung');
click('consent', 'yes');
has(escHtml(C.P.q_main.ur_f || C.P.q_main.ur), 'Geschlecht ist aus dem Gespräch bekannt');
click('sym', 'sym_heat');
click('sym-done');
click('staffmenu');
click('to-summary');
has('Erfasst über</dt><dd>Selbstauskunft + Gespräch durch das Personal', 'Übergabe: beide Betriebsarten in einem Fall');
click('end'); click('dlg-yes');
stats = JSON.parse(store['sila.stats']);
ok(stats.mode.talk === 1 && stats.lang.ur >= 1, 'Zähler: Gespräch gezählt');

// ---------- 9. Helfer im Feld ----------
click('new-field');
click('lang', 'id');
has('Satzbuch für Helfer. Es werden keine Falldaten gespeichert.', 'Helfer: Hinweis');
C.TALK.field.forEach(c => has(`data-act="tcat" data-val="${c.id}"`, `Helfer: Kategorie ${c.id}`));
hasNot('data-act="tcat" data-val="safety"', 'Helfer: keine medizinischen Sicherheitsfragen');
hasNot('data-val="vitals"', 'Helfer: keine Vitalzeichen');
click('tans', 'f_help_q|yes');
click('tcat', 'calm');
has('Bei Fragen zu Ihren Riten wenden Sie sich bitte an die religiöse Beratung.', 'Helfer: Verweis bei Fragen zu Riten');
click('end-field');
has('Verständigung in jeder Sprache.', 'Helfer: Beenden führt zum Start');
stats = JSON.parse(store['sila.stats']);
ok(stats.mode.field === 1 && stats.lang.id === 1, 'Zähler: Helfer gezählt');

// ---------- 10. Aushang, Einlesen vom Handy ----------
click('go', 'poster');
has('?self=1', 'Aushang: Adresse der Selbstauskunft');
has(escHtml(C.P.poster_scan.de), 'Aushang: Text auf Deutsch');
has('<div class="poster-line" lang="de" dir="ltr"><b>Deutsch</b>', 'Aushang: Eigenname der Sprache vor dem Text');
ok((html().match(/class="poster-line"/g) || []).length === C.LANGS.filter(l => C.P.poster_scan[l.code]).length, 'Aushang: eine Zeile je Sprache mit eigenem Text');
has('Der Code funktioniert nur, wenn die App über eine Internetadresse', 'Aushang: Hinweis bei lokaler Datei');
click('go', 'home');
click('go', 'scan');
has('Dieser Browser kann keine Codes mit der Kamera lesen', 'Einlesen: Hinweis ohne Kamera-Scan');
A.scanText = 'kein Code';
click('scan-load');
has('Das ist kein gültiger Sila-Code.', 'Einlesen: ungültiger Inhalt wird abgelehnt');
A.scanText = selfCode;
click('scan-load');
has('Selbstauskunft vom Handy übernommen.', 'Einlesen: Hinweis nach der Übernahme');
click('to-summary');
has('Erfasst über</dt><dd>Selbstauskunft auf dem eigenen Handy, per Code eingelesen', 'Einlesen: Betriebsart in der Übergabe');
has('Schmerz oder Druck in der Brust, Zu viel Hitze oder Sonne', 'Einlesen: Leitsymptome übernommen');
has('7 / 10', 'Einlesen: Antworten übernommen');
has('Fastet heute</dt><dd>Ja</dd>', 'Einlesen: Fasten übernommen, ohne Vermerk zur Bestätigung');
has('Medikamente <span class="okmark">✓ laut Code vom Handy bestätigt', 'Einlesen: Sicherheitsantworten übernommen; die Bestätigung ist als Angabe aus dem Code gekennzeichnet');
hasNot('✓ von der Person bestätigt', 'Einlesen: keine Bestätigung, die wie an diesem Gerät erfasst aussieht');
has('NICHT bestätigt, mit Dolmetscher klären', 'Einlesen: nicht bestätigte Antwort bleibt gekennzeichnet');
has('Temperatur (°C)</dt><dd><span class="warnmark">fehlt', 'Einlesen: Vitalzeichen misst das Personal');
click('end'); click('dlg-yes');
// fremder Inhalt wird nicht als HTML ausgegeben
click('go', 'scan');
A.scanText = JSON.stringify({ v: 1, app: 'sila-x', l: 'en', ui: 'en', c: ['pain', '<img src=x>'], a: { onset: '<script>alert(1)</script>', other: { t: '<b>x</b>', tr: '<i>y</i>', ok: 1 }, pain: 5 }, s: { allergy: ['<svg onload=1>', 1] } });
click('scan-load');
click('to-summary');
ok(!/<script>alert|<img src=x>|<b>x<\/b>|<i>y<\/i>|<svg onload/.test(html()), 'Einlesen: fremder Inhalt wird maskiert');
hasNot('&lt;b&gt;x', 'Einlesen: freier Text aus einem Code wird nicht übernommen');
hasNot('&lt;i&gt;y', 'Einlesen: auch die mitgelieferte Übersetzung nicht');
has('Freie Angabe: nicht beschrieben, persönlich klären', 'Einlesen: stattdessen der Vermerk „persönlich klären"');
hasNot('alert(1)', 'Einlesen: unbekannter Antwortwert wird verworfen, nicht angezeigt');
has('Allergie</dt><dd><span class="muted">nicht gefragt</span>', 'Einlesen: ungültige Sicherheitsantwort gilt als nicht gefragt');
click('end'); click('dlg-yes');
// Werte müssen zur Frage passen; geerbte Namen wie „constructor" sind keine Sprache (Review-Fund 9)
click('go', 'scan');
for (const bad of ['constructor', '__proto__', 'toString', 'xx']) {
  A.scanText = JSON.stringify({ v: 1, app: 'sila-x', l: bad });
  click('scan-load');
  has('Das ist kein gültiger Sila-Code.', `Einlesen: Sprache „${bad}" wird abgelehnt`);
}
A.scanText = JSON.stringify({ v: 1, app: 'sila-x', l: 'en', ui: 'constructor', x: 'q', id: '<b>', c: ['pain', 'constructor'], a: { onset: 'end_case', pain: 99999, breath: 'cd_none', constructor: 'yes', where: ['reg_head', 'evil'] }, s: { allergy: ['cd_none', 1], meal: ['ml_2', 1], toString: ['yes', 1] } });
click('scan-load');
click('to-summary');
hasNot('Fall beenden und Daten löschen</dd>', 'Einlesen: fremde Phrasen-ID wird nicht als Antwort angezeigt');
hasNot('99999', 'Einlesen: Schmerzwert außerhalb von 0 bis 10 wird verworfen');
hasNot('Keine davon', 'Einlesen: Antwort, die nicht zur Frage gehört, wird verworfen');
has('Letzte Mahlzeit</dt><dd>Vor weniger als 2 Stunden', 'Einlesen: gültige Antwort wird übernommen');
hasNot('function', 'Einlesen: keine geerbten Namen in der Ausgabe');
hasNot('&lt;b&gt;</span>', 'Einlesen: ungültiger Fallcode wird ersetzt');
click('end'); click('dlg-yes');
ok(!/constructor|function/.test(store['sila.stats']), 'Zähler bleibt nach fremden Codes sauber');
// Beispielcode und Beispielfall
click('go', 'scan');
click('scan-sample');
has('Selbstauskunft vom Handy übernommen.', 'Beispielcode lässt sich einlesen');
click('end'); click('dlg-yes');
click('sample');
has('Erfasst über</dt><dd>Selbstauskunft + Gespräch durch das Personal', 'Beispielfall: beide Betriebsarten');
has('Fastet heute</dt><dd>Ja', 'Beispielfall: Fasten');
has('39.4', 'Beispielfall: Vitalzeichen');
click('end'); click('dlg-yes');
click('go', 'about');
has('Was Sila für Hajj und Umrah mitbringt', 'Über Sila');
has('Grenzen dieser Demo', 'Über Sila: Grenzen');
click('go', 'home');

// ---------- 11. Arabisch für das Personal ----------
if (C.S.summary_title.ar) {
  click('staffLang', 'ar');
  has('dir="rtl" lang="ar"', 'Arabisch: Startseite von rechts nach links');
  has(escHtml(C.S.home_title.ar), 'Arabisch: Startseite');
  click('sample');
  has(escHtml(C.S.summary_title.ar), 'Arabisch: Übergabe');
  has(escHtml(C.S.lbl_fasting.ar), 'Arabisch: Beschriftungen in der Übergabe');
  has(escHtml(C.P.sym_heat.ar), 'Arabisch: Leitsymptom in der Übergabe');
  click('end'); click('dlg-yes');
  Object.keys(C.S).forEach(k => ok(typeof C.S[k].ar === 'string' && C.S[k].ar.length > 0, `S.${k} ohne arabischen Text`));
  click('staffLang', 'de');
} else if (STRICT) ok(false, 'Arabisch für das Personal fehlt (Block S in lang/ar.js)');

// ---------- 12. Eigenes Handy der Person (?self=1) ----------
const O = boot({ search: '?self=1' });
O.has('class="langwords"', 'eigenes Handy: startet mit der Sprachwahl');
O.hasNot('data-act="staffmenu"', 'eigenes Handy: kein Knopf für das Personal');
O.click('lang', 'en');
O.click('langconfirm', 'yes');
O.has('You answer short questions in your language on your own phone.', 'eigenes Handy: eigener Einwilligungstext');
O.click('consent', 'yes');
O.click('sex', 'm');
O.click('human');
O.has('Please go to the staff and show them this screen.', 'eigenes Handy: Hilfe heißt zum Personal gehen');
O.has('This person needs help in: English', 'eigenes Handy: Hinweis für das Personal auf Englisch');
O.click('resume');
O.click('sym', 'sym_fever');
O.click('sym-done');
['on_days', 'yes', 'no', 'yes'].forEach(v => O.click('ans', v));
O.has('How old are you?', 'eigenes Handy: Altersfrage');
O.click('ans', 'age_u50');
O.click('ans', 'no'); O.click('confirm', 'yes');
O.click('ans', 'no'); O.click('confirm', 'yes');
O.click('sel', 'cd_none'); O.click('sel-done'); O.click('confirm', 'yes');
O.click('ans', 'no');          // Fasten, ohne Rückbestätigung
O.click('ans', 'ml_more');     // letzte Mahlzeit, ohne Rückbestätigung
O.click('ans', 'no');
O.has('Thank you. Please show this code to the staff.', 'eigenes Handy: Ergebnis als Code');
O.has('<svg version="1.1"', 'eigenes Handy: QR-Code');
O.has('class="casecode"', 'eigenes Handy: Fallcode unter dem QR-Code');
O.hasNot('Please give the tablet back', 'eigenes Handy: kein Hinweis auf ein Tablet');
ok(Object.keys(O.store).length === 0, 'eigenes Handy: nichts im Browser-Speicher');
// eigenes Handy: ohne gewählte Sprache keine Sprachangabe; kein Sprechmodus, also kein Ton an den Browser-Anbieter
const O2 = boot({ search: '?self=1' });
O2.click('human');
O2.hasNot('This person needs help in', 'eigenes Handy: ohne Sprachwahl keine Sprachangabe für das Personal');
O2.click('resume');
O2.click('lang', 'en'); O2.click('langconfirm', 'yes'); O2.click('consent', 'yes'); O2.click('sex', 'f');
O2.click('sym', 'sym_other'); O2.click('sym-done');
O2.click('sel', 'sym_other2'); O2.click('sel-done');
O2.hasNot('data-act="mic"', 'eigenes Handy: kein Mikrofon');
O2.click('ans', 'age_u50');
O2.has('Are you allergic to anything?', 'eigenes Handy: „Noch etwas anderes" geht ohne Sprechmodus weiter');

// ---------- 13. Sprache ohne Übersetzung ----------
const M = boot({ skipLangs: ['ur'] });
M.click('new-self');
M.click('lang', 'ur');
M.has('Für Urdu (⁨اردو⁩) gibt es noch keine Übersetzung', 'ohne Sprachdatei: Hinweis für das Personal');
M.click('go', 'langconfirm');
M.has('Your language: اردو. Is that right?', 'ohne Sprachdatei: weiter auf Englisch');
M.click('staffmenu'); M.click('end'); M.click('dlg-yes');
M.click('new-talk');
M.click('lang', 'ur');
M.has('nur Englisch', 'ohne Sprachdatei: Hinweis im Gespräch, dass englische Sätze abgespielt werden');

// ---------- 15. Funde aus dem unabhängigen Review vom 14.11.2026 ----------
// Fund 6: „Person anfordern" ohne gewählte Sprache
click('new-self');
click('human');
has('Sprache noch nicht gewählt.', 'ohne Sprachwahl: keine erfundene Sprache für das Personal');
hasNot('data-act="interp"', 'ohne Sprachwahl: kein Dolmetscher-Knopf');
click('resume');
has('class="langwords"', 'zurück zur Sprachwahl');
click('lang', 'de'); click('langconfirm', 'yes'); click('consent', 'yes'); click('sex', 'm');
click('sym', 'sym_pain'); click('sym-done');
click('sel', 'reg_head');
// Fund 1: Person anfordern, dann Menü, dann zurück: keine Schleife, und die Auswahl bleibt
click('human');
click('staffmenu');
click('menu-back');
has(escHtml(C.P.give_back.de), 'Menü: zurück führt auf die Warteseite');
click('resume');
has('Wo ist es?', 'Warteseite: zurück führt zur Frage, nicht wieder auf die Warteseite');
has('data-val="reg_head" role="button" tabindex="0" aria-pressed="true"', 'Auswahl bleibt nach „Person anfordern" erhalten');
click('sel-done');
click('ans', 'on_today');
click('ans', 5);
click('ans', 'age_u50');
click('ans', 'yes');
has('Ihre Antwort: Ja. Stimmt das?', 'Allergie: Rückbestätigung');
// Fund 3: Übergabe mitten in der Rückbestätigung zeigt die offene Antwort und was nicht gefragt wurde
click('staffmenu');
click('to-summary');
has('class="casecode"', 'Übergabe: Fallcode');
has('Allergie</dt><dd>Ja <span class="warnmark">⚠ NICHT bestätigt', 'Übergabe: offene Sicherheitsantwort erscheint als nicht bestätigt');
has('Dauermedikation</dt><dd><span class="muted">nicht gefragt</span>', 'Übergabe: nicht gestellte Sicherheitsfrage erscheint');
has('<li>Allergie: NICHT bestätigt, mit Dolmetscher klären</li>', 'offene Punkte: offene Sicherheitsantwort');
ok(/<li>Nicht gefragt: Dauermedikation, Vorerkrankungen, Fastet heute, Letzte Mahlzeit, [^<]*Mit einer Gruppe hier[^<]*<\/li>/.test(html()), 'offene Punkte: nicht gestellte Sicherheitsfragen, dazu die offenen Fragen zur Pilgerreise');
has('<li>Selbstauskunft nicht abgeschlossen: ', 'offene Punkte: Die Selbstauskunft ist nicht abgeschlossen');
hasNot('wiederholt und bestätigt.', 'Übergabe behauptet nicht pauschal, alles sei bestätigt');
// Fund 7: Zurück aus der Rückbestätigung und noch einmal Zurück; Versuche lassen sich nicht zurücksetzen
click('staffmenu');
click('talk-self');
has('Ihre Antwort: Ja. Stimmt das?', 'Menü: zurück in die offene Rückbestätigung');
click('back');
has('Haben Sie eine Allergie?', 'Zurück aus der Rückbestätigung');
click('back');
has('Wie alt sind Sie?', 'zweites Zurück führt zur vorigen Frage');
click('ans', 'age_u50');
click('ans', 'yes'); click('confirm', 'no');
has('Haben Sie eine Allergie?', 'erstes Nein: Frage noch einmal');
click('back');
click('ans', 'age_u50');
click('ans', 'yes'); click('confirm', 'no');
has('Wogegen sind Sie allergisch?', 'zweites Nein zählt trotz Zurück: weiter mit der nächsten Frage');
// Fund 5: Die Angabe der Person zum Geschlecht bleibt im Gespräch stehen
click('staffmenu');
click('to-talk');
has('class="sexfix"', 'Gespräch: Geschlecht aus der Selbstauskunft wird angezeigt');
hasNot('data-act="tsex"', 'Gespräch: Angabe der Person lässt sich nicht überschreiben');
A.raw('tsex', 'f');
click('tcat', 'safety');
hasNot('data-val="q_preg|yes"', 'Gespräch: erzwungener Wechsel des Geschlechts wird ignoriert');
// Fund 10: unterschiedliche Angaben in Selbstauskunft und Gespräch
click('tans', 'q_allergy|no');
click('tconf', 'yes');
click('to-summary');
has('<li>Allergie: unterschiedliche Angaben in Selbstauskunft und Gespräch</li>', 'offene Punkte: unterschiedliche Angaben');
has('<span class="small">(im Gespräch)</span>', 'Übergabe: Herkunft der zweiten Angabe');
has('Geschlecht (Angabe der Person)</dt><dd>Mann', 'Übergabe: Geschlecht bleibt die Angabe der Person');
click('end'); click('dlg-yes');
// Geschlecht vom Personal eingetragen
click('new-talk'); click('lang', 'tr'); click('tsex', 'f'); click('to-summary');
has('Geschlecht (vom Personal eingetragen)</dt><dd>Frau', 'Übergabe: vom Personal eingetragenes Geschlecht ist so beschriftet');
has('<li>Nicht gefragt: Allergie, Dauermedikation, Vorerkrankungen, Mögliche Schwangerschaft, Fastet heute, Letzte Mahlzeit</li>', 'Übergabe nur mit Gespräch: nicht gestellte Sicherheitsfragen');
click('end'); click('dlg-yes');
// Fund 7c: „Gruppe verloren" fordert nur einmal automatisch Hilfe an
click('new-self'); click('lang', 'de'); click('langconfirm', 'yes'); click('consent', 'yes'); click('sex', 'skip');
click('sym', 'sym_other'); click('sym-done');
click('sel', 'sym_lost'); click('sel-done');
click('info-ok');
has('Die Person hat ihre Gruppe verloren', 'Gruppe verloren: automatische Anfrage');
click('resume');
has('Wie alt sind Sie?', 'nach der Anfrage weiter mit der nächsten Frage');
click('back');
has('Das Personal hilft Ihnen, Ihre Gruppe zu erreichen.', 'Zurück zeigt den Hinweis noch einmal');
click('info-ok');
has('Wie alt sind Sie?', 'zweites OK fordert nicht noch einmal an');
click('staffmenu'); click('to-summary');
ok((html().match(/· Gruppe verloren/g) || []).length === 1, 'Gruppe verloren steht einmal in der Übergabe');
click('end'); click('dlg-yes');
// Fund 1: Helfer-Modus ohne Sackgasse
click('new-field');
click('go', 'lang');
click('human');
click('staffmenu');
has('data-act="to-talk"', 'Helfer: Menü führt zurück zum Satzbuch');
click('to-talk');
has('Welche Sprache spricht die Person?', 'Helfer: ohne Sprache zurück zur Sprachwahl');
click('lang', 'fr');
click('end-field');
// Fund 18: Beispielfälle zählen nicht; ein beschädigter Zähler legt nichts lahm
const nBefore = JSON.parse(store['sila.stats']).n;
click('sample'); click('end'); click('dlg-yes');
click('go', 'scan'); click('scan-sample'); click('end'); click('dlg-yes');
ok(JSON.parse(store['sila.stats']).n === nBefore, 'Beispielfall und Beispielcode werden nicht gezählt');
for (const broken of ['{"n":2}', '{"n":1,"lang":{"constructor":"x","de":"<b>"},"mode":{}}', 'kaputt', '[]']) {
  const B = boot({ store: { 'sila.stats': broken } });
  B.has('Verständigung in jeder Sprache.', `beschädigter Zähler (${broken.slice(0, 12)}): Startseite erscheint`);
  B.hasNot('<b><b>', 'beschädigter Zähler: kein fremdes HTML');
  B.hasNot('NaN', 'beschädigter Zähler: keine unsinnigen Werte');
  B.click('new-talk'); B.click('lang', 'de'); B.click('tans', 't_understand|yes'); B.click('to-summary'); B.click('end'); B.click('dlg-yes');
  B.has('Verständigung in jeder Sprache.', 'beschädigter Zähler: Fall lässt sich beenden');
}
// Fund 19: Jede Datei, die der Offline-Speicher vorhalten soll, gibt es; jede Sprachdatei steht in der Liste
const swSb = { self: { addEventListener() {}, location: {} } };
vm.createContext(swSb);
vm.runInContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), swSb, { filename: 'sw.js' });
swSb.FILES.forEach(f => ok(f === './' || fs.existsSync(path.join(root, f)), `sw.js nennt eine Datei, die fehlt: ${f}`));
const indexHtml = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
LANG_FILES.forEach(f => {
  ok(swSb.FILES.includes('lang/' + f), `sw.js hält lang/${f} nicht vor`);
  ok(indexHtml.includes(`src="lang/${f}"`), `index.html lädt lang/${f} nicht`);
});
ok(swSb.CACHE === 'sila-v' + C.VERSION, 'sw.js: Name des Speichers passt zur Version');

// ---------- 14. Vollständigkeit der Sprachen (nur mit --strict) ----------
if (STRICT) {
  C.LANGS.forEach(l => {
    ok(l.has, `Sprache ${l.code} ohne Texte`);
    Object.keys(C.P).forEach(k => ok(typeof C.P[k][l.code] === 'string' && C.P[k][l.code].length > 0, `P.${k} ohne Text für ${l.code}`));
  });
  ok(LANG_FILES.length === 8, 'acht Sprachdateien: ' + LANG_FILES.join(', '));
}

// ---------- 16. Schutz vor Doppeltippen und „Meine Sprache fehlt" ----------
{
  const D = boot();
  const el = (act, val) => ({ closest: () => ({ disabled: false, getAttribute: k => (k === 'data-act' ? act : val === undefined ? null : String(val)) }) });
  const tap = (act, val) => D.listeners.click({ isTrusted: true, target: el(act, val) });
  D.click('new-self');
  D.has('data-act="lang" data-val="ur"', 'Doppeltipp: Sprachwahl steht');
  // Kachel ohne Wort für Menschen, deren Sprache fehlt
  D.has('class="tile lang lang-none" data-act="human"', 'Sprachwahl: Kachel „Meine Sprache fehlt" ruft einen Menschen');
  // echter Tipp direkt nach dem Seitenwechsel: zählt nicht
  tap('lang', 'en');
  D.has('data-act="lang" data-val="ur"', 'Doppeltipp: Tipp direkt nach dem Seitenwechsel wird verworfen');
  D.hasNot('data-act="langconfirm"', 'Doppeltipp: keine Sprache gewählt');
  // nach der Sperrzeit zählt derselbe Tipp
  D.advance(1000);
  tap('lang', 'en');
  D.has('data-act="langconfirm"', 'Doppeltipp: nach der Sperrzeit zählt der Tipp');
  // Seiten des Personals haben keine Sperre: dort wird schnell hintereinander getippt
  const E = boot();
  E.listeners.click({ isTrusted: true, target: el('new-talk') });
  E.has('data-act="lang" data-val="de"', 'Doppeltipp: Startseite des Personals reagiert sofort');
  E.listeners.click({ isTrusted: true, target: el('lang', 'de') });
  E.has('data-act="tcat"', 'Doppeltipp: Sprachwahl des Personals reagiert sofort');
  // Die Kachel „Meine Sprache fehlt" führt zur Seite „Person anfordern", ohne Sprache
  const F = boot();
  F.click('new-self'); F.click('human');
  F.has('Sprache noch nicht gewählt', 'Meine Sprache fehlt: Hinweis für das Personal');
}

// ---------- 16b. Fassung 0.12.1: zehn Fehler aus der Prüfrunde (ABL-09, -11, -12, PER-06, -08, -09, GES-06, INH-09, TEC-10, -12) ----------
{
  const bisFrage = X => { X.click('lang', 'de'); X.click('langconfirm', 'yes'); X.click('consent', 'yes'); X.click('sex', 'f'); X.click('sym', 'sym_heat'); X.click('sym-done'); };
  const bisEnde = X => {
    let g = 0;
    while (X.html().indexOf('class="selfqr"') < 0 && g++ < 80) {
      const m = X.html().match(/data-act="(ans|confirm|info-ok|free-skip)"(?: data-val="([^"]*)")?/);
      if (m) X.click(m[1], m[1] === 'confirm' ? 'yes' : m[2]); else { X.click('sel', 'unknown'); X.click('sel-done'); }
    }
    ok(g < 80, 'eigenes Handy: Selbstauskunft kommt bis zum Code');
  };
  const el = (act, val) => ({ closest: () => ({ disabled: false, getAttribute: a => (a === 'data-act' ? act : val === undefined ? null : String(val)) }) });

  // ABL-09: eigenes Handy, Neuladen mitten im Fall
  const sess = {};
  const A1 = boot({ search: '?self=1', session: sess });
  ok(!sess['sila.owncase'], 'eigenes Handy: vor der Sprachwahl liegt nichts im Speicher');
  bisFrage(A1); A1.click('ans', 'on_hour');
  const seite = A1.html();
  ok(typeof sess['sila.owncase'] === 'string' && !sess['sila.case'], 'eigenes Handy: Zwischenstand liegt unter eigenem Schlüssel');
  const A2 = boot({ search: '?self=1', session: sess });
  ok(A2.html() === seite, 'eigenes Handy: Neuladen mitten im Fall zeigt dieselbe Frage');
  A2.click('human'); A2.click('resume');
  ok(A2.html() === seite, 'eigenes Handy: nach „Person anfordern" geht es bei derselben Frage weiter');
  // das Gerät der Klinik liest den Zwischenstand eines Handys nicht
  boot({ session: { 'sila.owncase': sess['sila.owncase'] } }).has('Verständigung in jeder Sprache.', 'Klinik-Gerät liest den Zwischenstand eines Handys nicht');
  // abgelaufen, beschädigt oder mit einer Seite des Personals: von vorn
  const alt = f => { const o = JSON.parse(sess['sila.owncase']); f(o); return { 'sila.owncase': JSON.stringify(o) }; };
  [['abgelaufen', o => { o.at -= 61 * 60 * 1000; }], ['Seite des Personals', o => { o.st.screen = 'summary'; }], ['andere Betriebsart', o => { o.st.mode = 'talk'; }], ['falscher Code', o => { o.st.code = '<i>'; }]].forEach(([n, f]) => {
    const s = alt(f);
    const X = boot({ search: '?self=1', session: s });
    X.has('data-act="lang" data-val="ur"', `eigenes Handy, Zwischenstand ${n}: beginnt mit der Sprachwahl`);
    ok(!s['sila.owncase'], `eigenes Handy, Zwischenstand ${n}: Speicher ist geleert`);
  });
  bisEnde(A2);
  ok(typeof sess['sila.own'] === 'string' && !sess['sila.owncase'], 'eigenes Handy: Der fertige Code ersetzt den Zwischenstand');

  // ABL-09 und TEC-10: Antworten löschen und neu beginnen, mit Rückfrage
  const code = JSON.parse(sess['sila.own']).c;
  A2.has(escHtml(C.P.own_del.de), 'Code-Seite: Knopf zum Löschen');
  A2.click('go', 'owndel');
  A2.has(escHtml(C.P.own_del_q.de), 'Löschen: Rückfrage');
  A2.click('owndel', 'no');
  A2.has(code, 'Löschen: „Nein" führt zurück zum selben Code');
  A2.click('go', 'owndel'); A2.click('back');
  A2.has(code, 'Löschen: Zurück-Pfeil führt zurück zum selben Code');
  const payloadH = JSON.parse(sess['sila.own']).p;
  A2.click('go', 'owndel'); A2.click('owndel', 'yes');
  A2.has('data-act="lang" data-val="ur"', 'Löschen: „Ja" beginnt von vorn mit der Sprachwahl');
  ok(!sess['sila.own'] && !sess['sila.owncase'], 'Löschen: Der Speicher ist leer');
  bisFrage(A2);
  ok(JSON.parse(sess['sila.owncase']).st.code !== code, 'zweite Person am selben Handy: neuer Fall-Code');
  A2.hasNot(code, 'zweite Person am selben Handy: alter Code erscheint nicht');
  // Am Klinik-Gerät gibt es die Seite nicht
  const K = boot(); K.raw('owndel', 'yes'); K.has('Verständigung in jeder Sprache.', 'Löschseite: ohne Wirkung am Klinik-Gerät');

  // TEC-10: Der fertige Code gilt höchstens zwölf Stunden
  const mitAlter = h => JSON.stringify({ p: payloadH, c: code, l: 'de', s: 'de', t: Date.now() - h * 3600 * 1000 });
  boot({ search: '?self=1', session: { 'sila.own': mitAlter(11) } }).has('class="selfqr"', 'Code nach elf Stunden: noch da');
  const s13 = { 'sila.own': mitAlter(13) };
  boot({ search: '?self=1', session: s13 }).has('data-act="lang" data-val="ur"', 'Code nach dreizehn Stunden: beginnt von vorn');
  ok(!s13['sila.own'], 'Code nach dreizehn Stunden: aus dem Speicher gelöscht');
  const ohne = JSON.parse(mitAlter(0)); delete ohne.t; ohne.c = 'AB12';
  const sOhne = { 'sila.own': JSON.stringify(ohne) };
  boot({ search: '?self=1', session: sOhne }).has('AB12', 'Code einer älteren Fassung (vier Zeichen, ohne Zeit): wird noch gezeigt');
  ok(typeof JSON.parse(sOhne['sila.own']).t === 'number', 'Code einer älteren Fassung: Zeit wird nachgetragen');

  // ABL-09: Anfragen nach einem Menschen wandern mit dem Code in die Übergabe
  ok(JSON.parse(payloadH).h === 1, 'Code vom Handy: eine Anfrage nach einem Menschen');
  const I = boot(); I.scanText = payloadH; I.click('go', 'scan'); I.click('scan-load'); I.click('to-summary');
  I.has('<dt>' + C.S.sum_human.de + '</dt><dd>am eigenen Handy: 1', 'Einlesen: Anfrage vom Handy steht in der Übergabe');
  ok(qrData(I.html()).data.h === 1, 'Einlesen: Anfrage steht auch im Code der Übergabe');
  [-1, 1.5, 100, '<b>', null].forEach(h => {
    const o = JSON.parse(payloadH); o.h = h;
    const X = boot(); X.scanText = JSON.stringify(o); X.click('go', 'scan'); X.click('scan-load'); X.click('to-summary');
    X.has('<dt>' + C.S.sum_human.de + '</dt><dd>' + C.S.sum_none.de, `Einlesen: unbrauchbare Zahl der Anfragen (${h}) zählt nicht`);
  });

  // ABL-11: Der zweite Tipp eines Doppeltipps nimmt die Auswahl nicht zurück
  const D = boot(); D.click('new-self'); D.click('lang', 'de'); D.click('langconfirm', 'yes'); D.click('consent', 'yes'); D.click('sex', 'f');
  const tap = (X, act, val) => X.listeners.click({ isTrusted: true, target: el(act, val) });
  const an = '" aria-pressed="true"';
  D.advance(1000);
  tap(D, 'sym', 'sym_heat'); tap(D, 'sym', 'sym_heat');
  D.has('data-val="sym_heat' + an, 'Doppeltipp auf eine Beschwerde: bleibt gewählt');
  tap(D, 'sym', 'sym_head');
  D.has('data-val="sym_head' + an, 'Tipp auf eine andere Kachel zählt sofort');
  D.advance(600);
  tap(D, 'sym', 'sym_head');
  D.hasNot('data-val="sym_head' + an, 'späterer zweiter Tipp nimmt die Auswahl wie bisher zurück');
  const D2 = boot(); D2.click('new-talk'); D2.click('lang', 'de'); D2.click('tcat', 'heat'); D2.advance(1000);
  tap(D2, 'tans', 'q_sun|yes'); tap(D2, 'tans', 'q_sun|yes');
  D2.has('data-val="q_sun|yes' + an, 'Doppeltipp im Gespräch: Antwort bleibt gewählt');

  // ABL-12: Von „Nein" bei der Einwilligung führt ein Weg zurück, am Tablet und am Handy; ein Nein bleibt ein Nein
  [boot(), boot({ search: '?self=1' })].forEach((X, i) => {
    const wo = i ? 'Handy' : 'Tablet';
    if (!i) X.click('new-self');
    X.click('lang', 'de'); X.click('langconfirm', 'yes'); X.click('consent', 'no');
    X.has(escHtml(C.P.consent_no.de), `Einwilligung Nein (${wo}): Seite steht`);
    X.hasNot('data-act="ans"', `Einwilligung Nein (${wo}): keine Fragen`);
    X.click('back');
    X.has('data-act="consent" data-val="yes"', `Einwilligung Nein (${wo}): Zurück führt zur Einwilligung, Sprache bleibt`);
    X.click('consent', 'yes');
    X.has('data-act="sex"', `Einwilligung Nein (${wo}): danach geht es normal weiter`);
  });

  // PER-06: Die Seite „Dolmetschung", vom Personal geöffnet, ist keine Anfrage der Person
  const P = boot(); P.click('new-talk'); P.click('lang', 'ur'); P.click('human-staff'); P.click('resume'); P.click('to-summary');
  P.has('<dt>' + C.S.sum_human.de + '</dt><dd>' + C.S.sum_none.de, 'Dolmetschung vom Personal: keine Anfrage der Person');
  P.has('Seite vom Personal geöffnet bei +', 'Dolmetschung vom Personal: steht unter Dolmetschung');
  ok(qrData(P.html()).data.h === 0, 'Dolmetschung vom Personal: zählt nicht im Code');
  P.click('end'); P.click('dlg-yes');
  ok(JSON.parse(P.store['sila.stats']).human === 0, 'Dolmetschung vom Personal: zählt nicht im anonymen Zähler');

  // PER-08 und TEC-13: Vitalzeichen
  const wert = (X, k) => (X.html().match(new RegExp('data-vital="' + k + '" value="([^"]*)"')) || [])[1];
  const V = boot(); V.click('new-talk'); V.click('lang', 'de'); V.click('staffmenu'); V.click('go', 'vitals');
  V.hasNot('type="number"', 'Vitalzeichen: Textfeld mit Zahlentastatur, damit Komma und arabische Ziffern ankommen');
  [['39,4', '39.4'], ['٣٩٫٤', '39.4'], ['۳۹٫۴', '39.4'], [' 39.4 ', '39.4'], ['38', '38']].forEach(([ein, aus]) => {
    V.type('data-vital', 'temp', ein); V.click('to-summary'); V.click('go', 'vitals');
    ok(wert(V, 'temp') === aus, `Vitalzeichen: „${ein}" wird zu ${aus} (ist: ${wert(V, 'temp')})`);
    V.hasNot('Bitte prüfen: Erwartet', `Vitalzeichen: „${ein}" ohne Hinweis`);
  });
  [['temp', '394', '20 bis 50'], ['pulse', '1180', '10 bis 350'], ['sys', '12/8', '30 bis 350'], ['spo2', '960', '20 bis 100'], ['rr', '-5', '2 bis 120'], ['dia', 'abc', '10 bis 250']].forEach(([k, x, b]) => {
    const X = boot(); X.click('new-talk'); X.click('lang', 'de'); X.click('staffmenu'); X.click('go', 'vitals');
    X.type('data-vital', k, x); X.click('to-summary');
    X.has(escHtml(C.S['vit_' + k].de) + ': ' + x + ' · Eingabe prüfen', `Vitalzeichen ${k} „${x}": steht unter „Noch zu klären"`);
    const d = qrData(X.html()).data;
    ok(!(k in d.vt) && d.vq.length === 1 && d.vq[0] === k, `Vitalzeichen ${k} „${x}": nicht als Messwert im Code`);
    X.click('go', 'vitals');
    X.has('Erwartet wird eine Zahl von ' + b, `Vitalzeichen ${k} „${x}": Hinweis am Feld`);
  });
  const Vx = boot(); Vx.click('new-talk'); Vx.click('lang', 'de'); Vx.click('staffmenu'); Vx.click('go', 'vitals');
  Vx.type('data-vital', 'temp', '<b>'); Vx.click('to-summary'); Vx.hasNot('<b>:', 'Vitalzeichen: Eingabe wird als Text gezeigt'); Vx.has('&lt;b&gt;', 'Vitalzeichen: Eingabe ist entschärft');
  // Grenzwerte gelten als in Ordnung; keine Farbe, keine Bewertung
  const Vg = boot(); Vg.click('new-talk'); Vg.click('lang', 'de'); Vg.click('staffmenu'); Vg.click('go', 'vitals');
  [['temp', '42.8'], ['pulse', '212'], ['sys', '58'], ['dia', '31'], ['spo2', '61'], ['rr', '52']].forEach(([k, x]) => Vg.type('data-vital', k, x));
  Vg.click('to-summary');
  Vg.hasNot('Eingabe prüfen', 'Vitalzeichen: außergewöhnliche, aber mögliche Werte bekommen keinen Hinweis');
  ok(/letzte Eingabe \d\d:\d\d Uhr/.test(Vg.html()), 'Vitalzeichen: Uhrzeit der letzten Eingabe steht in der Übergabe');
  const Vo = boot(); Vo.click('new-talk'); Vo.click('lang', 'de'); Vo.click('to-summary'); Vo.hasNot('letzte Eingabe', 'Vitalzeichen: ohne Werte keine Uhrzeit');
  // Beim Verlassen des Feldes steht dort der vereinheitlichte Wert
  const feld = { value: '٣٩٫٤', getAttribute: a => (a === 'data-vital' ? 'temp' : null) };
  V.type('data-vital', 'temp', feld.value); V.listeners.change({ target: feld });
  ok(feld.value === '39.4', 'Vitalzeichen: Feld zeigt nach dem Verlassen lateinische Ziffern');

  // PER-09: Der Browser fragt nach, sobald irgendetwas eingetragen ist
  const fragt = X => { let n = 0; X.fire('beforeunload', { preventDefault() { n++; } }); return n === 1; };
  const N = () => { const X = boot(); X.click('new-talk'); X.click('lang', 'de'); return X; };
  ok(!fragt(N()), 'Schließen: ohne Eintrag keine Rückfrage');
  const N1 = N(); N1.click('staffmenu'); N1.click('go', 'vitals'); N1.type('data-vital', 'temp', '38'); ok(fragt(N1), 'Schließen: Rückfrage nach Vitalzeichen');
  const N2 = N(); N2.click('tsex', 'f'); ok(fragt(N2), 'Schließen: Rückfrage nach Geschlecht');
  const N3 = boot({ voices: ['de-DE'] }); N3.click('new-talk'); N3.click('lang', 'de'); N3.click('tcat', 'heat'); N3.click('tplay', 'q_sun'); ok(fragt(N3), 'Schließen: Rückfrage nach abgespielter Frage');
  const N4 = N(); N4.click('staffmenu'); N4.click('go', 'vitals'); N4.click('companion-staff', 'yes'); ok(fragt(N4), 'Schließen: Rückfrage nach Begleitperson');
  const N5 = boot({ store: { 'sila.women': '1' } }); N5.click('new-talk'); N5.click('lang', 'de'); ok(!fragt(N5), 'Schließen: Frauenbereich allein ist kein Eintrag');

  // GES-06: Felder der Schmerzskala haben einen sichtbaren Rand
  const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  ok(/\.num \{[^}]*box-shadow: inset 0 0 0 1\.5px var\(--edge\)/.test(css.replace(/\/\*[\s\S]*?\*\//g, '')), 'Schmerzskala: Rand in der Farbe der Bedienflächen');

  // INH-09: Vor der Frage nach dem Geschlecht steht auf Arabisch ein Satz, der für beide passt
  const Ar = boot({ search: '?self=1' }); Ar.click('lang', 'ar'); Ar.click('langconfirm', 'yes');
  Ar.has('هل لدينا موافقتك؟', 'Einwilligung auf Arabisch: Frage passt für Frau und Mann');
  ok(!C.P.consent_q.ar_f, 'Einwilligung auf Arabisch: eine Form für beide');
  ok(!C.P.consent_text_own.ar_f && !/تجيب|تُظهر /.test(C.P.consent_text_own.ar), 'Einwilligung auf Arabisch: ohne männliche Anrede');

  // TEC-12: Fall-Codes mit drei Buchstaben und drei Ziffern
  const M = boot(); const codes = [];
  for (let i = 0; i < 400; i++) { M.raw('new-self'); codes.push(JSON.parse(M.session['sila.case']).st.code); }
  ok(codes.every(c => /^[CDFHJKLMNPRTVWX]{3}[2345679]{3}$/.test(c) && new Set(c.slice(0, 3)).size === 3), 'Fall-Code: drei verschiedene Buchstaben ohne Vokale, drei Ziffern');
  ok(new Set(codes).size >= 398, 'Fall-Code: unter 400 Codes höchstens zwei doppelt');
  ['AB12', 'HKT472'].forEach(c => {
    const o = JSON.parse(payloadH); o.id = c;
    const X = boot(); X.scanText = JSON.stringify(o); X.click('go', 'scan'); X.click('scan-load'); X.click('to-summary');
    X.has('Fall ' + c, `Einlesen: Code ${c} wird übernommen`);
  });
  ['AB1', 'ABC12', '<i>a', 'ABCDEFG'].forEach(c => {
    const o = JSON.parse(payloadH); o.id = c;
    const X = boot(); X.scanText = JSON.stringify(o); X.click('go', 'scan'); X.click('scan-load'); X.click('to-summary');
    X.hasNot('Fall ' + escHtml(c) + '<', `Einlesen: Code ${c} wird nicht übernommen`);
  });
}

// ---------- 17. Stimmen des Geräts ----------
{
  // ohne Vorlese-Funktion im Browser
  const N = boot();
  N.has('keine: Dieses Gerät kann nicht vorlesen', 'Stimmen: Gerät ohne Vorlesen wird auf der Startseite genannt');
  // vier von zehn Sprachen haben eine Stimme
  const V = boot({ voices: ['de-DE', 'en-US', 'fr-FR', 'id-ID'] });
  V.has('4 von 10 Sprachen; es fehlen:', 'Stimmen: Startseite zählt die Sprachen mit Stimme');
  V.has('Urdu', 'Stimmen: fehlende Sprache steht in der Liste');
  V.click('new-talk'); V.click('lang', 'ur');
  V.has('ohne Ton', 'Stimmen: Gespräch auf Urdu zeigt „ohne Ton"');
  V.click('tplay', 't_hello');
  ok(!V.spoken, 'Stimmen: ohne Stimme wird nichts an die Sprachausgabe gegeben');
  V.hasNot('✓ gesagt', 'Stimmen: ohne Stimme wird der Satz nicht als gesagt vermerkt');
  const W = boot({ voices: ['de-DE', 'en-US', 'fr-FR', 'id-ID'] });
  W.click('new-talk'); W.click('lang', 'de');
  W.hasNot('ohne Ton', 'Stimmen: Gespräch auf Deutsch ohne Hinweis');
  W.click('tplay', 't_hello');
  ok(W.spoken === 1, 'Stimmen: mit Stimme wird vorgelesen');
  W.has('✓ gesagt', 'Stimmen: mit Stimme wird der Satz als gesagt vermerkt');
  // Hinweis für das Personal auf den Seiten der Person
  const X = boot({ voices: ['de-DE'] });
  X.click('new-self'); X.click('lang', 'ur');
  X.has('Auf diesem Gerät fehlt eine Stimme für Urdu', 'Stimmen: Hinweis in der Fußzeile der Patientenseite');
  // alle Sprachen vorhanden; altes Android-Kürzel „in" zählt als Indonesisch
  const all = C.LANGS.map(l => l.bcp);
  boot({ voices: all }).has('für alle 10 Sprachen vorhanden', 'Stimmen: alle Sprachen vorhanden');
  const Y = boot({ voices: ['in_ID'] });
  Y.has('1 von 10 Sprachen', 'Stimmen: Kürzel „in" wird als Indonesisch erkannt');
  // Gerät nennt seine Stimmen nie: Lage unbekannt, vorgelesen wird trotzdem versucht
  const Z = boot({ voices: [] });
  Z.has('auf diesem Gerät nicht feststellbar', 'Stimmen: leere Liste gilt als unbekannt');
  Z.click('new-talk'); Z.click('lang', 'ur');
  Z.hasNot('ohne Ton', 'Stimmen: unbekannt ist kein „ohne Ton"');
  Z.click('tplay', 't_hello');
  ok(Z.spoken === 1, 'Stimmen: bei unbekannter Lage wird das Vorlesen versucht');
  Z.has('✓ gesagt', 'Stimmen: bei unbekannter Lage gilt der Satz als gesagt');
  // Gespräch: Ein zweiter Tipp auf die gewählte Antwort nimmt sie zurück (seit v0.8.1)
  Z.click('tcat', 'heat');
  Z.click('tans', 'q_sun|yes');
  Z.has('data-val="q_sun|yes" aria-pressed="true"', 'Gespräch: Antwort ist gewählt');
  Z.click('tans', 'q_sun|yes');
  Z.hasNot('data-val="q_sun|yes" aria-pressed="true"', 'Gespräch: zweiter Tipp nimmt die Antwort zurück');
  Z.click('tans', 'q_sun|no');
  Z.click('tans', 'q_sun|yes');
  Z.has('data-val="q_sun|yes" aria-pressed="true"', 'Gespräch: Antwort lässt sich weiterhin ändern');
  Z.click('to-summary');
  Z.has(escHtml(C.P.q_sun.de) + '</dt><dd>Ja', 'Gespräch: geänderte Antwort steht in der Übergabe');
  Z.click('to-talk');
  Z.click('tans', 'q_sun|yes');
  Z.click('to-summary');
  Z.hasNot(escHtml(C.P.q_sun.de) + '</dt>', 'Gespräch: zurückgenommene Antwort steht nicht in der Übergabe');
}

// ---------- 18. Eigenes Handy: Der fertige Code übersteht ein Neuladen ----------
{
  const sess = {};
  const G = boot({ search: '?self=1&demo=end', session: sess });
  G.has('class="selfqr"', 'Neuladen: Code-Seite steht');
  ok(typeof sess['sila.own'] === 'string', 'Neuladen: Code liegt im Sitzungsspeicher');
  const qr = h => (h.match(/<div class="selfqr">[\s\S]*?<\/div>/) || [''])[0];
  const code = (G.html().match(/class="casecode"[^>]*>[^<]*?([A-Z]{3}\d{3})</) || [])[1];
  ok(!!code, 'Neuladen: Fallcode auf der Code-Seite');
  // dieselbe Seite neu geladen: derselbe Code, dieselben Daten
  const H = boot({ search: '?self=1', session: sess });
  H.has('class="selfqr"', 'Neuladen: Code-Seite erscheint wieder');
  H.has(code, 'Neuladen: derselbe Fallcode');
  ok(qr(H.html()) === qr(G.html()) && qr(H.html()).length > 100, 'Neuladen: derselbe QR-Code');
  // beschädigter oder fremder Inhalt: von vorn, nichts davon erscheint
  ['{"p":"<b>x</b>","c":"XX"}', 'kein json', '{"p":"{\\"v\\":2}","c":"AB12","l":"en","s":"en"}', '{"p":"{\\"v\\":1}","c":"<i>","l":"en","s":"en"}', '{"p":"{\\"v\\":1}","c":"AB12","l":"__proto__","s":"en"}'].forEach(bad => {
    const B = boot({ search: '?self=1', session: { 'sila.own': bad } });
    B.has('data-act="lang" data-val="ur"', `Neuladen: beschädigter Speicher (${bad.slice(0, 14)}) führt zur Sprachwahl`);
    B.hasNot('<b>x</b>', 'Neuladen: kein fremdes HTML');
    B.hasNot('<i>', 'Neuladen: kein fremder Fallcode');
  });
  // das Tablet der Klinik liest diesen Speicher nie
  const K = boot({ session: sess });
  K.has('Verständigung in jeder Sprache.', 'Neuladen: Klinik-Gerät startet wie immer');
  // Klinik-Gerät schreibt nichts in den Sitzungsspeicher
  const sess2 = {};
  boot({ search: '?demo=end', session: sess2 });
  ok(Object.keys(sess2).length === 0, 'Neuladen: Klinik-Gerät speichert keinen Fall');
}

// ---------- 19. Piktogramme auf den Antwortkacheln ----------
{
  const symIcon = {};
  C.SYMPTOMS.concat(C.SYMPTOMS2).forEach(s => { symIcon[s.id] = s.icon; });
  const optIcon = o => (C.ICONS[o] ? o : (C.OPT_ICON[o] || symIcon[o] || ''));
  Object.entries(C.OPT_ICON).forEach(([o, i]) => {
    ok(label(o), `Piktogramme: Zuordnung für ${o}, das es als Antwort nicht gibt`);
    ok(C.ICONS[i], `Piktogramme: ${o} zeigt auf ${i}, das es nicht gibt`);
    ok(!C.ICONS[o], `Piktogramme: ${o} hat ein eigenes Bild und zusätzlich eine Zuordnung`);
  });
  // Zwei Namen mit derselben Zeichnung wären auf einer Seite nicht zu unterscheiden („Etwas anderes" und „Weiß nicht")
  const drawn = {};
  Object.entries(C.ICONS).forEach(([k, v]) => { ok(!drawn[v], `Piktogramme: ${k} ist dieselbe Zeichnung wie ${drawn[v]}`); drawn[v] = k; });
  // Jede Antwort hat ein Bild, und auf einer Seite kommt keines doppelt vor
  const pages = Object.entries(C.Q).filter(([, q]) => q.options).map(([qid, q]) => [`Frage ${qid}`, q.options.concat(['unknown'])]);
  pages.push(['Beschwerden', C.SYMPTOMS.map(s => s.id)]);
  pages.forEach(([name, opts]) => {
    const seen = {};
    opts.forEach(o => {
      const i = optIcon(o);
      ok(i && C.ICONS[i], `Piktogramme: ${name}, Antwort ${o} ohne Bild`);
      ok(!seen[i], `Piktogramme: ${name}, Bild ${i} doppelt (${seen[i]} und ${o})`);
      seen[i] = o;
    });
  });
  // in der App: jede Kachel trägt ihr Bild, die Rückbestätigung zeigt die Bilder der gewählten Antworten
  Object.entries(C.Q).filter(([, q]) => q.options).forEach(([qid, q]) => {
    const A = boot({ search: '?demo=q&q=' + qid });
    const tiles = A.html().match(/<button class="tile opt[^"]*"[\s\S]*?<\/button>/g) || [];
    ok(tiles.length === q.options.length + 1, `Piktogramme: ${qid} zeigt ${tiles.length} Kacheln statt ${q.options.length + 1}`);
    ok(tiles.every(t => t.includes('class="ticon')), `Piktogramme: ${qid} hat eine Kachel ohne Bild`);
  });
  const R = boot({ search: '?demo=q&q=cond&sel=cd_diab,cd_bp,gibtsnicht' });
  R.has('class="confirm-ics many"', 'Piktogramme: Rückbestätigung zeigt die Bilder mehrerer Antworten');
  ok((R.html().match(/<span class="confirm-ics many">([\s\S]*?)<\/span>/) || ['', ''])[1].split('<svg').length - 1 === 2, 'Piktogramme: Rückbestätigung zeigt genau zwei Bilder');
  R.hasNot('gibtsnicht', 'Piktogramme: unbekannte Antwort aus der Adresse wird verworfen');
  const R1 = boot({ search: '?demo=q&q=onset&sel=on_days' });
  R1.has('class="confirm-ics"', 'Piktogramme: Rückbestätigung zeigt das Bild einer einzelnen Antwort');
  // unbekannte Frage in der Adresse: die App zeigt eine gültige Frage statt abzustürzen
  boot({ search: '?demo=q&q=__proto__' }).has('data-val="on_hour"', 'Piktogramme: unbekannte Frage führt zur ersten Auswahlfrage');
}

// ---------- 19b. Ziffern in der Schrift der Person ----------
{
  const F = boot({ search: '?demo=pain&lang=fa' });
  F.has('data-val="10">۱۰</button>', 'Ziffern: Schmerzskala auf Persisch mit persischen Ziffern');
  F.hasNot('data-val="10">10</button>', 'Ziffern: keine lateinische 10 auf der persischen Skala');
  const B = boot({ search: '?demo=pain&lang=bn' });
  B.has('data-val="7">৭</button>', 'Ziffern: Schmerzskala auf Bengalisch mit bengalischen Ziffern');
  const T = boot({ search: '?demo=pain&lang=tr' });
  T.has('data-val="7">7</button>', 'Ziffern: andere Sprachen behalten lateinische Ziffern');
}

// ---------- 19c. Hinweis zum Prüfstand je Sprache ----------
{
  const U = boot({ search: '?demo=main&lang=ur' });
  U.has('von einem Lektor für diese Sprache durchgesehen', 'Prüfstand: Urdu nennt die Durchsicht durch einen Lektor');
  U.hasNot('Urdu (اردو): Entwurfsübersetzung von Claude, von Muttersprachlern noch nicht geprüft', 'Prüfstand: Urdu gilt nicht mehr als ungeprüft');
  const N = boot({ search: '?demo=main&lang=bn' });
  N.has('von Muttersprachlern noch nicht geprüft', 'Prüfstand: Bengalisch bleibt als ungeprüft gekennzeichnet');
  N.hasNot('von einem Lektor für diese Sprache durchgesehen', 'Prüfstand: Bengalisch nennt keine Durchsicht');
}

// ---------- 19d. Fassung 0.7.0: Rückmeldung des Hajj-Arztes ----------
{
  // Hitzefall: ein Tipp vom Start; nach der Sprachwahl steht die Kategorie Hitze offen, erst die Sätze zum Handeln
  const H = boot({ search: '' });
  H.has('data-act="new-heat"', 'Hitzefall: Knopf auf der Startseite');
  H.click('new-heat');
  H.click('lang', 'tr');
  H.has('data-act="tcat" data-val="heat" aria-pressed="true"', 'Hitzefall: Kategorie Hitze ist geöffnet');
  const h = H.html();
  const at = k => h.indexOf(C.P[k].de);
  ok(at('t_shade') > 0 && at('t_lie_legs') > 0 && at('t_drink_slow') > 0, 'Hitzefall: Sätze zum Handeln vorhanden, auch Hinlegen und Beine hoch');
  ok(at('t_drink_slow') < at('q_sun') && at('t_shade') < at('q_sun'), 'Hitzefall: erst handeln, dann fragen');
  ['q_sun', 'q_sweat', 'q_headache', 'q_nausea', 't_dizzy_q', 'q_weak'].forEach(k => ok(at(k) > 0, `Hitzefall: Frage ${k} vorhanden`));
  // Selbstauskunft bei Hitze: die sechs Angaben, die der Arzt für nötig hält, dazu Beginn und Trinken
  const heat = C.SYMPTOMS.filter(x => x.id === 'sym_heat')[0].follow.join();
  ok(heat === 'onset,sun,sweat,headache,nausea,faint,weak,drink', 'Hitze in der Selbstauskunft: ' + heat);
  // neue Kacheln
  boot({ search: '?demo=main&lang=de' }).has('data-val="sym_head"', 'erste Bildtafel: Kopfschmerzen');
  boot({ search: '?demo=more&lang=de' }).has('data-val="sym_stomach"', 'zweite Bildtafel: Magenbeschwerden');
  // Alter steht nach den Folgefragen und vor den Sicherheitsfragen
  const Q = boot({ search: '?demo=q&q=age&lang=de' });
  Q.has('Wie alt sind Sie?', 'Altersfrage');
  Q.has('65 oder älter', 'Altersfrage: drei Stufen');
  boot({ search: '?demo=q&q=cond&lang=de' }).has('Eine andere Krankheit', 'Vorerkrankungen: Auswahl „andere"');
  boot({ search: '?demo=q&q=how_injury&lang=de' }).has('Im Gedränge gequetscht', 'Unfallhergang: Gedränge');
  // Die Frage nach einer Schwangerschaft bleibt für jede Frau im Sicherheitsblock (Gegenprüfung WP28)
  ok(C.SAFETY.indexOf('preg') >= 0 && C.Q.preg.safety === true && C.Q.preg.notFor === 'm', 'Schwangerschaftsfrage bleibt bei den Sicherheitsfragen');
  // keine Regel, die auf eine Antwort hin etwas empfiehlt: nur „Gruppe verloren" fordert von selbst einen Menschen an
  ok(Object.keys(C.Q).filter(k => C.Q[k].autoHuman).join() === 'lost', 'keine neue automatische Reaktion auf Antworten');
}

// ---------- 19e. Fassung 0.12.0: vier Warnzeichen aus dem Triage-Werkzeug der WHO ----------
// Sila fragt danach und gibt die Antwort weiter. Es hebt nichts hervor, stuft nichts ein und ruft niemanden von selbst.
{
  const NEU = { sym_head: ['stiff_neck'], sym_eye: ['vision_loss'], sym_urine: ['can_urine'], sym_women: ['bleed_unusual', 'belly_pain'] };
  const alle = [].concat(...Object.values(NEU));
  const tafel1 = C.SYMPTOMS.map(x => x.id);
  const sb = {}; sb.window = sb; vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(root, 'lang', 'ar.js'), 'utf8'), sb);
  const arS = sb.SILA_LANG.ar.S;
  const durchlauf = (sym, antwort) => {
    const W = boot();
    W.click('new-self'); W.click('lang', 'de'); W.click('langconfirm', 'yes'); W.click('consent', 'yes'); W.click('sex', 'f');
    if (tafel1.includes(sym)) { W.click('sym', sym); W.click('sym-done'); } else { W.click('sym', 'sym_other'); W.click('sym-done'); W.click('sel', sym); W.click('sel-done'); }
    const seiten = [];
    for (let i = 0; i < 40 && !W.html().includes(escHtml(C.P.q_allergy.de)); i++) {
      const h = W.html(); seiten.push(h);
      let m;
      if (h.includes('data-act="ans" data-val="yes"')) W.click('ans', antwort);
      else if ((m = h.match(/data-act="ans" data-val="([^"]+)"/))) W.click('ans', m[1]);
      else if ((m = h.match(/data-act="sel" data-val="([^"]+)"/))) { W.click('sel', m[1]); W.click('sel-done'); }
      else break;
    }
    ok(W.html().includes(escHtml(C.P.q_allergy.de)), `Warnzeichen: ${sym} erreicht die Sicherheitsfragen`);
    W.click('staffmenu'); W.click('to-summary');
    return { seiten: seiten.join('\n'), ende: W.html(), W };
  };
  Object.entries(NEU).forEach(([sym, qs]) => {
    const ja = durchlauf(sym, 'yes'), nein = durchlauf(sym, 'no');
    qs.forEach(q => {
      ok(C.Q[q].type === 'yn' && !C.Q[q].safety && !C.Q[q].autoHuman && !C.Q[q].then, `Warnzeichen: ${q} ist eine schlichte Ja-Nein-Frage ohne Folgen`);
      ok(ja.seiten.includes(escHtml(C.P[C.Q[q].text].de)), `Warnzeichen: ${q} wird bei ${sym} gefragt`);
      ['de', 'en', 'ar'].forEach(l => {
        ja.W.click('staffLang', l);
        const lbl = l === 'ar' ? arS[C.Q[q].label] : C.S[C.Q[q].label][l];
        ok(lbl && ja.W.html().includes(escHtml(lbl)), `Warnzeichen: Übergabe auf ${l} nennt ${q}`);
      });
    });
    // „Ja" und „Nein" sehen in der Übergabe gleich aus: gleich viele Hinweise, gleiche Klassen, kein Abruf eines Menschen
    const form = h => (h.match(/class="[^"]*"/g) || []).join();
    ok(form(ja.ende) === form(nein.ende), `Warnzeichen: ${sym}, die Übergabe hebt ein Ja nicht hervor`);
  });
  // nur dort, wo sie hingehören
  C.SYMPTOMS.concat(C.SYMPTOMS2).forEach(x => alle.forEach(q => {
    if (x.follow.includes(q)) ok((NEU[x.id] || []).includes(q), `Warnzeichen: ${q} steht unerwartet bei ${x.id}`);
  }));
}

// ---------- 20. Keine Steuerzeichen in den Texten ----------
// Ein misslungenes Suchen-und-Ersetzen kann Satzzeichen durch unsichtbare Zeichen ersetzen; das fiele sonst niemandem auf.
['content.js'].concat(LANG_FILES.map(f => 'lang/' + f)).forEach(f => {
  const text = fs.readFileSync(path.join(root, f), 'utf8');
  const bad = text.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/);
  ok(!bad, `${f} enthält ein Steuerzeichen (Code ${bad ? bad[0].charCodeAt(0) : ''})`);
});

// ---------- 20a. Prüfstand je Satz: Geprüftes wird nicht maschinell geändert (seit v0.10.0) ----------
// Liegt neben einer Sprachdatei eine Datei <code>.status.json, nennt sie die Sätze, die ein Mensch durchgesehen hat,
// mit der Prüfsumme des Wortlauts bei der Durchsicht. Jeder dieser Sätze muss heute genauso lauten.
{
  const crypto = require('crypto');
  const sum = t => crypto.createHash('sha256').update(String(t), 'utf8').digest('hex').slice(0, 12);
  const statusFiles = fs.readdirSync(path.join(root, 'lang')).filter(f => /^[a-z]{2}\.status\.json$/.test(f));
  ok(statusFiles.includes('ur.status.json'), 'Prüfstand der Urdu-Fassung liegt vor');
  for (const f of statusFiles) {
    const code = f.slice(0, 2);
    const st = JSON.parse(fs.readFileSync(path.join(root, 'lang', f), 'utf8'));
    const sb = {}; sb.window = sb; vm.createContext(sb);
    vm.runInContext(fs.readFileSync(path.join(root, 'lang', code + '.js'), 'utf8'), sb);
    const tr = sb.SILA_LANG[code].P;
    const keys = Object.keys(st.keys || {});
    ok(keys.length > 0, `Prüfstand ${code}: nennt durchgesehene Sätze`);
    const changed = keys.filter(k => typeof tr[k] !== 'string' || sum(tr[k]) !== st.keys[k].tr);
    ok(changed.length === 0, `Prüfstand ${code}: durchgesehene Sätze wurden geändert oder fehlen: ${changed.join(', ')}`);
    const stale = keys.filter(k => { const e = C.P[k.split('|')[0]]; return !e || sum(e.en + '\n' + e.de) !== st.keys[k].src; });
    ok(stale.length === 0, `Prüfstand ${code}: Quelltext seit der Durchsicht geändert, Übersetzung erneut durchsehen lassen: ${stale.join(', ')}`);
    ok(!/[A-ZÄÖÜ][a-zäöüß]+ [A-ZÄÖÜ][a-zäöüß]+/.test(JSON.stringify(Object.assign({}, st, { note: '' }))), `Prüfstand ${code}: enthält keine Namen`);
  }
  ok(statusFiles.length === 1 && C.LANGS.filter(l => l.reviewed).map(l => l.code).join() === 'ur', 'als durchgesehen gilt nur Urdu, und nur dafür liegt ein Prüfstand vor');
}

// ---------- 20b. Zufallsläufer (seit v0.10.0) ----------
// Tippt nur, was auf der Seite steht, und prüft nach jedem Tipp: kein Fehlerbalken, keine Ausnahme, kein
// „[schlüssel]" (fehlender Text), kein „undefined", kein „NaN". Fester Startwert je Lauf, damit sich ein Fund
// wiederholen lässt: node tools/flowtest.js --monkey=STARTWERT,SCHRITTE spielt genau einen Lauf.
function monkey(seed, steps, opts, name) {
  let s = seed >>> 0;
  // die oberen Bits nehmen: Die unteren wiederholen sich bei diesem einfachen Zufallsgeber in kurzen Abständen
  const rnd = n => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s >>> 8) / 16777216 * n); };
  const unesc = t => t.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const M = boot(opts);
  const still = console.error;
  let caught = null;
  console.error = e => { caught = e; };
  const trail = [];
  const seen = new Set();
  let found = null;
  for (let i = 0; i < steps && !found; i++) {
    const h = M.html();
    const btns = [];
    const re = /<[a-z]+[^>]*?\sdata-act="([^"]+)"(?: data-val="([^"]*)")?[^>]*>/g;
    let m;
    while ((m = re.exec(h))) { if (!/\sdisabled(\s|>|=)/.test(m[0])) btns.push([m[1], m[2]]); }
    if (!btns.length) { found = 'Sackgasse: kein Knopf auf der Seite'; break; }
    const pick = btns[rnd(btns.length)];
    // nicht getippt wird, was die Attrappe nicht kann (Drucken, Datei speichern, Kamera) oder die Seite verlässt
    if (['print', 'export', 'err-reload', 'scan-start', 'copy-summary', 'copy-check'].indexOf(pick[0]) >= 0) continue;
    trail.push(pick[0] + (pick[1] === undefined ? '' : ':' + pick[1]));
    if (trail.length > 14) trail.shift();
    try { M.raw(pick[0], pick[1] === undefined ? undefined : unesc(pick[1])); } catch (e) { found = 'Ausnahme: ' + (e && e.message); break; }
    // gelegentlich die Zurück-Taste des Geräts
    if (rnd(40) === 0 && M.win.popstate) { trail.push('(Zurück des Geräts)'); try { M.win.popstate({}); } catch (e) { found = 'Ausnahme bei Zurück: ' + (e && e.message); break; } }
    const out = M.html();
    const sc = / v-([a-z_]+)"/.exec(out);
    if (sc) seen.add(sc[1]);
    const bad = /class="failbar"|\[[a-z][a-z0-9_]*\]|\bundefined\b|\bNaN\b/.exec(out);
    if (bad) found = '„' + bad[0] + '"' + (caught ? ' (' + (caught && caught.message) + ')' : '');
    if (found) found += ' bei Schritt ' + i;
  }
  console.error = still;
  // der Läufer muss wirklich herumkommen, sonst prüft er nichts
  ok(found || steps < 800 || seen.size >= 8, 'Zufallsläufer ' + name + ' (Startwert ' + seed + '): nur ' + seen.size + ' verschiedene Seiten besucht (' + Array.from(seen).join(', ') + '); letzte Tipps: ' + trail.join(' → '));
  ok(!found, `Zufallsläufer ${name} (Startwert ${seed}): ${found}; letzte Tipps: ${trail.join(' → ')}`);
}
{
  const one = (process.argv.find(a => a.indexOf('--monkey=') === 0) || '').slice(9).split(',').map(Number);
  const allVoices = C.LANGS.map(l => l.bcp);
  const worlds = [
    ['Klinik', {}],
    ['Klinik mit Stimmen', { voices: allVoices, store: { 'sila.tts': '1' } }],
    ['Frauenbereich', { store: { 'sila.women': '1' } }],
    ['eigenes Handy', { search: '?self=1' }],
    ['Arabisch für das Personal', { search: '?staff=ar' }]
  ];
  if (one[0]) worlds.forEach(w => monkey(one[0], one[1] || 3000, w[1], w[0]));
  else worlds.forEach((w, k) => { for (let r = 0; r < (STRICT ? 6 : 2); r++) monkey(1000 + 97 * k + r, STRICT ? 2500 : 900, w[1], w[0]); });
}

// ---------- 21. Service Worker: Betrieb aus dem Speicher, nie gemischte Fassungen (seit v0.9.2) ----------
// Läuft als Letztes, weil es auf Antworten wartet (echte Promises); die Zeit selbst ist angehalten.
function swWorld(hostname, search) {
  const w = { made: {}, stores: new Map(), timers: [], net: () => new Promise(() => {}), netCalls: 0, added: null, skipped: 0, claimed: 0, kept: [] };
  const pathOf = req => new URL(typeof req === 'string' ? req : req.url, 'https://' + (hostname || 'x') + '/').pathname;
  const cacheOf = name => {
    if (!w.stores.has(name)) w.stores.set(name, new Map());
    const m = w.stores.get(name);
    return {
      match: req => Promise.resolve(m.get(pathOf(req))),
      put: (k, v) => { m.set(pathOf(k), v); return Promise.resolve(); },
      addAll: list => { w.added = list; list.forEach(r => m.set(pathOf(r), { ok: true, tag: 'eingerichtet ' + pathOf(r) })); return Promise.resolve(); }
    };
  };
  const sb = {
    self: {
      addEventListener(t, f) { w.made[t] = f; },
      location: { origin: 'https://' + hostname, hostname, search: search || '' },
      skipWaiting() { w.skipped++; return Promise.resolve(); },
      clients: { claim() { w.claimed++; return Promise.resolve(); } }
    },
    URL, Promise,
    Request: function (url, opts) { this.url = url; this.cache = opts && opts.cache; },
    setTimeout: (fn, ms) => { w.timers.push({ fn, ms }); return w.timers.length; },
    clearTimeout: id => { if (id) w.timers[id - 1] = null; },
    caches: {
      open: name => Promise.resolve(cacheOf(name)),
      match: req => { for (const m of w.stores.values()) { const hit = m.get(pathOf(req)); if (hit) return Promise.resolve(hit); } return Promise.resolve(undefined); },
      keys: () => Promise.resolve(Array.from(w.stores.keys())),
      delete: name => Promise.resolve(w.stores.delete(name))
    },
    fetch: req => { w.netCalls++; return w.net(req); }
  };
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), sb, { filename: 'sw.js' });
  w.sb = sb;
  w.resp = tag => ({ ok: true, tag, clone: () => w.resp(tag + ' (Kopie)') });
  w.settle = async () => { for (let i = 0; i < 8; i++) await new Promise(r => setImmediate(r)); };
  // ask: eine Anfrage stellen; state.v ist die Antwort, sobald sie da ist
  w.ask = (url, method) => {
    const state = { asked: false, v: undefined, done: false };
    w.made.fetch({
      request: { method: method || 'GET', url },
      respondWith(pr) { state.asked = true; Promise.resolve(pr).then(v => { state.v = v; state.done = true; }, () => { state.done = true; state.failed = true; }); },
      waitUntil(pr) { w.kept.push(pr); }
    });
    return state;
  };
  w.fire = () => { const t = w.timers.slice(); w.timers.forEach((x, i) => { w.timers[i] = null; }); t.forEach(x => x && x.fn()); };
  w.lifecycle = async name => { let pr; w.made[name]({ waitUntil(x) { pr = x; } }); await pr; };
  return w;
}

async function swChecks() {
  // ----- Betrieb (jede Adresse außer dem eigenen Rechner): immer aus dem Speicher der eigenen Fassung -----
  const P = swWorld('sila.test');
  ok(P.sb.DEV === false, 'sw.js: im Betrieb kein Entwicklungsmodus');
  ok(typeof P.made.fetch === 'function' && typeof P.made.install === 'function' && typeof P.made.activate === 'function', 'sw.js: richtet ein, übernimmt und beantwortet Anfragen');
  // Einrichten: jede Datei frisch vom Server, alle auf einmal, erst danach übernehmen
  await P.lifecycle('install');
  ok(Array.isArray(P.added) && P.added.length === P.sb.FILES.length, 'sw.js: Einrichten lädt alle Dateien der Fassung auf einmal');
  ok(P.added.every(r => r.cache === 'reload'), 'sw.js: Einrichten holt jede Datei frisch vom Server (nicht aus dem Zwischenspeicher des Browsers)');
  ok(P.added.every(r => r.url.endsWith('?v=' + P.sb.CACHE)), 'sw.js: Einrichten hängt die Fassung an jede Adresse (kein Zwischenspeicher im Netz kann eine ältere Datei liefern)');
  ok(P.sb.FILES.every(f => P.stores.get(P.sb.CACHE).has(new URL(f, 'https://sila.test/').pathname)), 'sw.js: Nach dem Einrichten liegt jede Datei der Liste im Speicher der Fassung');
  ok(P.skipped === 1, 'sw.js: nach dem vollständigen Einrichten sofort übernehmen');
  // Übernehmen: Speicher älterer Fassungen löschen, den eigenen behalten
  P.stores.set('sila-v0.0.1', new Map([['/app.js', { ok: true, tag: 'alt' }]]));
  await P.lifecycle('activate');
  ok(Array.from(P.stores.keys()).join() === P.sb.CACHE, 'sw.js: Übernehmen löscht den Speicher älterer Fassungen und behält den eigenen');
  ok(P.claimed === 1, 'sw.js: Übernehmen übernimmt offene Seiten');
  // Anfragen: aus dem Speicher, ohne das Netz zu fragen, auch wenn das Netz hängt
  P.net = () => new Promise(() => {});
  let r = P.ask('https://sila.test/app.js');
  await P.settle();
  ok(r.done && r.v && r.v.tag === 'eingerichtet /app.js', 'sw.js im Betrieb: Antwort aus dem Speicher der eigenen Fassung');
  ok(P.netCalls === 0, 'sw.js im Betrieb: Das Netz wird dafür nicht gefragt (hängendes Netz hält die App nicht auf)');
  r = P.ask('https://sila.test/?self=1');
  await P.settle();
  ok(r.done && r.v && r.v.tag === 'eingerichtet /', 'sw.js im Betrieb: Seite mit Zusatz in der Adresse kommt aus dem Speicher');
  ok(P.timers.length === 0, 'sw.js im Betrieb: kein Zeitgeber nötig');
  // was im Speicher fehlt, kommt aus dem Netz und wird nicht nachträglich in die Fassung gemischt
  P.net = () => Promise.resolve(P.resp('Netz'));
  r = P.ask('https://sila.test/unbekannt.png');
  await P.settle();
  ok(r.done && r.v.tag === 'Netz' && P.netCalls === 1, 'sw.js im Betrieb: Was im Speicher fehlt, kommt aus dem Netz');
  ok(!P.stores.get(P.sb.CACHE).has('/unbekannt.png'), 'sw.js im Betrieb: Der Speicher der Fassung wird nicht nachträglich verändert');
  ok(!P.ask('https://anderswo.test/app.js').asked, 'sw.js: fremde Adresse wird nicht beantwortet');
  ok(!P.ask('https://sila.test/app.js', 'POST').asked, 'sw.js: POST wird nicht beantwortet');

  // ----- Entwicklung am eigenen Rechner: erst Netz, mit Zeitgrenze -----
  ok(swWorld('127.0.0.1').sb.DEV === true && swWorld('localhost').sb.DEV === true, 'sw.js: eigener Rechner gilt als Entwicklung');
  ok(swWorld('prod.localhost').sb.DEV === false && swWorld('sadik-deniz-cakmak.github.io').sb.DEV === false, 'sw.js: jede andere Adresse gilt als Betrieb');
  const D = swWorld('localhost');
  ok(D.sb.WAIT_MS >= 2000 && D.sb.WAIT_MS <= 5000, 'sw.js Entwicklung: Zeitgrenze zwischen zwei und fünf Sekunden');
  D.net = () => Promise.resolve(D.resp('Netz 1'));
  r = D.ask('https://localhost/app.js?v=1');
  await D.settle();
  ok(r.done && r.v.tag === 'Netz 1', 'sw.js Entwicklung: mit Netz kommt die Antwort aus dem Netz');
  const own = D.stores.get(D.sb.CACHE);
  ok(own && own.get('/app.js') && own.get('/app.js').tag === 'Netz 1 (Kopie)', 'sw.js Entwicklung: mit Netz wird der Speicher aufgefrischt');
  ok(D.timers.every(x => x === null), 'sw.js Entwicklung: mit Netz bleibt kein Zeitgeber offen');
  D.net = () => Promise.reject(new Error('offline'));
  r = D.ask('https://localhost/app.js');
  await D.settle();
  ok(r.done && r.v && r.v.tag === 'Netz 1 (Kopie)', 'sw.js Entwicklung: ohne Netz sofort aus dem Speicher');
  let late;
  D.net = () => new Promise(res => { late = res; });
  r = D.ask('https://localhost/app.js');
  await D.settle();
  ok(!r.done, 'sw.js Entwicklung: hängendes Netz, vor der Zeitgrenze noch keine Antwort');
  ok(D.timers.filter(Boolean).length === 1 && D.timers.filter(Boolean)[0].ms === D.sb.WAIT_MS, 'sw.js Entwicklung: ein Zeitgeber mit der Zeitgrenze läuft');
  D.fire();
  await D.settle();
  ok(r.done && r.v && r.v.tag === 'Netz 1 (Kopie)', 'sw.js Entwicklung: nach der Zeitgrenze aus dem Speicher');
  ok(D.kept.length >= 3, 'sw.js Entwicklung: Der Browser wird gebeten, auf die späte Antwort zu warten');
  late(D.resp('Netz spät'));
  await D.settle();
  ok(r.v.tag === 'Netz 1 (Kopie)', 'sw.js Entwicklung: späte Antwort ersetzt die schon gegebene nicht');
  ok(own.get('/app.js').tag === 'Netz spät (Kopie)', 'sw.js Entwicklung: späte Antwort frischt den Speicher auf');
  D.net = () => new Promise(res => { late = res; });
  r = D.ask('https://localhost/neu.js');
  await D.settle();
  D.fire();
  await D.settle();
  ok(!r.done, 'sw.js Entwicklung: hängendes Netz ohne Kopie, es wird weiter gewartet');
  late(D.resp('Netz neu'));
  await D.settle();
  ok(r.done && r.v.tag === 'Netz neu', 'sw.js Entwicklung: hängendes Netz ohne Kopie, die Antwort aus dem Netz gilt');
}

swChecks().catch(e => { ok(false, 'sw.js: Prüfung abgebrochen: ' + (e && e.stack)); }).then(() => {
  console.log(`${checks} Prüfungen, ${failures} Fehler${STRICT ? ' (streng)' : ''}`);
  process.exit(failures ? 1 : 0);
});
