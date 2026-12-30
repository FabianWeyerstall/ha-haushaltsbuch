# Changelog

Was sich in jeder Version geändert hat. Die neueste Version steht oben.

Ob nach einem Update ein Neustart von Home Assistant nötig ist, steht in den
Release-Notes auf GitHub und in HACS. Der Hinweis wird beim Veröffentlichen
automatisch aus den geänderten Dateien ermittelt (siehe `scripts/release_notes.py`).

## 1.5.0 – 2026-12-03

### Neu
- **Kategorie-Regeln** unter „Mehr“: z.B. „Empfänger enthält *bäckerei* → Budget Lebensmittel“. Eine Regel prüft Empfänger, Verwendungszweck oder beides und führt zu einer Kategorie, einem Budget oder einem Posten. Eine Vorschau zeigt beim Anlegen, welche gespeicherten Umsätze passen; „nur ganze Wörter“ verhindert Fehltreffer wie „dm“ in „Admiral“. Die oberste passende Regel gewinnt, die Reihenfolge lässt sich ändern.
- Regeln gelten in der Statistik und beim CSV-Import (Budget-Regeln tragen Ausgaben ein, Posten-Regeln haken Termine ab). Von Hand Zugeordnetes und gemerkte Empfänger gehen immer vor.
- Beim **Zuordnen** eines Umsatzes gibt es für die Zukunft drei Wahlen: nur dieser Umsatz, alle Umsätze dieses Empfängers (wie bisher) oder eine neue Regel mit vorgeschlagenem Wort.
- README: Abschnitte zu Assistent, Demo und Regeln mit Bildern (Deutsch und Englisch).

## 1.4.0 – 2026-12-03

### Neu
- **Demo-Modus**: Unter „Mehr“ → „Demo ansehen“ (und beim ersten Start) lässt sich das Haushaltsbuch mit Beispieldaten ausprobieren: ein Haushalt mit Gehalt, festen Kosten, Budgets samt Ausgaben und einem Jahr Umsätzen für die Statistik. Ein oranges Band oben zeigt, dass die Demo läuft. Alles lässt sich anlegen, ändern und importieren.
- Die Demo liegt nur im Arbeitsspeicher und nur für dich. Sie wird nie gespeichert, kommt nie in Sicherungen, Sensoren oder den Kalender und berührt deine echten Daten nicht. Beim Beenden wird sie verworfen; „Beenden und selbst einrichten“ öffnet danach den Einrichtungs-Assistenten.

## 1.3.0 – 2026-12-03

### Neu
- **Einrichtungs-Assistent**: Wer noch keine Posten hat, wird beim ersten Öffnen begrüßt und wählt zwischen „Einrichten“ und „Kontoauszug importieren“. Einrichten geht in vier kurzen Schritten: Gehalt (am Tag X, letzter Werktag oder z.B. letzter Donnerstag, auf Wunsch als Gehaltsmonat) und eine weitere Einnahme, feste Kosten zum Abhaken mit Betrag und Tag, Budgets mit Sammeltopf „Ungeplantes“, Kontostand. Am Ende steht, was pro Monat übrig bleibt.
- Neue Karte **Hilfe zum Start** unter „Mehr“: Dort lässt sich der Assistent jederzeit wieder öffnen, auch um später Posten dazuzunehmen.

## 1.2.0 – 2026-12-01

Die ruhigere Optik aus 1.2.0rc1 (Einzelheiten darunter), dazu:

### Neu
- **Hauptzahlen zählen hoch**: Beim ersten Öffnen zählen die großen Zahlen (frei bis zum Gehalt, Kontostand, Budgets, Übersicht, Statistik) kurz von 0 auf ihren Wert. Jede Zahl nur einmal pro Öffnen; bei „Bewegung reduzieren“ im System stehen sie sofort da.

### Behoben
- Der Budget-Stand rechnet mit dem Datum der Zeitzone von Home Assistant statt der Systemzeit. Kurz nach Mitternacht konnte eine neue Ausgabe sonst im falschen Monat landen.

## 1.2.0rc1 – 2026-12-01

Beta. Die App wirkt ruhiger und aufgeräumter, mit ein paar neuen Abkürzungen.

