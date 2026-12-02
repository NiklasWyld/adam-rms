# Live-Betrieb Implementation Plan

Goal: Mobile operative Projektansicht innerhalb der bestehenden Projektübersicht.
Architecture: Bestehende Aufgaben-API, Schichten, Materialzuordnungen und Projektkommentare bleiben maßgeblich. Gemeinsame Anwesenheitsdetails und Materialkomponente in Planung und Live-Betrieb; zusätzliche Tabellen nur für tatsächliche Anwesenheit und idempotente Operationsbelege. PHP 8.3, MySQL 8, Twig, Bootstrap 4; keine neuen Laufzeitabhängigkeiten.
Spec: Nutzerauftrag im zugehörigen Codex-Chat vom 02.12.2026.

## Entscheidungen
- Eigenständige Umsetzung wie beauftragt; Wartungsmodus in AGENTS.md wird für dieses ausdrücklich verlangte größere Update übersteuert.
- Keine vorhandene Ablaufplanung: keine neue Ablaufplanung; die Ansicht erklärt dies und verweist auf Schichten/Aufgaben.
- Vorhandene Materialstatus sind die operativen Stationen. Eine Teilmenge besteht aus ausgewählten, einzeln gebuchten Geräten desselben Typs. Keine fiktiven Mengengeräte oder neue Lagerbestände.
- Offline-Warteschlange pro Konto, Unternehmen, Projekt; versionierte Änderungen stoppen bei Konflikten, statt fremde Änderungen zu überschreiben.

## Aufgaben
- [x] E2E-Abdeckung: Anwesenheit getrennt von Planung, Batch atomar, Wiederholungen, Konflikte, Berechtigungen, Mandanten, Material bewegen/rückgängig, mobile Bedienung, Wiederöffnung und Offline.
- [x] Additive Phinx-Migration für Anwesenheit, Operationsbelege und Materialrevision; alte Leser/Schreiber erhalten.
- [x] Gemeinsame serverseitige Operationsbelege; Anwesenheits- und Materialservice mit Validierung, Revisionskontrolle und Audit.
- [x] Gemeinsame persistente Browser-Warteschlange mit Optimistic UI, Wiederholungen und Konfliktanzeige; vorhandene Session-Wiederherstellung nutzen.
- [x] Live-Projektreiter mit Übersicht, Aufgaben, Personal, Material, Ablauf, Quick-Add und Veranstaltungsnotizen; gemeinsame Detailansicht und Materialkomponente in regulären Ansichten.
- [x] PHP/Twig/JS prüfen, isolierte MySQL-8-/PHP-8.3-Tests und mobile/Desktop-Browserprüfung ausführen, Migration vorwärts/rückwärts prüfen; Dokumentation und abschließende Diffprüfung.

## Review Focus
- Antwortverlust nach Commit darf keine Doppelbuchung erzeugen.
- Wiederanmeldung oder Instanzwechsel darf keine fremde Warteschlange senden.
- Batch-Konflikt rollt alle Änderungen zurück; Rückgängig überschreibt keine neuere Bewegung.
- Geänderte oder entfernte geplante Besetzung löscht keine tatsächliche Anwesenheit.
- Hintergrundabgleich bewahrt offene Formulare, Fokus, Filter und Scrollposition.

## Ergebnis am 02.12.2026

- 49 betroffene Regressionstests bestanden (Live-Betrieb, Aufgaben, Schichten/PDF, Material, Sitzungen, PHP/Twig).
- 5 zusätzliche Prüfungen bestanden (Live-Seite, XSS, beide neuen Mandantenfälle und erneuerter Sitzungsschlüssel).
- Der bisherige Materialausgabe-Workflow wurde zusätzlich erfolgreich im Browser geprüft.
- Migration zurückgerollt und erneut angewendet; bestehende Daten in sieben Tabellen per SHA-256 unverändert.
- Unabhängige Codeprüfung: Anwesenheitsdaten im allgemeinen Verlauf, unveränderte Materialziele und separat abzurufende Notizen korrigiert und getestet.
- Zusätzliche Regressionen sichern bewusste Konfliktauflösung, Rechteentzug trotz Browsercache und stille Wiederherstellung gültiger Sitzungen.
- Keine Produktion aktualisiert, keine produktiven Migrationen ausgeführt, keine neuen Laufzeitabhängigkeiten.
