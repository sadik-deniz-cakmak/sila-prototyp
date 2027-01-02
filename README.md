# Sila: Verständigung bei Hajj und Umrah (Prototyp)

## In English (short)

**Sila** (صلة, “connection”) is a demo of a communication aid for the first minutes in an emergency department or field clinic in Makkah and Madinah, when staff and pilgrim share no language.

**Video (47 seconds, no sound):**

[![Sila: The first minutes, in their language. Click to play the video.](media/sila_teaser_en.jpg)](https://sadik-deniz-cakmak.github.io/sila-prototyp/media/sila_teaser_en.mp4)

- **What it does:** The pilgrim answers a short self-report in their own language, with pictures and read-aloud. Staff can also play fixed, pre-translated sentences and record yes/no answers. Both end in one handover for staff, in Arabic or English, with a box “Still to clarify”.
- **Languages for pilgrims:** Urdu, Arabic, Indonesian, Turkish, Bengali, Persian, Hausa, French, English, German. Staff interface: Arabic, English, German.
- **Principles:** fixed sentences only (no free machine translation), no diagnosis and no triage suggestion, safety answers are repeated and confirmed, a human can be called on every page, case data stay on the device and are deleted when the case ends.
- **What it is not:** not a medical device, not validated, not for use with real patients. The sentences are not clinically reviewed. The translations are drafts; only Urdu has been reviewed in part by a university lecturer of the language. Read-aloud uses the device voice.
- **Try it:** <https://sadik-deniz-cakmak.github.io/sila-prototyp/> (add `?staff=en` or `?staff=ar` for the staff language). It runs in the browser, also offline after the first load. “Device check” on the start page shows version, offline storage and voices.
- **Feedback:** the page “What Sila adds for Hajj and Umrah” in the app gives a contact address.
- **Use:** Sila may be tried out and shown free of charge for research, teaching and evaluation. For any other use, including use with patients, please ask first.
- **Status:** private, unpaid project; looking for clinicians and researchers who want to evaluate it. The detailed description below is in German.

Stand 02.01.2027, Fassung 0.12.1. Sila (صلة, „Verbindung") hilft Personal und Pilgern, sich in Notaufnahme, Feldklinik und im Freien zu verständigen, wenn sie keine gemeinsame Sprache haben. Der Prototyp ist eine Web-App. Sie läuft im Browser, nach dem ersten Laden auch ohne Internet, und braucht keinen App-Store.

**Nutzung:** Sila darf für Forschung, Lehre und Bewertung kostenlos ausprobiert und gezeigt werden. Für jede andere Nutzung, auch für den Einsatz mit Patienten, bitte vorher anfragen.

**Neu in v0.12.1 (02.01.2027), nur behobene Fehler; Fragen und Aufbau wie in v0.12.0:**

- **Eigenes Handy:** Der Zwischenstand übersteht ein Neuladen mitten in der Selbstauskunft. Auf der Seite mit dem Code gibt es „Meine Antworten löschen“ mit Rückfrage; danach kann eine zweite Person am selben Handy beginnen. Der fertige Code gilt höchstens zwölf Stunden. Hat die Person am Handy nach einem Menschen gefragt, steht das nach dem Einlesen in der Übergabe.
- **Tippen:** Ein Doppeltipp auf eine Kachel hebt die Auswahl nicht mehr auf. Nach „Nein“ bei der Einwilligung führt der Zurück-Pfeil wieder zur Einwilligung, am Tablet und am Handy. Nach jeder Antwort springt der Fokus für Tastatur und Bildschirmleser auf die neue Frage.
- **Schmerzskala:** Alle Felder haben einen sichtbaren Rand; am Handy sind sie höher und weiter auseinander.
- **Vitalzeichen:** Komma sowie arabische und persische Ziffern werden erkannt. Liegt eine Eingabe außerhalb weiter technischer Grenzen („394“ statt „39,4“), steht am Feld und unter „Noch zu klären“ neutral „Eingabe prüfen“, und der Wert geht nicht als Messwert in den QR-Code. Die Übergabe nennt die Uhrzeit der letzten Eingabe.
- **Zählung:** Öffnet das Personal die Seite „Dolmetschung“, gilt das nicht mehr als Anfrage der Person.
- **Fall-Code:** drei Buchstaben und drei Ziffern statt zwei und zwei, damit er an vollen Tagen kaum noch doppelt vorkommt. Codes älterer Fassungen werden weiter gelesen.
- **Schließen der Seite:** Der Browser fragt jetzt nach, sobald irgendetwas eingetragen ist, auch nur ein Messwert.
- **Arabisch:** Die Einwilligung passt für Frauen und Männer. Im Urdu steht dort weiter die allgemeine Form, bis ein Mensch eine bessere geprüft hat.

**Neu in v0.12.0 (01.01.2027), vier Warnzeichen:** Fünf neue Ja-Nein-Fragen nach Zeichen, die das „Interagency Integrated Triage Tool“ der WHO nennt (<https://www.who.int/tools/triage>, abgerufen 20.11.2026) und die bisher fehlten; der Arzt, der den Fragenkatalog durchgesehen hat, hat ihnen zugestimmt. Steifer Nacken bei „Kopfschmerzen“; plötzlicher Sehverlust bei „Problem mit den Augen“; „Können Sie Wasser lassen?“ bei „Probleme beim Wasserlassen“; Blutung außerhalb der Regel und starke Bauchschmerzen bei „Frauengesundheit oder Schwangerschaft“. Sila fragt danach und gibt die Antwort in der Übergabe weiter. Es hebt nichts hervor, stuft nichts ein und ruft niemanden von selbst; das prüft der automatische Test. Die neuen Sätze sind in allen Sprachen Entwürfe, auch auf Urdu.

**Neu in v0.11.0 (29.12.2026), nur die Gestaltung; Aufbau, Ablauf, Fragen und Texte wie in v0.10.0:** Ruhigeres Bild. Der Grund ist etwas heller, Karten tragen nur einen hauchdünnen Rand und keinen Schatten, Knöpfe sind Pillen oder Kreise. Piktogramme stehen größer und kräftiger, ohne Kreis dahinter; der Lautsprecher in der Kachel hat keinen Ring mehr. Überschriften stehen in normaler Schreibung statt in kleinen Großbuchstaben. Auf der Startseite steht das Zeichen neben dem Text. Die sechs Vitalzeichen der Übergabe stehen in einer Karte statt in sechs Kästen. Geändert ist nur `styles.css` (dazu Fassungsnummer und Farbe des Grundes in `index.html` und im Manifest).

**Neu in v0.10.0 (28.12.2026), bereit für die Bewertung durch Personal:**

- **Erster Eindruck:** Die Startseite zeigt die zwei Wege der Notaufnahme groß (Selbstauskunft, Gespräch), darunter den Hitzefall; das Satzbuch für Freiwillige steht unter „Weiteres“. Die Sprache des Personals richtet sich beim ersten Start nach dem Browser (Arabisch oder Deutsch, sonst Englisch); `?staff=ar|en|de` und eine frühere Wahl gehen vor. Deutsch steht nur in der Sprachleiste, wenn es gilt oder der Browser deutsch ist. Der Seitentitel folgt der Sprache des Personals.
- **Fassung sichtbar:** Die Fassung steht klein in der Fußzeile jeder Seite und in der Übergabe. Sie wird nur noch in `content.js` gepflegt.
- **Gerätecheck** (von der Startseite): Fassung, Offline-Speicher mit der Zahl der Dateien, Stimme je Sprache mit Hörprobe und dem Schalter für Stimmen aus dem Netz, Lesen mit der Kamera, Wachhalten, Bildschirm, Browser. Alles lässt sich als Text kopieren, zum Beispiel für eine Rückmeldung.
- **Übergabe als Text kopieren:** dieselben Angaben wie auf dem Bildschirm, in derselben Reihenfolge, ohne Formatierung, zum Einfügen in eine Akte. Nach dem Kopieren erinnert ein Hinweis daran, dass der Text Gesundheitsangaben enthält.
- **Der laufende Fall übersteht ein Neuladen** (Entscheidung vom 28.12.2026): Ein versehentliches Neuladen, etwa durch einen Wisch nach unten, löscht den Fall nicht mehr. Einzelheiten unter „Datenschutz im Prototyp“.
- **Gespräch und Übergabe genauer:** Eine abgespielte oder gezeigte Frage ohne getippte Antwort trägt den Vermerk „gefragt, keine Antwort erfasst“ und steht unter „Noch zu klären“. Ein nur gezeigter Satz heißt „gezeigt“, nicht „gesagt“; auf Geräten ohne Stimme für die Sprache ist „Der Person zeigen“ der Hauptknopf. Ein Sprachwechsel nach der ersten Antwort im Gespräch steht in der Übergabe. Bestätigungen aus einem eingelesenen Code heißen „laut Code vom Handy bestätigt“, und die Übergabe nennt, wann die Person am Handy geantwortet hat. Die Zeile „Beginn und Dauer“ trägt das Datum.
- **Rückmeldung:** Die Seite „Was Sila mitbringt“ nennt eine Adresse für Rückmeldungen (ohne Formular, ohne Server).
- **Zweite Verteidigungslinie:** `index.html` erlaubt per Schutzregel (Content-Security-Policy) nur eigene Dateien und kein fremdes Skript und gibt die eigene Adresse nicht nach außen weiter. Das Testprotokoll gibt es nur noch im Testbetrieb (`?test=1`). Eingabefelder bekommen keine Vorschläge des Browsers.
- **Seite „Einlesen“:** Kamerabild und eingefügter Text überstehen ein Neuzeichnen, ein alter Hinweis bleibt nicht stehen, eine verweigerte Kamera bekommt einen eigenen Hinweis. Fasst der QR-Code einen sehr langen Fall nicht, steht ein verständlicher Hinweis da.
- **Hilfsmittel:** Der Fokus bleibt nach jedem Tipp erhalten (nach einem Seitenwechsel auf der Überschrift), die Rückfrage ist beschriftet und schließt mit Escape, Schalter tragen ihren Namen, der Fortschritt hat eine Rolle.
- **Aufnahmen vorbereitet:** Die App kann je Satz eine Aufnahme abspielen (`AUDIO` in `content.js`, auch weibliche Formen) und nimmt sonst die Stimme des Geräts. Noch gibt es keine Aufnahmen; bis dahin ändert sich am Vorlesen nichts.
- **Prüfstand je Satz:** `lang/ur.status.json` nennt die 194 Einträge der Urdu-Fassung, die ein Mensch durchgesehen hat. Ändert jemand einen davon, schlagen `check_lang.js` und der automatische Test fehl.
- **Tests:** ein Zufallsläufer (`node tools/flowtest.js --monkey=Startwert,Schritte`) tippt nur, was auf der Seite steht, und meldet jeden Absturz und jeden fehlenden Text.

**Neu in v0.9.2 (28.12.2026), Betrieb auf echten Geräten:**

- **Zurück-Taste und Wischgeste des Geräts** beenden den Fall nicht mehr. Im Fall wirken sie auf den Seiten der Person wie der eigene Zurück-Knopf; auf den Seiten des Personals öffnen sie das Menü für das Personal. Ohne Fall (Aushang, Einlesen, Überblick) und im Beispielfall führen sie zur Startseite. Bei offener Rückfrage geschieht nichts.
- **Laden aus dem Speicher des Geräts:** Im Betrieb kommt jede Datei aus dem Speicher der eigenen Fassung, ohne auf das Netz zu warten; die App startet so auch bei schlechtem oder hängendem Netz sofort. Eine neue Fassung lädt der Browser im Hintergrund vollständig und frisch vom Server. Erst wenn sie vollständig ist, übernimmt sie; die Seite lädt dann einmal neu, aber nur auf der Startseite ohne Fall, nie mitten in einem Fall. Gemischte Fassungen gibt es damit nicht. Nach einer Veröffentlichung sieht ein Gerät, das die App schon kennt, die neue Fassung deshalb einige Sekunden nach dem Öffnen.
- **Entwicklung am eigenen Rechner** (`localhost`, `127.0.0.1`): weiter „erst Netz“, damit jede Änderung sofort zu sehen ist, mit einer Zeitgrenze von drei Sekunden. Der Betrieb lässt sich am eigenen Rechner unter `http://prod.localhost:8765/` prüfen.
- **Bildschirm bleibt an,** während die Person antwortet, höchstens fünf Minuten nach dem letzten Tipp; danach gilt wieder die Abschaltzeit des Geräts. Nicht auf dem eigenen Handy.
- **Auffangnetz:** Ein Fehler in der Bedienung endet nicht mehr in einer stummen Seite. Das Personal sieht einen Balken in seiner Sprache mit dem Fall-Code und zwei Auswegen; die Antworten und getippte Eingaben bleiben erhalten.
- **Starttext:** Solange die App lädt, steht ein kurzer Hinweis in drei Sprachen da.
- **Behoben:** Wird die Selbstauskunft aus dem Menü gestartet, bevor eine Sprache gewählt ist, kommt zuerst die Sprachwahl der Person; bisher lief sie dann ohne Wahl auf Englisch.

Fassung 0.9.1 wurde nicht einzeln veröffentlicht; sie steckt in 0.9.2.

**Neu in v0.9.1 (27.12.2026), Stimmen:** Die App wählt die Stimme zum Vorlesen jetzt selbst, statt es dem Browser zu überlassen. Ab Werk nimmt sie nur Stimmen, die auf dem Gerät laufen; der vorgelesene Text, auch eine Rückbestätigung mit der Antwort der Person, verlässt das Gerät dann nicht. Bisher konnte der Browser am Rechner eine Stimme aus dem Netz nehmen und den Text an seinen Sprachdienst schicken. Für Vorführungen gibt es auf der Startseite den Schalter „Stimmen aus dem Netz zulassen“: Dann nimmt die App die am besten klingende Stimme. Außerdem bricht die App laufendes Vorlesen nur noch ab, wenn wirklich etwas läuft; ein Abbruch ohne Anlass ließ Chrome gelegentlich den Anfang des nächsten Stücks verschlucken. Unter dem Schalter steht je Sprache, welche Stimme liest und ob sie auf dem Gerät oder im Netz läuft, mit einem Lautsprecher für eine Hörprobe; die Liste wechselt mit dem Schalter sofort. Wird der Schalter in einem anderen Fenster umgestellt, zieht ein schon offenes Fenster sofort nach.

**Neu in v0.9.0 (27.12.2026), Vorlesen:** Der Lautsprecher neben der Frage liest jetzt die Frage und danach jede Antwort der Reihe nach vor; die Kachel, die gerade gelesen wird, trägt einen Rahmen. Das gilt für die Beschwerdetafel und alle Auswahlfragen, nicht für Ja-Nein-Fragen. Der Lautsprecher einer einzelnen Kachel liest weiter nur diese Kachel. Auf der Sprachwahl sagt der Lautsprecher einer Sprache ihren Namen und danach in dieser Sprache „Bitte tippen Sie auf Ihre Sprache“. Der Lautsprecher in den Antwortkacheln hat einen sichtbaren Rand. Am Handy weicht auf Auswahlseiten das Themenbild, damit eine Reihe Antworten mehr auf den Bildschirm passt. Vorgelesen werden nur feste Sätze, weiter mit der Stimme des Geräts; fehlt sie für die Sprache, bleibt es still.

**Neu in v0.8.1 (27.12.2026), Gespräch:** Die Antwortknöpfe „Ja“, „Nein“ und „Unklar“ sind drei einzelne Knöpfe mit sichtbarem Rand statt eines grauen Balkens; gewählt bleibt schwarz, ohne Grün und Rot. Ein zweiter Tipp auf die gewählte Antwort nimmt sie zurück. Bleibt das Gerät stumm, weil ihm die Stimme für die Sprache fehlt, wird der Satz nicht mehr als „gesagt“ vermerkt; mit „Der Person zeigen“ gilt er als gezeigt. In der Übergabe heißt die Zeile jetzt „Abgespielte oder gezeigte Sätze“.

**Neu in v0.8.0 (27.12.2026), Übergabe überarbeitet:** Oben steht jetzt, weswegen die Person da ist: das Hauptproblem in großer Schrift, darunter in einer Zeile Geschlecht, Alter und Sprache. Danach folgen der Kasten „Noch zu klären“, die Vitalzeichen, die Antworten und die Sicherheitsfragen. Die Angaben zur Erfassung (Sprache mit Stand der Übersetzung, Betriebsart, Einwilligung, Beginn und Dauer) stehen am Ende unter „Zur Erfassung“; leere Zeilen entfallen. Am Handy stehen kurze Werte am Ende derselben Zeile, das halbiert die Länge. Beantwortet die Person dieselbe Ja-Nein-Frage in Selbstauskunft und Gespräch verschieden, steht das unter „Noch zu klären“; bisher galt das nur für vier Sicherheitsfragen. Keine Farben, keine Wertung, keine neuen Sätze für Patienten.

**Neu in v0.7.4 (27.12.2026):** Bricht die Person die Selbstauskunft ab, sagt die Übergabe es: „Selbstauskunft nicht abgeschlossen: 2 von 13 Fragen beantwortet“, und alle offenen Fragen stehen unter „Nicht gefragt“, nicht nur die Sicherheitsfragen. Die Seite nach „Person anfordern“ verspricht nicht mehr, das Personal sei schon informiert: Sie bittet, das Gerät dem Personal zu geben, gibt einen kurzen Doppelton ab und hat einen Rückweg in der Sprache der Person. Einen Kanal zum Personal gibt es weiterhin nicht; der Ton hängt nur an diesem Knopf und an den zwei automatischen Anfragen, nie an Symptomen.

**Neu in v0.7.3 (27.12.2026), nach einer eigenen Prüfrunde:** Vier Fehler behoben, die eine falsche Übergabe erzeugen konnten. Wählt mitten im Fall jemand noch einmal eine Sprache, beginnt die Selbstauskunft neu; Geschlecht, Beschwerden und Antworten der Person davor wandern nicht mehr mit. „Weiß nicht“ bei Allergie, Medikamenten, Vorerkrankungen und Schwangerschaft steht jetzt unter „Noch zu klären“, ebenso eine zweite Bildtafel, die nur mit „Weiß nicht“ beantwortet wurde. Eine Auswahl, die nicht zur Frage gehört, wird nicht mehr als Antwort angenommen. Freien Text aus einem eingelesenen Code übernimmt die Übergabe nicht mehr. Dazu zwei Regeln gegen Leerlauf: Eine Folgefrage entfällt, wenn die gleichbedeutende Kachel schon gewählt ist (Atemnot, Kopfschmerzen), und die Frage nach Blut entfällt, wenn die Person „Gar nicht“ erbrochen oder keinen Durchfall hatte.

**Neu in v0.7.2 (27.12.2026):** Die Sprache des Personals aus der Adresse (`?staff=ar`, `?staff=en` oder `?staff=de`) gilt jetzt für den ganzen Besuch und auch ohne Schauseite. Bisher galt sie nur für die erste Seite; nach dem Start eines Falls fiel die App auf Deutsch zurück. Wer auf der Startseite selbst eine Sprache wählt, überschreibt die Angabe aus der Adresse.

**Neu in v0.7.1 (26.12.2026):** Der Sprechmodus hinter „Noch etwas anderes“ ist abgeschaltet. Die Spracherkennung des Browsers schickt Ton an den Browser-Anbieter; das vertrug sich nicht mit dem Satz der Einwilligung „Es wird nichts aufgenommen“. Die Seite bittet jetzt in allen Sprachen, eine Person anzufordern, und die Übergabe nennt das Anliegen unter „Noch zu klären“. Es geht kein Ton und kein frei eingegebener Text mehr an eine Übersetzung. Zum Vorführen mit gespielten Fällen lässt sich der Sprechmodus mit `&speech=1` einschalten.

**Neu in v0.7.0 (26.12.2026), nach der Durchsicht des Fragenkatalogs durch einen Arzt, der seit vielen Jahren Pilger begleitet:** Altersfrage in drei Stufen. Neue Kacheln „Kopfschmerzen" und „Magenprobleme". Zusätzliche Folgefragen bei Atemnot, Erbrechen oder Durchfall, Sturz oder Verletzung (Hergang, Beweglichkeit), Schwäche, Füßen, Augen, Ohren, Haut, Wasserlassen und Frauengesundheit. Bei den Vorerkrankungen die Auswahl „Eine andere Krankheit", nach „Medikamente: Ja" die Frage nach einer Liste. Fasten und letzte Mahlzeit werden weiter gefragt, aber nicht mehr rückbestätigt. **Hitzefall:** ein Knopf auf der Startseite führt nach der Sprachwahl direkt zu den Sätzen zum Handeln (kühler Ort, hinlegen und Beine hoch, Kleidung lockern, kühlen, langsam trinken), danach folgen wenige Ja-Nein-Fragen. Jeder Vorschlag wurde gegen das Triage-Werkzeug der WHO geprüft; nicht übernommen ist, was einer Einstufung durch die App nahekäme. 42 neue Sätze je Sprache, alle maschinelle Entwürfe, einmal blind rückübersetzt.

**Neu in v0.6.0 (nur die Gestaltung, Ablauf und Inhalte wie in v0.5.0):** Aufbau wie auf iPhone und iPad mit großen Titeln, gruppierten Listen, Schaltern und Auswahlleisten. Ruhiger, warmer Grund ohne Farbverläufe, ein Akzent in dunklem Türkisgrün, Hauptknöpfe schwarz. Der Satz in der Sprache der Person steht in der Akzentfarbe und größer als der Satz für das Personal. Lautsprecher-Knöpfe sind 48 Pixel groß, die Hauptaktion der Person bleibt unten am Bildschirmrand stehen. Schrift ist die Systemschrift des Geräts: auf iPhone, iPad und Mac San Francisco, auf anderen Geräten Inter (falls vorhanden), Segoe UI oder Roboto; für Arabisch und Persisch außerhalb von Apple-Geräten IBM Plex Sans Arabic.

**Farben:** Grün ist auf den Seiten der Person allein der Knopf für Ja. Rot tragen der Knopf für Nein und das obere Ende der Schmerzskala. Ja und Nein tragen zusätzlich Haken und Kreuz. Lautsprecher und Hauptknöpfe sind schwarz. Die Schmerzskala läuft von hellem Creme bei 0 über Orange bis zu dunklem Rot bei 10; auf dem Tablet werden die Felder mit dem Wert höher. Erfasste Antworten erscheinen beim Personal neutral dunkel, damit keine Farbe wie eine Wertung wirkt. Alle Textfarben erfüllen 4,5:1, Zeichen und Ränder von Bedienflächen 3:1 (WCAG). Ob die Farben und Zeichen von Pilgern so verstanden werden, ist nicht getestet.

> **Nur Demo.** Alle Sätze sind Entwürfe von Claude (KI) und klinisch nicht geprüft. Die Übersetzungen sind Entwürfe; nur die Urdu-Fassung hat ein Lektor durchgesehen (184 von 233 Sätzen). Der Prototyp ist nicht für echte Patientinnen und Patienten bestimmt.

## Eine Software, drei Wege, eine Übergabe

| Betriebsart | Wer bedient | Wofür |
|---|---|---|
| **Selbstauskunft** | Die Person selbst, am Tablet der Klinik oder am eigenen Handy | Wartebereich: Sprache wählen, Beschwerden antippen, Sicherheitsfragen beantworten. Mit Bildkacheln, Körperkarte, Zahlenskala und Vorlese-Knöpfen, auch ohne Lesen |
| **Gespräch** | Das Personal | Am Patienten: feste Sätze in der Sprache der Person abspielen; sie antwortet mit Ja, Nein oder Zeigen. Mit „Der Person zeigen" erscheint der Satz groß, mit Ja/Nein-Knöpfen, Körperkarte oder Skala |
| **Helfer im Feld** | Freiwillige | Satzbuch für Wegweisung, Hitze und Wasser, verlorene Gruppe. Ohne Falldaten |

Selbstauskunft und Gespräch gehören zum selben Fall. Die Person füllt im Wartebereich aus, danach macht das Personal mit Vitalzeichen und Gespräch weiter. Am Ende steht **eine Übergabe**: Sprache, Hauptproblem, Antworten, Sicherheitsangaben, Gespräch, Vitalzeichen und ein QR-Code ohne Namen. Jeder Fall trägt einen kurzen Zufallscode (zum Beispiel „HKT472"), damit Ausdruck, QR-Code und Person zusammenfinden.

Der Kasten **„Noch zu klären"** oben in der Übergabe nennt, was an der Verständigung offen ist: Sicherheitsfragen, die nicht gestellt wurden, Antworten, die nicht bestätigt sind, unklare Antworten, unterschiedliche Angaben in Selbstauskunft und Gespräch, fehlende Pflichtwerte. Er bewertet nichts klinisch.

## Starten

**Schnell ansehen:** `index.html` im Browser öffnen. Alles funktioniert, nur der Offline-Speicher nicht.

**Mit Offline-Funktion am Rechner:** im Ordner `05_prototyp` den Server starten und `http://127.0.0.1:8765` öffnen.

```
python -m http.server 8765 --bind 127.0.0.1
```

**Auf einem Tablet oder Handy:** Offline-Speicher (Service Worker) gibt es nur über HTTPS oder `localhost`. Entweder die App auf einer HTTPS-Adresse bereitstellen oder das Gerät per USB anschließen und in Chrome unter `chrome://inspect` den Port 8765 weiterleiten. Danach im Chrome-Menü „Zum Startbildschirm hinzufügen" wählen. Die Startseite zeigt unter „Offline-Speicher", ob der Browser den Speicher dauerhaft zugesagt hat.

## Vorführen in fünf Minuten

1. **Startseite.** Oben rechts die Sprache des Personals umschalten (Arabisch, Englisch, Deutsch).
2. **Selbstauskunft** starten, Urdu wählen, „Frau" antippen, „Zu viel Hitze oder Sonne" wählen, ein paar Fragen beantworten. Zeigen: Lautsprecher neben jedem Text, Zurück-Knopf, Rückbestätigung bei Allergien, „Eine Frau anfordern" oben.
3. Über **Personal → Gespräch fortsetzen** in dasselbe Gespräch wechseln: Kategorie „Hitze", einen Satz abspielen, eine Frage mit „Der Person zeigen" groß anzeigen.
4. **Vitalzeichen** eintragen und zur **Übergabe** gehen. Sprache des Personals auf Arabisch stellen: Die Übergabe wechselt samt Schreibrichtung.
5. Zurück zum Start: **„Beispielfall ansehen"** zeigt eine fertige Übergabe, **„Was Sila für Hajj und Umrah mitbringt"** die Anpassungen und die Grenzen.

## Was für Hajj und Umrah angepasst ist

| Thema | Umsetzung im Prototyp |
|---|---|
| Pilgersprachen | Urdu, Arabisch, Indonesisch, Türkisch, Bengalisch, Persisch (Farsi, Dari), Hausa, Französisch, Englisch; dazu Deutsch für Vorführungen. Sprachwahl in eigener Schrift, mit Flaggen als Zusatzhilfe (Arabisch bewusst ohne) |
| Menschen, die nicht lesen | Bildkacheln, Körperkarte, Schmerzskala 0 bis 10 ohne Gesichter, Vorlese-Knopf neben jedem Text |
| Frauen | Frage „Frau oder Mann?" steuert die Anrede in Sprachen mit Geschlecht (weibliche Formen in Arabisch und Urdu) und die Frage nach einer Schwangerschaft. Bei Frauen steht oben „Eine Frau anfordern". Für Geräte im Frauenbereich gibt es eine Einstellung |
| Pilgerthemen | Hitze (Sonne, Trinken, Krämpfe), Fasten, Husten und Halsschmerzen, Füße, verlorene Gruppe, aufgebrauchte Medikamente, Gruppe und Pilgerkarte |
| Arabisch für das Personal | Bedienung und Übergabe auf Arabisch, Englisch oder Deutsch; Arabisch von rechts nach links |
| Ablauf der Notaufnahme | Selbstauskunft, Vitalzeichen und Gespräch in einem Fall |
| Sicherheit | Allergien, Medikamente, Vorerkrankungen und Schwangerschaft werden wiederholt und bestätigt; Fasten und letzte Mahlzeit werden gefragt, aber nicht wiederholt. Nach zwei Ablehnungen steht „nicht bestätigt, mit Dolmetscher klären" in der Übergabe. Fehlende Pflichtwerte der Vitalzeichen werden angezeigt |
| Person anfordern | Knopf auf jeder Patientenseite; das Personal sieht die Sprache und kann eine Video-Dolmetschung rufen (hier nur simuliert) |
| Eigenes Handy | Ein Aushang mit QR-Code startet die Selbstauskunft auf dem Handy der Person (`?self=1`). Das Ergebnis erscheint als QR-Code, den das Personal einliest |
| Datum | auch nach dem Umm-al-Qura-Kalender |
| Keine religiösen Auskünfte | Das Satzbuch verweist bei Fragen zu Riten an die religiöse Beratung |

## Die drei Grundsätze

1. **Nur feste Sätze** im Triage-Teil, keine freie Maschinenübersetzung. Der Sprechmodus hinter „Noch etwas anderes" war die eine Ausnahme und ist seit v0.7.1 abgeschaltet. Wer ihn für eine Vorführung einschaltet, sieht das Ergebnis in der Übergabe als „maschinell übersetzt, ungeprüft".
2. **Keine Diagnose und kein Triage-Vorschlag.** Sila bewertet keine Dringlichkeit und löst keinen Alarm nach Symptomen aus. Vitalzeichen haben keine Schwellen und keine Farben; geprüft wird nur, ob eine Eingabe ein Tippfehler sein kann, mit Grenzen, die jeden möglichen Messwert einschließen sollen. Und erfasste Antworten erscheinen beim Personal neutral, nicht grün oder rot. Automatisch ruft Sila das Personal nur in zwei Fällen, die keine Symptome sind: Die Person hat ihre Gruppe verloren, oder eine freie Angabe ließ sich nicht bestätigen. Die Triage-Kategorie vergibt das Personal nach dem System der Klinik.
3. **Daten bleiben auf dem Gerät.** Ein Dolmetscherpool ist nicht Teil dieses Bausteins.

## Datenschutz im Prototyp

- Falldaten liegen im Arbeitsspeicher und, seit v0.10.0, zusätzlich im Sitzungsspeicher dieses Browserfensters (`sila.case`), damit ein versehentliches Neuladen den Fall nicht löscht. „Fall beenden" löscht beides. Der gesicherte Fall verfällt nach 60 Minuten ohne Tipp und verschwindet mit dem Schließen des Fensters; er wird nur innerhalb derselben Fassungsreihe fortgesetzt, und die Übergabe vermerkt jedes Neuladen. Nicht gesichert werden der Beispielfall, das Satzbuch für Helfer und Schauseiten.
- Im Browser-Speicher stehen nur drei Einstellungen (Sprache des Personals, Frauenbereich, Vorlesen) und **anonyme Zähler**: Zahl der Fälle je Sprache und Betriebsart und Zahl der Anfragen nach einem Menschen (ohne die Seiten, die das Personal selbst öffnet). Keine Antworten, keine Namen. Die Startseite zeigt die Zähler und setzt sie auf Wunsch zurück.
- Auf dem eigenen Handy der Person liegen der Zwischenstand und danach der fertige Code im Sitzungsspeicher des Fensters, damit sie ein Neuladen überstehen. Beides verschwindet mit dem Schließen der Seite oder mit „Meine Antworten löschen“, der Zwischenstand außerdem nach einer Stunde ohne Tipp und der Code nach zwölf Stunden. Nichts davon verlässt das Handy, bis das Personal den Code einliest. Wer „Noch etwas anderes" wählt, bekommt in der Übergabe den Vermerk „persönlich klären"; das gilt am Tablet ebenso.
- Beim Seitenwechsel schaltet die App das Vorlesen ab (und das Mikrofon, falls der Sprechmodus für eine Vorführung eingeschaltet ist). Bei laufendem Fall fragt der Browser nach, bevor die Seite neu geladen oder geschlossen wird.
- QR-Code und Testprotokoll enthalten keine Namen und keine Audiodaten. Das Testprotokoll entsteht nur auf Knopfdruck, und den Knopf gibt es seit v0.10.0 nur im Testbetrieb (`?test=1`).
- Die App lädt nichts aus dem Internet nach. Schrift, Flaggen und QR-Bibliothek liegen im Ordner.
- Der Inhalt eines eingelesenen QR-Codes gilt als fremd: Die App übernimmt nur bekannte Felder und zeigt Texte maskiert an.
- **Vorlesen nur mit Stimmen des Geräts:** Die App nimmt ab Werk nur Stimmen, die der Browser als lokal meldet. Nennt ein Gerät seine Stimmen gar nicht, wählt weiter der Browser. Mit dem Schalter „Stimmen aus dem Netz zulassen“ (Startseite, für Vorführungen) kann der Browser den vorgelesenen Text an seinen Sprachdienst schicken; auf dem eigenen Handy der Person wirkt der Schalter nicht.
- **Kein Mikrofon:** Die App nimmt nichts auf und fragt nicht nach dem Mikrofon. Der Sprechmodus ist seit v0.7.1 abgeschaltet, weil die Spracherkennung des Browsers Ton an den Browser-Anbieter schickt. Mit `&speech=1` lässt er sich für Vorführungen einschalten: nur mit gespielten Fällen, nie mit echten Personen. Auf dem eigenen Handy der Person wirkt der Schalter nicht.

## Sprachen

Die Quelltexte stehen auf Englisch und Deutsch in `content.js` (233 Sätze). Alle anderen Sprachen liegen als Entwurf in `lang/`. Regeln für Übersetzung und Prüfung: `lang/README.md`. Unsicherste Stellen je Sprache: `lang/PRUEFHINWEISE.md`.

| Sprache | Datei | Stand |
|---|---|---|
| Urdu | `lang/ur.js` | 184 Sätze von einem Urdu-Lektor durchgesehen (November 2026), 49 neuere Sätze Entwurf; 11 weibliche Formen |
| Arabisch | `lang/ar.js` | Entwurf, 233 Sätze, weibliche Formen; dazu die Oberfläche für das Personal |
| Indonesisch | `lang/id.js` | Entwurf, 233 Sätze |
| Türkisch | `lang/tr.js` | Entwurf, 233 Sätze |
| Bengalisch | `lang/bn.js` | Entwurf, 233 Sätze, **besonders unsicher** |
| Persisch (Farsi, Dari) | `lang/fa.js` | Entwurf, 233 Sätze |
| Hausa | `lang/ha.js` | Entwurf, 233 Sätze, **besonders unsicher** |
| Französisch | `lang/fr.js` | Entwurf, 233 Sätze |

Vor einem Einsatz gilt der Prozess aus dem Prototyp-Plan: zwei unabhängige Fachübersetzungen, Rückübersetzung, kognitive Interviews und klinische Freigabe.

## Test

```
node tools/flowtest.js            Ablauf und Inhalte
node tools/flowtest.js --strict   zusätzlich: alle Sprachen vollständig, Arabisch für das Personal
node tools/check_lang.js          Sprachdateien gegen die Quelltexte prüfen
```

Der Test lädt die App in eine Node-Umgebung und spielt alle Betriebsarten durch: Selbstauskunft mit Rückbestätigung, Zurück-Knopf, Frau und Mann, Frauenbereich, zweite Bildtafel, „Noch etwas anderes" ohne und mit Sprechmodus, Gespräch mit Zeige-Ansicht, Wechsel zwischen beiden im selben Fall, Helfer, Aushang, Einlesen vom Handy samt Abwehr von fremdem Inhalt, eigenes Handy, Zähler und Browser-Speicher. Er klickt nur, was wirklich auf der Seite steht. Stand 02.01.2027, Version 0.12.1: 6509 Prüfungen, 0 Fehler; mit `--strict` 8890 Prüfungen, 0 Fehler. Er prüft auch, dass keine Sprachdatei ein unsichtbares Steuerzeichen enthält und dass Bengalisch und Persisch ihre eigenen Ziffern zeigen. Seit 15.11.2026 prüft er auch die Piktogramme: Jede Antwortkachel hat ein Bild, auf einer Seite kommt keines doppelt vor, und zwei Namen dürfen nicht dieselbe Zeichnung haben. Geprüft wird auch, ob die App erkennt, für welche Sprachen das Gerät eine Stimme hat, und ob der fertige Code auf dem eigenen Handy ein Neuladen übersteht. Dazu gehört der Schutz vor Doppeltippen: Auf den Seiten der Person zählt ein Tipp in den ersten 350 Millisekunden nach einem Seitenwechsel nicht, damit ein doppelter Tipp nicht ungewollt die nächste Frage beantwortet; auf Auswahlkacheln zählt ein zweiter Tipp innerhalb einer halben Sekunde nicht.

Zusätzlich geprüft: Darstellung mit Chrome auf Tablet- und Handybreite, auf Deutsch und Arabisch; ein unabhängiges Review des Codes mit 20 Funden. Behoben sind daraus unter anderem eine Schleife nach „Person anfordern", eine Sicherheitsantwort im Gespräch, die verloren gehen konnte, eine Übergabe, die nicht zeigte, was nicht gefragt wurde, ein Mikrofon, das beim Seitenwechsel weiterlief, und Lücken beim Prüfen eingelesener Codes. Offen gebliebene Funde stehen unter „Grenzen".

## Demo-Einstiege

An die Adresse anhängen. `&staff=ar|en|de` wählt die Sprache des Personals (seit v0.7.2 für den ganzen Besuch und auch allein, als `?staff=en`), `&lang=ur|ar|id|tr|bn|fa|ha|fr|en|de` die Sprache der Person.

| Adresse | Zeigt |
|---|---|
| `?demo=lang` | Sprachwahl durch die Person |
| `?demo=tlang` | Sprachwahl durch das Personal |
| `?demo=consent`, `?demo=sex` | Einwilligung, Frage „Frau oder Mann?" |
| `?demo=main`, `?demo=more` | Leitsymptome, zweite Bildtafel |
| `?demo=heat`, `?demo=body`, `?demo=pain` | Hitzefrage, Körperkarte, Schmerzskala |
| `?demo=confirm` | Rückbestätigung einer Sicherheitsantwort |
| `?demo=free` | „Noch etwas anderes" auf Türkisch; mit `&speech=1` der Sprechmodus (nur gespielte Fälle) |
| `?demo=human` | „Person anfordern" mit simulierter Video-Dolmetschung |
| `?demo=end`, `?demo=vitals`, `?demo=menu` | Abschluss, Vitalzeichen, Menü für das Personal |
| `?demo=talk`, `?demo=tshow`, `?demo=field` | Gespräch, Zeige-Ansicht, Helfer im Feld |
| `?demo=summary` | fertige Übergabe (Beispielfall) |
| `?demo=about`, `?demo=poster`, `?demo=scan` | Über Sila, Aushang, Einlesen vom Handy |
| `?demo=q&q=cond` | Eine einzelne Frage (`onset`, `vomit_count`, `allergy_what`, `meds_what`, `cond`, `meal` und alle anderen aus `Q`); mit `&sel=cd_diab,cd_bp` die Rückbestätigung dieser Antworten |
| `?self=1` | Selbstauskunft auf dem eigenen Handy |

## Grenzen und nächste Schritte

1. **Sätze:** klinische Durchsicht aller 233 Sätze durch weitere Fachleute, dann Fachübersetzung nach dem Prozess im Prototyp-Plan. Die Struktur nimmt weitere Sprachen ohne Codeänderung auf: eine Datei in `lang/` und ein Eintrag in `LANGS`.
2. **Audio:** Die Gerätestimme ist ein Platzhalter. Für viele Startsprachen hat ein Windows-Rechner keine Stimme. Geprüfte Aufnahmen werden in `content.js` unter `AUDIO` eingetragen und dann statt der Gerätestimme abgespielt.
3. **Piktogramme:** Platzhalter, noch nicht mit Pilgern getestet (Methode nach ISO 9186). Einige Antwortkacheln haben noch kein Bild (Beginn, Häufigkeit, Art der Allergie, Art der Medikamente, Vorerkrankungen, letzte Mahlzeit); dort hilft bisher nur der Lautsprecher. Die Körperkarte braucht einen eigenen Test für „rechts" und „links" und eine Rückansicht.
4. **Einlesen per Kamera** geht nur, wo der Browser QR-Codes erkennt (Chrome auf Android). Sonst den Inhalt einfügen oder den Beispielcode laden. Auf dem eigenen Handy gehen die Antworten verloren, wenn die Person das Fenster schließt; das ist Absicht.
5. **Kein Schutz des Personal-Bereichs:** Der Knopf „Personal" steht auf jeder Patientenseite. Für einen Pilot braucht es eine Sperre (langes Drücken oder Code) und den Kiosk-Modus des Geräts.
6. **Übergabe:** „Beginn" und „Schmerzwert" werden bei mehreren Beschwerden nur einmal gefragt und lassen sich keiner einzelnen Beschwerde zuordnen. Der Satz zum Antworten im Gespräch nennt den „grünen oder roten Knopf"; für Menschen mit Rot-Grün-Schwäche tragen die Knöpfe zusätzlich Haken und Kreuz.
7. **Vorlesen:** Ohne Stimme für die gewählte Sprache bleibt der Lautsprecher stumm. Die Startseite zeigt, für welche Sprachen das Gerät eine Stimme hat.
8. **Schrift:** Urdu erscheint ohne Nastaliq-Schrift, wenn das Gerät keine hat.
9. **Freies Sprechen:** abgeschaltet. Vor einem Einsatz müsste die Spracherkennung auf dem Gerät laufen, ohne Ton nach außen, und der Satz der Einwilligung dazu passen. Die Messung auf dem Zieltablet steht aus; erst danach fällt die Entscheidung zwischen Browser und Android-Hülle. Der Hinweis auf der Seite lautet noch „Sprechen gibt es für Ihre Sprache noch nicht" und nennt den Knopf „Person anfordern", auch wenn er bei Frauen „Eine Frau anfordern" heißt.
10. **Anbindung:** keine Verbindung zu Patientenakte oder Dolmetscherpool. Die Video-Dolmetschung ist simuliert.
11. **Gerätebetrieb:** Kiosk-Modus, Thermodrucker, externer Lautsprecher, dauerhafter Offline-Speicher auf dem Zieltablet.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Seite |
| `content.js` | Sprachen, Sätze (Englisch, Deutsch), Oberfläche des Personals, Fragen, Leitsymptome, Gespräch, Piktogramme |
| `lang/*.js` | Entwurfsübersetzungen je Sprache; `lang/README.md` Regeln, `lang/PRUEFHINWEISE.md` unsicherste Stellen |
| `app.js` | Ablauf aller Betriebsarten, Rückbestätigung, Übergabe, QR-Code, Einlesen, Zähler, Offline-Start |
| `styles.css` | Gestaltung für Tablet, Handy und Druck, auch von rechts nach links |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Offline-Betrieb und Startbildschirm |
| `media/` | kurzes Video zur Demo (Englisch, ohne Ton) mit Vorschaubild; gehört nicht zur App und wird nicht offline gespeichert |
| `tools/flowtest.js`, `tools/check_lang.js` | automatischer Test, Prüfung der Sprachdateien |
| `tools/fetch_fonts.py` | lädt die Schrift neu |
| `vendor/qrcode.js` | QR-Code-Generator von Kazuhiko Arase, Version 1.4.4, MIT-Lizenz |
| `vendor/flags/` | 16 Flaggen aus flag-icons 7.2.3 von Panayiotis Lipiridis, MIT-Lizenz (`LICENSE.txt`) |
| `vendor/fonts/` | IBM Plex Sans Arabic, Schnitte 300/400/600/700, SIL Open Font License 1.1 (`OFL.txt`) |

**Gestaltung:** angelehnt an saudische Behörden-Apps wie Nusuk, damit sie Pilgern und Personal vertraut wirkt: heller, warmer Grund ohne Verläufe, weiße Karten mit großen Rundungen und hauchdünnem Rand, ruhige Überschriften, Linien-Icons in Türkisgrün, schwarze Pillen-Knöpfe. Logo, Name und Bilder von Nusuk oder dem Ministerium sind bewusst nicht übernommen, damit Sila nicht als Angebot des Ministeriums erscheint. Die kräftigen Ja/Nein-Farben bleiben, weil sie Menschen ohne Lesekompetenz helfen.