### Geändert
- **Vier Tabs plus „Mehr“** statt sieben: Zeitleiste (mit Umschalter Liste/Kalender), Posten, Übersicht (mit Umschalter Überblick/Monate), Statistik. Unter **Mehr** liegen Importieren/Exportieren, Haushalte und Sicherungen. Auf dem iPhone passt die Leiste ohne Wischen.
- **Zeitleiste oben**: eine große Zahl, was bis zum nächsten Gehalt (ohne Gehaltsmonat: bis Monatsende) frei ist. Darunter zwei kleine Kacheln: Kontostand (antippen zum Ändern) und alle Budgets des Monats zusammen mit Balken.
- **Kompaktere Zeilen**: Sicherheit als farbiger Punkt mit Legende unter der Liste statt Etikett in jeder Zeile, Ausgaben in normaler Schrift, nur Einnahmen grün, Symbole in Kästchen in der Farbe ihrer Kategorie. Sonderposten mit ★ hinter dem Namen.
- **Budget-Anteile in der Zeitleiste** bleiben sichtbar, jetzt als schlanke graue Zeile („Lebensmittel-Budget, 7 Tage“).
- **Zu bestätigen**: ✓ und ✕ direkt in der Zeile statt zwei Knöpfen darunter, „Alle … gebucht“ oben rechts.
- **Weniger Erklärtext**: Die meisten Erklärungen stehen jetzt im ⓘ neben der Überschrift.
- **Posten**: eine Liste mit Kategorie-Überschriften. Oben eine Zeile mit Ausgaben pro Monat, festen Kosten und Budgets; die übrigen Zahlen stehen nur noch in der Übersicht.
- Karten mit dünnem Rand statt Schatten.
- Die Budget-Karte steht in der Übersicht; in der Zeitleiste führt die Budget-Kachel dorthin.

### Neu
- **Kurz gesagt** oben in der Übersicht: der Monat in ein paar Sätzen (Budget im Plan oder drüber, was bis zum Gehalt bleibt, überzogene Budgets, Abbuchungen der nächsten 10 Tage, größte Abbuchung).
- **Budget ausgleichen**: Ist ein Budget überzogen, steht darunter z.B. „Ausgleichen mit 22 € aus Lebensmittel“. Ein Tipp verschiebt das Geld für diesen Monat; die Umbuchung steht in beiden Budgets und lässt sich mit ✕ zurücknehmen.
- **„+“-Knopf** unten rechts auf Zeitleiste, Posten und Übersicht: Ausgabe erfassen oder neuer Posten.
- **Rückgängig** statt Nachfrage: Nach dem Löschen eines Postens oder einer Ausgabe steht unten kurz „Rückgängig“.
- Leere Statistik mit Knopf **Umsätze importieren**.
- Browser-Test: dunkles Design per `COLOR_SCHEME=dark`; Doku-Bilder der Haupt-Tabs entstehen jetzt mit `doc-shots.mjs`.

## 1.1.1 – 2026-11-10

### Behoben
- Ausgeklappte Auswahllisten (z. B. „Umsatz zuordnen“ → „Gehört zu“) waren mit dunklem Design kaum lesbar: hellgraue Schrift auf weißer Liste. Die Einträge haben jetzt die Farben des Designs, in hell und dunkel.

## 1.1.0 – 2026-11-08

### Geändert
- Statistik, „Ausgaben nach Kategorie“: Umsätze, die einem Posten oder Budget zugeordnet sind, zählen jetzt zur Kategorie dieses Postens (z. B. Miete → Wohnen), auch rückwirkend. Beim Aufklappen stehen die Posten als Unterkategorien. Nur Umsätze ohne Posten behalten die Kategorie der Bank.

### Neu
- „Umsatz zuordnen“: Wahl **„Nur Kategorie festlegen (ohne Posten)“** für Käufe, die zu keinem Posten gehören, für einen Umsatz oder alle Umsätze eines Empfängers. Feld leer lassen nimmt die Kategorie wieder weg.
- Ein neuer einmaliger Posten übernimmt die Kategorie aus dem Dialog.

### Behoben
- Ein Budget, das mitten im Monat beginnt, zählt im ersten Monat den vollen Betrag statt eines Teilbetrags, verteilt auf die restlichen Tage. Preisänderungen gelten für den Monat, in den ihr Datum fällt.

## 1.0.0 – 2026-11-08

Die erste stabile Version. Ab jetzt bleibt das Datenformat verlässlich: Updates heben die Daten automatisch an und sichern vorher. Alles Neue seit 0.9.2 auf einen Blick (Einzelheiten in den Beta-Versionen darunter):

