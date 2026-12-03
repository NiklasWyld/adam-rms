# Cues und technischer Regieplan

Aktuelle mobile Bedienung und automatische Speicherung nach der Überarbeitung vom 03.12.2026: [Live-UX](LIVE-UX.md).

## Einbindung und Bedienung

Im Projekt führt **Cues** zur Planung. Im **Live-Betrieb → Cues** befindet sich die operative Ansicht. Aufgaben, Schichten, Material, Anwesenheit und die übrigen Planungen verwenden weiterhin ihre bisherigen Daten. Im vorhandenen Projektstand gab es keine Programm-/Ablaufplanung mit verknüpfbaren Programmpunkten; die optionalen Programmpunkte gehören deshalb zur Cue-Liste.

Die Planung startet unmittelbar mit Ton, Licht, Video, Bühne, Regie und Sonstiges. Namen und Farben lassen sich unter „Gewerke, Vorlagen und Übernahme“ ändern und ergänzen. Ein Gewerk benötigt nur Name und Farbe. Die technische Anweisung besteht aus Gewerk und Freitext; Verantwortliche und Hinweise bleiben optional. Mehrere Anweisungen desselben Gewerks werden in ihrer Reihenfolge angezeigt.

Tab wechselt zwischen Inline-Feldern. Strg/⌘ + Enter erstellt einen Cue; Strg/⌘ + S speichert. „+ danach“ fügt direkt hinter einem Cue ein. Neue Nummern werden aus der nächsten freien ganzen Nummer erzeugt; vorhandene Nummern einschließlich 12A oder 12.1 werden nicht verändert. „Neu nummerieren“ ersetzt nach bewusster Bestätigung die Nummern ab 01.

Griffe und Pfeile sortieren Cues und komplette Programmpunkte. Bei Cues kann der zugehörige Programmpunkt unmittelbar geändert werden. Checkboxen ermöglichen gemeinsames Duplizieren, Löschen und Verschieben in einen Programmpunkt. Programmpunkt-Kopien enthalten neue Cue- und Anweisungs-IDs. Ungruppierte Cues stehen vor den geordneten Programmpunkten; Planung, PDF und neue Durchführungen verwenden exakt dieselbe Reihenfolge.

Vollständige Entwürfe werden nach kurzer Eingabepause automatisch versioniert gespeichert; **Änderungen speichern** bleibt zusätzlich verfügbar. Die automatische Speicherung lässt sich unter Verwaltung abschalten. Unvollständige Pflichtfelder bleiben lokal, Tastaturfokus und weitergetippte Eingaben bleiben beim Speichern erhalten. Ungespeicherte Eingaben bleiben als lokaler Entwurf auf diesem Gerät erhalten. Gleichzeitige fremde Änderungen werden nicht automatisch überschrieben. Bei Konflikten bleibt der eigene Entwurf sichtbar; „Gespeicherten Plan laden“ verwirft ihn erst nach Bestätigung. Während einer Übernahme ist die Planung gesperrt, damit eintreffende Importdaten keine neuen Eingaben überschreiben. Ein gespeicherter Plan kann als betriebsinterne Vorlage gesichert oder aus einem anderen Projekt desselben Unternehmens angehängt werden. Übernahmen erzeugen neue IDs und erhalten die ursprünglichen Cue-Nummern.

## Durchführung

Eine neue Durchführung bekommt einen Namen, die Art **Probe/Aufführung** und die Arbeitsweise **Eigenständig/Gemeinsam**. Sie übernimmt einen festen Snapshot der gespeicherten Planung. Weitere Bearbeitungen gelten für neue Durchführungen; eine laufende Probe oder Aufführung behält nachvollziehbar ihre ursprüngliche Planrevision. Unterschiedliche Proben und Aufführungen beeinflussen einander nicht.

Die Fokusansicht zeigt den aktuellen Programmpunkt, die Position innerhalb aller Cues, Nummer und Titel, Auslöser, Standby, Anweisungen und Bemerkungen. Daneben beziehungsweise darunter steht der nächste Cue. **GO** bestätigt ausschließlich die manuelle Durchführung und bewegt den Playhead weiter. Die Checkboxen sind optional und schalten den Ablauf niemals weiter. Es werden keine Geräte, Medien oder automatischen Sequenzen gesteuert.

