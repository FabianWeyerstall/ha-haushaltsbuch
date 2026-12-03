# Browser-Test mit echtem Home Assistant

`run.sh` startet ein frisches Home Assistant mit dem Haushaltsbuch, und
`smoke.mjs` klickt das Panel in Chromium durch: Einrichtung, den
Einrichtungs-Assistenten, ein paar Posten,
alle Tabs, die wichtigsten Dialoge, den Outbank-CSV-Import mit der
Beispieldatei aus `tests/panel/fixtures`, die Statistik danach, eine
Kategorie-Regel und den Demo-Modus. Der Test
schlägt fehl bei jedem JavaScript-Fehler, jeder nicht ladbaren Panel-Datei und
jedem Schritt, dessen erwarteter Text fehlt.

Läuft bei jedem Pull Request (GitHub Actions, Job `browser`). Lokal:

```bash
pip install -r requirements_test.txt
python tests/browser/ha_requirements.py > /tmp/ha-req.txt && pip install -r /tmp/ha-req.txt
npm install --no-save playwright && npx playwright install chromium
tests/browser/run.sh          # anderer Port: HA_PORT=8124 tests/browser/run.sh
```

Die Bilder für CSV-Import und Statistik im README entstehen mit demselben Aufbau:

```bash
SCRIPT=doc-shots.mjs SHOTS=docs/images DOC_LANG=de tests/browser/run.sh
SCRIPT=doc-shots.mjs SHOTS=docs/images/en DOC_LANG=en tests/browser/run.sh
```

## Update von der letzten normalen Version

`upgrade.sh` prüft das Update, das Nutzer ohne Beta-Versionen machen: Home
Assistant startet zuerst mit dem Haushaltsbuch **0.9.2** (aus dem Git-Tag) und
wird befüllt wie von einem echten Nutzer (`upgrade-setup.mjs`: Posten, gleitender
Posten, Budget mit Ausgabe, Bestätigung, Kontostand, Gehaltsmonat, Haushalt).
Dann startet dasselbe Home Assistant mit dem aktuellen Stand, und
`upgrade-check.mjs` prüft: Daten auf das neue Format gehoben, nichts verloren,
Sicherung vor dem Update angelegt, alle Tabs zeigen die alten Daten.

```bash
tests/browser/upgrade.sh      # dauert etwa 25 Sekunden
```

Nach 1.0 kommt die jeweils letzte normale Version als Ausgangspunkt dazu (`UPGRADE_FROM`).
