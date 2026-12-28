/*
 * Sila – prüft die Entwurfsübersetzungen in lang/<code>.js gegen die Quelltexte in content.js.
 *
 * Aufruf im Ordner 05_prototyp:
 *   node tools/check_lang.js            alle Sprachdateien
 *   node tools/check_lang.js ar fa      nur diese Sprachen
 *   node tools/check_lang.js --keys     Liste aller Patientensätze (P) mit englischem und deutschem Quelltext
 *   node tools/check_lang.js --staff    dasselbe für die Oberfläche des Personals (S)
 *   node tools/check_lang.js --reviewed ur --date=2026-11-24 schlüssel1 schlüssel2 …
 *                                       trägt ein: Diese Sätze hat ein Mensch durchgesehen (geändert oder bestätigt).
 *                                       Nur nach einer echten Durchsicht benutzen, nie um eine Fehlermeldung loszuwerden.
 *
 * Prüfstand je Satz (seit v0.10.0): Liegt neben der Sprachdatei eine Datei lang/<code>.status.json, stehen darin die
 * Sätze, die ein Mensch durchgesehen hat, mit Prüfsummen von Übersetzung und Quelltext zum Zeitpunkt der Durchsicht.
 * Lautet ein solcher Satz heute anders, ist das ein Fehler: Geprüftes wird nicht maschinell geändert. Hat sich nur der
 * Quelltext geändert, gibt es einen Hinweis: Die Übersetzung muss dann erneut durchgesehen werden.
 *
 * Fehler (Exit-Code 1): fehlende oder leere Schlüssel, unbekannte Schlüssel, verlorene Platzhalter,
 * HTML-Zeichen oder Zeilenumbrüche im Text. Hinweise: Text gleich dem englischen Quelltext,
 * auffällige Länge. Die Prüfung sagt nichts über die sprachliche Qualität; die beurteilen
 * Muttersprachler und klinisches Personal.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

const root = path.join(__dirname, '..');
const langDir = path.join(root, 'lang');

function loadSource() {
  const sb = {};
  sb.window = sb;
  sb.SILA_LANG = {};
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(path.join(root, 'content.js'), 'utf8'), sb, { filename: 'content.js' });
  return sb.SILA;
}
function loadPack(code) {
  const file = path.join(langDir, code + '.js');
  const sb = {};
  sb.window = sb;
  vm.createContext(sb);
  vm.runInContext(fs.readFileSync(file, 'utf8'), sb, { filename: 'lang/' + code + '.js' });
  return sb.SILA_LANG && sb.SILA_LANG[code];
}
const placeholders = t => (t.match(/\{\w+\}/g) || []).sort().join(',');
// Prüfsumme eines Textes (kurz genug zum Lesen, lang genug gegen Zufall)
const sum = t => crypto.createHash('sha256').update(String(t), 'utf8').digest('hex').slice(0, 12);
const statusFile = code => path.join(langDir, code + '.status.json');
function loadStatus(code) {
  if (!fs.existsSync(statusFile(code))) return null;
  return JSON.parse(fs.readFileSync(statusFile(code), 'utf8'));
}
// Quelltext zu einem Schlüssel der Sprachdatei (weibliche Formen gehören zum selben Quelltext)
const sourceOf = (C, key) => { const e = C.P[key.split('|')[0]]; return e ? e.en + '\n' + e.de : null; };
// doppelte Schlüssel im Text der Datei: Beim Laden gewinnt still der spätere
function duplicateKeys(code) {
  const text = fs.readFileSync(path.join(langDir, code + '.js'), 'utf8');
  const out = [];
  for (const block of text.split(/\n  S: \{/)) {
    const seen = new Set();
    for (const m of block.matchAll(/^\s*"([^"\n]+)":/gm)) { if (seen.has(m[1])) out.push(m[1]); seen.add(m[1]); }
  }
  return out;
}

const C = loadSource();
const args = process.argv.slice(2);

if (args[0] === '--keys' || args[0] === '--staff') {
  const dict = args[0] === '--keys' ? C.P : C.S;
  for (const k of Object.keys(dict)) console.log(`${k}\n  en: ${dict[k].en}\n  de: ${dict[k].de}`);
  console.log(`\n${Object.keys(dict).length} Schlüssel`);
  process.exit(0);
}

if (args[0] === '--reviewed') {
  const code = args[1];
  const date = (args.find(a => a.indexOf('--date=') === 0) || '').slice(7);
  const keys = args.slice(2).filter(a => a.indexOf('--') !== 0);
  if (!code || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !keys.length) {
    console.log('Aufruf: node tools/check_lang.js --reviewed <code> --date=JJJJ-MM-TT schlüssel1 schlüssel2 …');
    process.exit(1);
  }
  const pack = loadPack(code);
  const unknown = keys.filter(k => typeof pack.P[k] !== 'string' || sourceOf(C, k) === null);
  if (unknown.length) { console.log('unbekannte Schlüssel, nichts eingetragen: ' + unknown.join(', ')); process.exit(1); }
  const st = loadStatus(code) || { lang: code, note: 'Prüfstand je Satz: Diese Schlüssel hat ein Mensch durchgesehen (geändert oder bestätigt). tr und src sind Prüfsummen von Übersetzung und Quelltext (Englisch und Deutsch) zum Zeitpunkt der Durchsicht. Pflege: node tools/check_lang.js --reviewed (siehe lang/README.md).', reviewed: date, keys: {} };
  st.reviewed = date;
  for (const k of keys) st.keys[k] = { tr: sum(pack.P[k]), src: sum(sourceOf(C, k)), on: date };
  fs.writeFileSync(statusFile(code), JSON.stringify(st, null, 1) + '\n', 'utf8');
  console.log(code + ': ' + keys.length + ' Sätze als durchgesehen eingetragen (' + date + '), insgesamt ' + Object.keys(st.keys).length);
  process.exit(0);
}

const codes = args.length ? args : fs.readdirSync(langDir).filter(f => /^[a-z]{2}\.js$/.test(f)).map(f => f.slice(0, 2)).sort();
const STAFF = C.STAFF_LANGS.map(l => l.code).filter(c => c !== 'en' && c !== 'de');
const SAME_OK = /^(ok|\d+)$/i;
let totalErrors = 0;

for (const code of codes) {
  const errors = [];
  const notes = [];
  let pack;
  try { pack = loadPack(code); } catch (e) { errors.push('Datei lässt sich nicht laden: ' + e.message); }
  if (!errors.length && (!pack || typeof pack.P !== 'object')) errors.push('SILA_LANG.' + code + '.P fehlt');
  let done = 0;
  let fem = 0;
  if (!errors.length) {
    if (!C.LANGS.some(l => l.code === code)) errors.push('Sprache ' + code + ' steht nicht in LANGS (content.js)');
    for (const k of Object.keys(C.P)) {
      const t = pack.P[k];
      if (typeof t !== 'string' || !t.trim()) { errors.push('fehlt: ' + k); continue; }
      done++;
    }
    for (const k of Object.keys(pack.P)) {
      const [base, suffix, ...rest] = k.split('|');
      if (!C.P[base] || rest.length || (suffix !== undefined && suffix !== 'f')) { errors.push('unbekannter Schlüssel: ' + k); continue; }
      const t = pack.P[k];
      if (typeof t !== 'string' || !t.trim()) { errors.push('leer: ' + k); continue; }
      if (suffix === 'f') fem++;
      if (placeholders(t) !== placeholders(C.P[base].en)) errors.push(`Platzhalter stimmen nicht: ${k} (erwartet ${placeholders(C.P[base].en) || 'keine'})`);
      if (/[<>]/.test(t)) errors.push('HTML-Zeichen in: ' + k);
      if (/[\r\n\t]/.test(t)) errors.push('Zeilenumbruch oder Tabulator in: ' + k);
      if (t !== t.trim()) errors.push('Leerzeichen am Rand: ' + k);
      if (t === C.P[base].en && !SAME_OK.test(t)) notes.push('gleich dem englischen Quelltext: ' + k);
      if (t.length > C.P[base].en.length * 3 + 30) notes.push('auffällig lang: ' + k);
      if (suffix === 'f' && t === pack.P[base]) notes.push('weibliche Form gleich der Grundform: ' + k);
    }
    duplicateKeys(code).forEach(k => errors.push('Schlüssel steht doppelt in der Datei: ' + k));
    if (pack.S) {
      for (const k of Object.keys(C.S)) {
        const t = pack.S[k];
        if (typeof t !== 'string' || !t.trim()) { errors.push('S fehlt: ' + k); continue; }
        if (placeholders(t) !== placeholders(C.S[k].en)) errors.push('S Platzhalter stimmen nicht: ' + k);
        if (/[<>]/.test(t)) errors.push('S HTML-Zeichen in: ' + k);
      }
      for (const k of Object.keys(pack.S)) if (!C.S[k]) errors.push('S unbekannter Schlüssel: ' + k);
    } else if (STAFF.includes(code)) {
      notes.push('noch keine Texte für die Oberfläche des Personals (S)');
    }
  }
  // Prüfstand je Satz
  let stand = '';
  if (!errors.length || pack) {
    let st = null;
    try { st = loadStatus(code); } catch (e) { errors.push('Prüfstand (' + code + '.status.json) lässt sich nicht lesen: ' + e.message); }
    if (st && pack && pack.P) {
      const reviewed = Object.keys(st.keys || {});
      let stale = 0;
      for (const k of reviewed) {
        if (typeof pack.P[k] !== 'string') { errors.push('geprüfter Satz fehlt in der Sprachdatei: ' + k); continue; }
        if (sum(pack.P[k]) !== st.keys[k].tr) errors.push('geprüfter Satz wurde geändert: ' + k + ' (Geprüftes nicht maschinell ändern; nach einer neuen Durchsicht mit --reviewed eintragen)');
        else if (sourceOf(C, k) === null || sum(sourceOf(C, k)) !== st.keys[k].src) { stale++; notes.push('Quelltext seit der Durchsicht geändert, Übersetzung erneut durchsehen lassen: ' + k); }
      }
      const drafts = Object.keys(pack.P).filter(k => !st.keys[k]).length;
      stand = ', durchgesehen ' + reviewed.length + ' · Entwurf ' + drafts + (stale ? ' · Quelltext geändert ' + stale : '');
    }
  }
  totalErrors += errors.length;
  const total = Object.keys(C.P).length;
  console.log(`${code}: ${done}/${total} Phrasen, ${fem} weibliche Formen${pack && pack.S ? ', S ' + Object.keys(pack.S).length + '/' + Object.keys(C.S).length : ''}${stand}, ${errors.length} Fehler, ${notes.length} Hinweise`);
  errors.slice(0, 400).forEach(e => console.log('  FEHLER ' + e));
  notes.slice(0, 60).forEach(n => console.log('  Hinweis ' + n));
}
process.exit(totalErrors ? 1 : 0);