Zurück, Überspringen und der bestätigte Sprung verändern die Position. Der Verlauf bewahrt auch zurückgenommene beziehungsweise wiederholte Schritte. Nach dem letzten Cue bleibt die Durchführung offen, bis sie ausdrücklich abgeschlossen wird. „Fortsetzen / öffnen“ lädt eine gewählte laufende oder abgeschlossene Durchführung. Abgeschlossene Durchführungen bleiben lesbar.

In der Gesamtübersicht sind aktueller, erledigte, übersprungene und noch offene Cues unterscheidbar. Gewerke-Filter, Ansichtsmodus und gewählte Durchführung werden pro Anwendung, Konto, Unternehmen und Projekt auf dem Gerät gespeichert. Filter ändern weder Cue-Reihenfolge noch gemeinsame Position. Auch ein Cue ohne Anweisung für das gewählte Gewerk bleibt an seiner Position sichtbar.

Eigenständige Durchführungen gehören ihrem Ersteller und werden anderen Nutzern nicht angezeigt. Gemeinsame Durchführungen sind für Projektleser sichtbar; nur der berechtigte Ersteller führt GO und die übrigen Ablaufbewegungen aus. Andere Techniker können die Anweisungen abhaken. Wer eine weitere gemeinsame Durchführung startet, wird deren Ablaufleiter; bestehende Durchführungen bleiben unverändert.

Leertaste löst GO ausschließlich im aktiven Cue-Live-Bereich aus. Alt + Pfeil links führt zurück. Eingabefelder, Schaltflächen, Dialoge und wiederholte Keydown-Ereignisse sind ausgenommen. Schnelle Mehrfachbetätigungen werden abgefangen. Vollbild und Display-Wachhalten verwenden die Browserfunktionen; der Status erklärt fehlende Unterstützung. Dark Mode wird übernommen.

## Verbindungsabbrüche und Parallelität

Cue-Aktionen verwenden den bereits vorhandenen AdamOperations-Cache, die lokale Outbox und die bestehenden Session-/Wiederanmeldemechanismen. Eine geladene Durchführung bleibt lesbar und lokal bedienbar, auch wenn die Verbindung unterbrochen wird. Der erste Seitenaufruf und der Start einer neuen Durchführung benötigen eine Verbindung. Es wird keine vollständige Offline-Installation der Anwendung eingeführt.

Jede Aktion wird vor dem Senden dauerhaft lokal gespeichert. Bei fehlendem Browserspeicher wird sie nicht als durchgeführt vorgemerkt. Ausstehende lokale Änderungen sind sichtbar. Das Löschen von Website-Daten entfernt lokale Entwürfe und noch nicht synchronisierte Aktionen.

Gemeinsame Ansichten werden im aktiven Cue-Bereich alle zwei Sekunden abgeglichen. Unveränderte Dokumente werden anhand ihres Tokens bestätigt, ohne den gesamten Plan erneut zu übertragen. Verbindungsfehler, Offlinebetrieb und ein seit mehr als acht Sekunden unbestätigter Stand sind deutlich markiert. **Lokale Bedienung bei unterbrochenem Abgleich bedeutet nicht, dass andere Techniker denselben Stand sehen.** Vor dem Weiterarbeiten des Teams müssen ausstehende Aktionen synchronisiert beziehungsweise Konflikte geprüft werden.

Der Server serialisiert Änderungen über den bestehenden Projektlock. Bewegungen prüfen zusätzlich Durchführungsrevision und erwartete Cue-ID. Stale GO-/Sprung-/Zurück-Aktionen werden nicht auf einen fremden neuen Stand übertragen. Ein stabiler Operationsschlüssel verhindert doppelte Anwendung nach Antwortverlust. Anweisungs-Checks verändern die Playheadrevision nicht und verhindern daher keine GO-Aktion eines anderen Technikers. Ausstehende Planungsfehler und fehlerhafte optionale Checks sperren die Ablaufbewegungen nicht; Konflikte im Playhead bleiben innerhalb der betroffenen Durchführung gesperrt. Die bisherigen übrigen Operationsaktionen behalten ihre gemeinsame Reihenfolge. Ein Konto-/Unternehmenskonflikt hält die gesamte Warteschlange an. Der Serverzeitpunkt jeder bestätigten Aktion, Benutzer, Vorher-/Nachherposition und die zusätzlich übermittelte lokale Bedienzeit werden separat protokolliert. Die lokale Bedienzeit ist eine Geräteangabe, kein autoritativer Serverzeitpunkt.

