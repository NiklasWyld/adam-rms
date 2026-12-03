# Projektbezogene Cues – Umsetzung

Ziel: kompakte Planung und zuverlässige manuelle Durchführung als Teil der bestehenden Projektansicht.
Der Nutzer hat Bedienkonzept und vollständige Umsetzung ausdrücklich zur eigenständigen Ausführung beauftragt. Die Maintenance-Einschränkung in AGENTS.md wird für diese ausdrücklich verlangte Funktion überschrieben. Bestehenden Checkout verwenden, keine fremden Funktionen ändern.

## Konzept und Schnittstellen
- Ein versioniertes Cue-Dokument je Projekt: Gewerke, geordnete Programmpunkte und Cues mit stabilen IDs. Keine geeignete vorhandene Programmplanung; Schichten und Aufgaben bleiben getrennt. IDs, Texte und Größen serverseitig validieren.
- Jede Durchführung hält einen unveränderlichen Snapshot einschließlich Planrevision, eigenen Playhead, Ergebnisse und optionale Checklisten. Änderungen im Plan werden erst für neue Durchführungen wirksam.
- Solo: nur Besitzer bedient; gemeinsam: ein berechtigter Ablaufleiter bedient, andere lesen und haken Anweisungen ab. Keine Geräteansteuerung. Neue Berechtigungen PROJECTS:CUES:EDIT und PROJECTS:CUES:CONTROL im vorhandenen Rollenmodell; Solo für Projektleser.
- ProjectOperations übernimmt Transaktion, Projekt-/Mandantenprüfung und Wiederholbelege. Ablaufbewegungen benötigen erwartete Revision und aktuelle Cue-ID. Checks beeinflussen Playheadrevision nicht. Append-only Ereignisse enthalten Serverzeit, lokale Bedienzeit und Benutzer.
- Vorhandene AdamOperations-Outbox und Cache für Durchführung nutzen; lokale optimistische Fortschritte sichtbar markieren. Konflikte niemals automatisch auf neue Position anwenden. Gemeinsamer Stand nur bei frischem Abgleich zuverlässig; lokale Bedienung bleibt möglich.
- Bestehendes pdfMake/AdamPdf für A4-Regieplan, Gewerkeauswahl, Spalten- und kompakte Listenansicht, Checkboxen; lange Inhalte dürfen Seiten umbrechen.

## Aufgaben
- [x] 1. Tests zuerst: API-Planvalidierung, Mandanten, Rechte, Snapshot, idempotentes GO, veraltete Aktionen, getrennte Proben, Checks und Korrekturen.
- [x] 2. Additive reversible Migration, CuePlanning-Service und API implementieren; isolierte Testdatenbank verwenden.
- [x] 3. Kompakten Planungsreiter mit Inline-Änderung, Sortierung, Duplizieren, Mehrfachaktionen, Import und Vorlagen bauen.
- [x] 4. Live-Integration mit GO, Zurück, Überspringen, Sprung, Verlauf, persönlichem Filter, Cache/Outbox und Verbindungsstatus; mobile und Dark Mode prüfen.
- [x] 5. PDF-Export integrieren und umfangreiche Listen in beiden Formaten auf Inhalt und Layout prüfen.
- [x] 6. Gezielte E2E-, PHP/Twig- und bestehende Live-/PDF-Regressionen ausführen. Abschließende unabhängige Codeprüfung; Findings beheben. Dokumentieren.

## Prüfungen
PHP 8.3 und MySQL 8 ausschließlich in temporären Testcontainern; keine Nutzdaten. API-Zeitstempel in UTC. Browserkontrollen: 390px Smartphone, Desktop, Offline, Antwortverlust, zwei Sitzungen, Tasten nur im aktiven Live-Cue-Bereich. Kein Commit/Push/Deployment ohne Auftrag erforderlich.

## Fortschritt und Prüfbefunde

- Code für Aufgaben 1–5 implementiert; elf fokussierte Cue-Prüfungen mit PHP 8.3 und MySQL 8 bestanden.
- Unabhängige Prüfung meldete Import-Eingaberace, abweichende Importreihenfolge, falsche Entwurfsbasis nach fremder Speicherung und stehenbleibende Live-Ansicht nach Rechteverlust. Alle vier Fälle zunächst reproduziert und anschließend durch Regressionstests behoben (RED→GREEN).
- Migration auf separater Testdatenbankkopie zurück und erneut vorwärts ausgeführt; Prüfsummen von 69 bestehenden Tabellen identisch.
- Vollständige bestehende Suite mit vier PHP-Serverprozessen läuft. Eine vorhandene Datei-Redirect-Prüfung benötigt fehlende S3-Dummy-Signaturkonfiguration in der Testumgebung; diese wurde ergänzt und der Fall wird separat erneut geprüft. Kein Änderungsvorschlag an unbeteiligtem Produktcode.
- Letzte mobile Verdichtung (einklappbare Durchführungsoptionen) und PDF-Fortsetzungszeilen müssen nach dem Gesamtlauf nochmals gezielt geprüft werden.

## Abschluss

Alle sechs Aufgaben umgesetzt. Letzter relevanter Prüflauf: 117/117 grün; zuvor alle zwölf neuen Cue-Tests zusammen mit zehn bestehenden Live-Tests 22/22 grün. Additive Migration inklusive Rückweg mit identischen Prüfsummen von 69 bestehenden Tabellen bestätigt. Unabhängige Prüffunde behoben und jeweils RED→GREEN reproduziert. Ein zusätzlicher Regressionstest beweist, dass Planungs- und Checkbox-Konflikte GO nicht blockieren. Vollständiger ursprünglicher Gesamtlauf und eingeschränkte TickTick-Testhilfen sind in docs/CUES.md transparent dokumentiert. Keine unbeteiligten Produktfunktionen geändert. Kein Deployment, keine Produktionsmigration, kein Commit oder Push. Temporäre Container und Datenbanken nach den Prüfungen entfernt.

## Veröffentlichung am 03.12.2026

Der Nutzer hat anschließend den direkten Push nach GitHub `main` wie bei den bisherigen AdamRMS-Updates beauftragt. Der Raspi wird vom Nutzer mit dem in docs/CUES.md dokumentierten bestehenden Docker-/Compose-Ablauf aktualisiert. Keine produktive Migration oder Pi-Änderung durch den Agenten.