### Neu
- **CSV-Import der Kontoumsätze**: Outbank, CSV jeder Bank mit „Welche Spalte ist was?“ und CAMT.053. Abgleich mit deinen Posten, Vorschläge für neue Posten und Budgets, Preisänderungen, alte Anbieter laufen unter dem heutigen Posten zusammen.
- **Tab „Statistik“** mit echten Umsätzen: Monat, Jahr, alle Jahre, Kategorien und Empfänger, dazu Auswertungen wie vergessene Abos, Budgets aus echten Zahlen und Preisentwicklung. Mit Gehaltsmonat laufen auch hier die Monate von Gehalt zu Gehalt.
- **Sicherungen** im Haushalt-Tab (nur Admins), automatisch vor jedem Import, vor dem Zurückspielen und vor Datenformat-Updates.
- **Posten duplizieren** und Vorlage **Haus**.
- Posten: **„Ohne Budgets“** zeigt die festen Kosten; Monatsübersicht: Budgets als „ausgegeben von Budget“.

### Geändert
- Installation ab Home Assistant 2026.11 über **Einstellungen → Marketplace**.
- Unter jeder Zahl steht, woher sie kommt: echte Umsätze, Plan oder erwarteter Kontostand.

## 0.10.0rc11 – 2026-11-07

### Geändert
- Statistik: Ist ein Gehaltsmonat eingestellt, laufen auch die Monate der Statistik von Gehalt zu Gehalt, wie in Monate und Übersicht. Die Gehaltstage werden aus den importierten Umsätzen erkannt. Das Jahr bleibt ein Kalenderjahr.
- Unter jeder Zahl steht, woher sie kommt: Statistik = echte Umsätze aus dem Import, Monate = Plan mit allen Posten und Budgets, Übersicht = erwarteter Kontostand.

### Behoben
- Posten: Die vier Zahlen oben stehen auf dem iPhone sauber in zwei Spalten untereinander.
- Statistik: keine Sparquote mehr, wenn mehr ausgegeben als eingenommen wurde (vorher z.B. „-7352 %“).

## 0.10.0rc10 – 2026-11-07

### Neu
- Monatsübersicht: Budgets zeigen im laufenden und in vergangenen Monaten „ausgegeben von Budget“ (z.B. „273,04 € von 428,57 €“), wie die Budget-Karte. Sammeltöpfe zeigen „X € ausgegeben“.

### Geändert
- Installation: Ab Home Assistant 2026.11 über Einstellungen → Marketplace.
- Anleitung mit Bildern zu CSV-Import und Statistik.

## 0.10.0rc9 – 2026-11-07

### Neu
- Posten: Neben „Ausgaben pro Monat“ steht jetzt „Ohne Budgets“. Das sind die festen Kosten. Unter „Ausgaben pro Monat“ steht, wie viel davon auf Budgets entfällt, also auf das, wo man sparen kann.

## 0.10.0rc8 – 2026-11-07

### Neu
- Posten duplizieren: Im geöffneten Posten gibt es unten den Button „Duplizieren“. Er übernimmt alle Einstellungen, Buchungen werden nicht mitkopiert.
- Vorlage „Haus“ (einmalig, Kategorie Haus) für Anschaffungen und Arbeiten am Haus.

### Geändert
- Die gespeicherten Daten tragen jetzt eine Versionsnummer. Bei einer Formatänderung wird vorher automatisch gesichert. Daten einer neueren Version werden nicht überschrieben.
- Das Panel ist in mehrere Dateien aufgeteilt und wird ohne Browser-Cache ausgeliefert, damit nach einem Update nie alte und neue Teile gemischt werden.
- Automatische Tests für den Outbank-Import und ein Browser-Test mit echtem Home Assistant.

## 0.10.0rc1 – rc7 – 2026-11-06 bis 2026-11-07

### Neu
- CSV-Import der Kontoumsätze: Outbank-Export, andere Banken mit Dialog „Welche Spalte ist was?“ und CAMT.053 (auch als ZIP).
- Abgleich der Umsätze mit den Posten, Preisänderungen, seltene und gleitende Posten, Jahresabrechnungen, Vorschläge für neue Posten.
- Alte Anbieter und Verträge laufen unter dem heutigen Posten zusammen.
- Tab „Statistik“ mit Monat, Jahr und Kategorien, dazu Auswertungen wie vergessene Abos, Budgets aus echten Zahlen und Preisentwicklung.
- Sicherungen im Haushalt-Tab (nur für Admins), automatisch vor jedem CSV-Import.

### Behoben
- Absicherung gegen fehlerhafte oder bösartige Dateien: Größenlimit, ZIP-Bomben, Binärdateien.

## Ältere Versionen

Bis 0.9.2 stehen die Änderungen in den [GitHub-Releases](https://github.com/FabianWeyerstall/ha-haushaltsbuch/releases).