## PDF

**PDF-Regieplan** öffnet die vorhandene pdfMake-/AdamPdf-Ausgabe mit Unternehmensdesign. Unterstützt werden A4 hoch/quer, kompakte Cue-Liste, separate Gewerkespalten, beliebige Gewerkeauswahl und Papier-Checkboxen. Auch bei gefilterten Gewerken bleiben alle Cue-Positionen, Programmpunkte, Auslöser, Standby und Bemerkungen erhalten. Bei vielen Gewerken werden Spaltengruppen auf mehrere Tabellen verteilt, statt die Schrift unlesbar zu verkleinern. Lange Anweisungen erhalten begrenzte Fortsetzungszeilen mit wiederholter Cue-Nummer; Tabellenköpfe wiederholen sich.

Die Ausgabe enthält Projektname, verfügbares Veranstaltungsdatum, Dokumenttitel, Planrevision, Exportzeit und Seitenzahlen. Eine Durchführung lässt sich mit `project/cueExport.php?id=PROJEKT&run=DURCHFÜHRUNG` als ihr unveränderlicher Planstand exportieren; dabei gelten dieselben Sichtbarkeitsregeln wie in der Live-Ansicht.

## Rechte und Bereitstellung

- Lesen und eigene Solo-Durchführung: vorhandenes `PROJECTS:VIEW`.
- Planung, Gewerke, Import und Vorlagen: `PROJECTS:CUES:EDIT`.
- Gemeinsame Durchführung starten und als Ersteller steuern: `PROJECTS:CUES:CONTROL`.

Die beiden neuen Rechte werden in der vorhandenen Rollenverwaltung vergeben. Bestehende Rollen erhalten keine zusätzlichen Rechte ungefragt; Serveradministratoren mit vollen Instanzrechten verwenden die bestehende Freigabelogik. Archivierte Projekte sind schreibgeschützt. Alle Zugriffe, einschließlich Vorlagen, Importen, Durchführungen, Verlauf und Export, prüfen das aktuelle Unternehmen und das Projekt.

Vor Bereitstellung wie üblich die Datenbank sichern und `php vendor/bin/phinx migrate` mit der vorhandenen Laufzeit ausführen. Die additive, reversible Migration **20261202220000_project_cues.php** legt `projectCuePlans`, `projectCueRuns`, `projectCueEvents` und `projectCueTemplates` an. Bestehende Projekt-/Planungsdaten werden nicht umgeschrieben. Es gibt keine neuen Dienste, Authentifizierungswege oder Laufzeitabhängigkeiten.

Für einen Rückweg zuerst die vorige Anwendungsversion bereitstellen. Das additive Schema darf bestehen bleiben. Ein Phinx-Rollback auf `20261202200000` entfernt sämtliche Cue-Pläne, Durchführungen, Ereignisse und Vorlagen; diese Daten vorher sichern, sobald sie genutzt wurden. Andere Projekt- und Live-Daten bleiben erhalten.

## Prüfnachweis

Die fokussierten Tests befinden sich in `e2e/authenticated/cues.spec.ts`. Sie prüfen Konzertplanung, Einfügen ohne Umnummerierung, komplette Programmpunkt-Kopien, lokale Entwürfe, Vorlagenimport, getrennte Plan-/Durchführungsstände, Probe/Aufführung, optionale Checks, Rechte/Mandanten, konkurrierende Änderungen, GO-Wiederholungen, Antwortverlust, Wiederaufnahme, Offlinefortschritt, zwei Techniker, Smartphone/Dark Mode und einen langen Theater-Regieplan in beiden Papierformaten. Zusätzliche Fälle sichern die unabhängigen Prüffunde für Import, Reihenfolge, weitergetippte Entwürfe und Rechteverlust ab.

Die Tests verwenden ausschließlich temporäre Testdatenbanken. Produktive Datenbanken und eine Veröffentlichung gehören nicht zum durchgeführten lokalen Update.

