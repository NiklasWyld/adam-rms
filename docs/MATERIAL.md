# Projektmaterial

Die Materialauswahl verwendet für alle berechtigten Unternehmen dieselbe vorhandene Inventarseite. Das Projektunternehmen bleibt der Berechtigungskontext; das gewählte Inventarunternehmen bestimmt Kategorien, Hersteller, Gruppen, Materialdetails und hinzufügbare Geräte. Ein Wechsel setzt unternehmensbezogene Filter zurück. Verfügbarkeiten berücksichtigen weiterhin alle Buchungen des physischen Geräts. Unzugängliche fremde Buchungen werden nur als belegt angezeigt.

## Individuelle Positionen

`projectMaterials` speichert ausschließlich projektbezogene Positionen; es entstehen weder Inventarartikel noch `assetsAssignments`, Reservierungen oder Bestandsänderungen. Die Projektmaterialliste bietet Hinzufügen/Bearbeiten, Menge/Einheit, Beschreibung, Kategorie, Materialgruppe, interne Notiz, Entfernen, Reihenfolge und eine mengenbezogene Packkontrolle. Diese Packkontrolle erzeugt keine Lagerbewegung und benötigt keinen Barcode.

Der Einzelpreis ist ein Nettopreis je Einheit für das gesamte Projekt, entsprechend dem vorhandenen individuellen Zuordnungspreis. Er wird beim Ändern der Projektdauer nicht erneut multipliziert. Der Projektrabatt wird beim Anlegen übernommen; Änderungen an Preisen und Rabatten erfordern die jeweiligen vorhandenen Berechtigungen. Money berechnet zuerst den rabattierten Einzelpreis und anschließend die Positionssumme mit der Menge. Finanzdaten und deren Cache werden innerhalb derselben Transaktion geändert.

Kategorie und Gruppe müssen zum Projektunternehmen gehören oder freigegebene globale Kategorien sein. Private Gruppen sind auf ihren Benutzer beschränkt. Mutationen verwenden bestehende Projektberechtigungen, CSRF, Revisionen und transaktionale Wiederholungsschlüssel. Archivierte Projekte bleiben schreibgeschützt.

Rechnungen, Angebote, Liefer-/Rücklieferscheine und Materiallisten/Packlisten übernehmen Menge, Einheit, Beschreibung und gegebenenfalls Preise. Interne Notizen und das interne Label „Individuelles Material“ werden nicht exportiert. Kostenlose Positionen bleiben enthalten. Der Rücklieferschein verwendet die bestehende Lieferscheinablage. Gespeicherte PDFs sind eigenständige Dateien und werden durch spätere Materialänderungen nicht überschrieben.

Diese Version enthält keine Funktion zum Duplizieren ganzer Projekte und keine Material-Projektvorlagen. Es wurde dafür keine neue Funktion hinzugefügt.

## Migration und Betrieb

Vor dem Ausrollen des Codes nach einer Datenbanksicherung ausführen:

```sh
php vendor/bin/phinx migrate
```

Beim Docker-Image führt `migrate.sh` die Migration automatisch vor dem Start von Apache aus; ein zusätzlicher manueller Migrationsaufruf ist dort nicht erforderlich.

Migration `20261213120000_project_custom_material.php` legt ausschließlich die neue Tabelle an und verändert keine vorhandenen Projekte, Geräte oder Zuordnungen. Anwendung und Migration gehören zusammen. Die Migration wurde auf einer getrennten MySQL-Testdatenbank mit PHP 8.3 ausgeführt; die Produktivdatenbank wurde nicht verändert.

Ein Phinx-Rollback entfernt die neue Tabelle und damit individuelle Positionen. Deshalb bei einem Rückbau zuerst deren Daten sichern; keine automatische Rückmigration auf einer befüllten Produktivdatenbank ausführen.

## Tests

Neue Prüfungen: `authenticated/cross-company-material.spec.ts`, `authenticated/custom-project-material.spec.ts`, `static/custom-material-pdf.spec.ts`. Sie decken Unternehmen/Filter/Mengen/Berechtigungen, Persistenz/Preis/Rabatt/Cache, unverändertes Inventar, globale und fremde Kategorien, Revisionen/Wiederholungen/Sortierung/Archivierung, Sitzungswiederherstellung sowie echte PDF-Downloads ab.

Bestehende relevante Prüfungen: `asset-availability`, `project-assets`, `project-finance`, `journeys`, `pdf-exports`, `permissions`, `tenant-isolation`, `auth-recovery` und statische PHP-/Twig-Prüfungen. Die Speicherung endgültiger PDFs benötigt wie bisher eine konfigurierte Dateiablage.

### Ergebnis vom 13.12.2026

Verifiziert mit PHP 8.3.37, MySQL 8 und Chrome. Insgesamt wurden 414 verschiedene Fälle aus den aufgeführten Testgruppen geprüft. Die 385 übrigen Regressionen bestanden im breiten Lauf; der abschließende Lauf der neuen Funktionen, Browserabläufe, statischen Prüfungen und PDF-Exporte bestand nach Bereinigung der Testfixtures mit **29/29** Fällen. Keine offenen Testfehler.

Die Prüfung schloss den lokalen S3-Emulator ein: endgültige Rechnung mit bepreisten individuellen Positionen, Rabatten und Umsatzsteuer gespeichert; nach späterer Bearbeitung der Position blieb der SHA-256-Hash der gespeicherten PDF-Datei identisch. Liefer- und Rechnungs-PDFs wurden zusätzlich mit Poppler gerendert und visuell kontrolliert. PHP-/Twig-Prüfungen, JavaScript-Syntax und `git diff --check` bestanden.

Keine Bereitstellung auf dem Raspberry Pi oder einer anderen Produktivinstallation; keine produktive Migration durchgeführt.