### Ergebnisse am 02.12.2026

- **Zwölf neue Cue-E2E-Tests bestanden.** Gemeinsam mit allen zehn bisherigen Live-Tests: **22/22 bestanden**.
- Letzter Lauf nach den abschließenden Änderungen: **117/117 bestanden** (Cue, Live, PHP-/Twig-Prüfungen und XSS). Die zuvor zeitweise hängende Kategorienansicht bestand dabei ebenfalls. JavaScript-Syntaxprüfungen und `git diff --check` sind fehlerfrei.
- Umfangreiche Cue-PDFs mit 85 Cues und einer sehr langen Anweisung in A4 hoch/quer erzeugt, Textanfang/-ende und Tabellenköpfe automatisiert geprüft und sämtliche Seiten als Bilder kontrolliert. Der finale Test umfasst auch Gewerkeauswahl und Papier-Checkboxen.
- Migration auf einer weiteren Kopie der temporären Testdatenbank zurück und erneut vorwärts ausgeführt. Die Prüfsummen aller **69 bestehenden Tabellen** blieben identisch.
- Unabhängige Codeprüfung: vier wichtige Findings zu Import, Reihenfolge, Entwurfsbasis und Rechteentzug durch reproduzierende Regressionstests behoben. Zusätzlich wurde die Unabhängigkeit von GO gegenüber Planungs-/Checkbox-Fehlern abgesichert.

Der einmalige Gesamtlauf war ausdrücklich **nicht vollständig grün**: 1004 bestanden, zwölf fehlgeschlagen, vier übersprungen. Die Fehler betrafen bestehende Datei-, Rechnungs-, Schicht-, TickTick- und Kategorienprüfungen. Mit korrekter isolierter Datenbank, Dummy-S3-Signaturkonfiguration und frischen Sitzungen bestanden anschließend die Datei-, Rechnungs-, Schicht- und regulären TickTick-Prüfungen; insgesamt 14 Prüfungen dieses isolierten Wiederholungslaufs waren grün. Zwei TickTick-Testhilfen blieben durch den getrennten Host-/Container-Dateisystemzugriff beziehungsweise ein festes Arbeitsverzeichnis eingeschränkt. Der Vault-Vertragstest wurde zusätzlich direkt mit PHP 8.3 erfolgreich ausgeführt. Es wurden keine unbeteiligten Produktfunktionen dafür verändert.

Lokale Nachweise liegen im ignorierten Verzeichnis `output/cues-qa/`: vollständiger Gesamtlauf, isolierte Wiederholungen, letzter grüner Prüfbericht, Beispiel-PDFs und Smartphone-Screenshot. Die ursprünglichen Fehlschläge bleiben darin nachvollziehbar. Die temporären Testdatenbanken und Container wurden nach Abschluss entfernt. Die Prüfung erfolgte lokal auf `codex/project-cues`; eine produktive Migration oder ein Deployment auf dem Raspberry Pi wurde dabei nicht durchgeführt.

## Raspberry-Pi-Update über GitHub

Wie im bisherigen Deployment: den veröffentlichten `main` im bestehenden Pi-Checkout `/adam-rms` aktualisieren, das lokale Image `niklas/adamrms:latest` bauen und nur den Compose-Dienst `adamrms` ersetzen. Vor der Migration die bestehende Datenbank sichern.

```bash
cd /adam-rms &&
git pull --ff-only &&
docker build -t niklas/adamrms:latest . &&
docker compose run --rm --no-deps --pull never \
  -w /var/www/html --entrypoint php \
  adamrms vendor/bin/phinx migrate -e production &&
docker compose up -d --no-deps --pull never --force-recreate adamrms &&
docker compose exec -T -w /var/www/html \
  adamrms php vendor/bin/phinx status -e production
```

Migration `20261202220000` muss anschließend als `up` erscheinen. Ein Fehler stoppt die Befehlskette vor dem nächsten Schritt. Datenbank- und Dateivolumes bleiben erhalten. Die beiden neuen Cue-Rechte anschließend bei Bedarf in der Rollenverwaltung vergeben. Die Pi-Pfade und Dienstnamen stammen aus dem bestehenden Deployment-Ablauf; in diesem Update wurde keine SSH-Verbindung zum Pi hergestellt.
