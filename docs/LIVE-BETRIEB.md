# Live-Betrieb

Aktuelle Bedienabläufe nach der Überarbeitung vom 03.12.2026: [Live-UX](LIVE-UX.md).

Der zusätzliche Reiter **Live-Betrieb** liegt direkt im Projekt. Er ist jederzeit verfügbar und muss nicht aktiviert werden. Auf Smartphones stehen Übersicht, Aufgaben, Personal, Material und Ablauf unten; die übrigen Projektreiter bleiben unter „Planung öffnen“ erreichbar. Die Ansicht verwendet das vorhandene AdamRMS-Design einschließlich Dark Mode.

## Vorhandene Module und Einbindung

- Die PHP-/Twig-Projektübersicht und die bestehende Authentifizierung bleiben erhalten.
- Schichten stammen aus `ShiftPlanning`. Antippen öffnet jetzt Schichtdetails mit Anwesenheit; „Planung bearbeiten“ öffnet den bisherigen Planungseditor. Dessen Besetzung bleibt unabhängig von der tatsächlich erfassten Anwesenheit.
- Aufgaben verwenden unverändert `TaskPlanning` und dessen API, Kategorien, Vorlagen, Filter, Berechtigungen und TickTick-Anbindung. Der operative Editor erlaubt Titel, Zuständigkeit und Dringlichkeit direkt; Beschreibung, Kategorie und Termine sind optional. Die reguläre Aufgabenansicht übernimmt bestätigte Änderungen, sofern dort keine Eingaben offen sind.
- Material verwendet die vorhandenen `assetsAssignments`, Materialstatus und benannten Materialgruppen. Im untersuchten Projektstand existierte keine zusätzliche Stationslogistik. Die vorhandenen Materialstatus dienen deshalb als Zielstationen; ihre Bezeichnungen lassen sich in der vorhandenen Materialstatus-Konfiguration anpassen. Es werden keine zweiten Gerätebestände angelegt.
- Veranstaltungsnotizen sind bestehende Projektkommentare (`QUICKCOMMENT`). Auch bei vielen operativen Änderungen bleiben die letzten Notizen unabhängig vom Änderungsverlauf abrufbar. „Als Aufgabe“ übernimmt den Text in die Schnellerfassung.
- Eine Programm-/Ablaufplanung war ursprünglich nicht vorhanden. Die Erweiterung [Cues](CUES.md) ergänzt inzwischen optionale Programmpunkte und technische Cues mit einer eigenen operativen Ansicht im Live-Betrieb. Die bisherige Ablaufansicht führt weiterhin zur Schichtplanung. Kanal-, Bühnen-, Raumplanung und Dateiablage bleiben bestehen.

## Anwesenheit

„Da“ und „Fehlt“ erfassen Anwesenheit beziehungsweise Abwesenheit direkt. Das Menü „•••“ öffnet Korrekturen, Zeiten und Bemerkungen. Dort stehen alle drei Zustände, tatsächliche Ankunft/Abgang und eine Bemerkung bereit. Die Zeiten werden nur erfasst, wenn sie benötigt werden; ein Statuswechsel erfindet keine Ankunftszeit.

„Alle Geplanten anwesend“ ergänzt unerfasste geplante Personen gemeinsam und bewahrt vorhandene Korrekturen sowie offene Detailentwürfe. Checkboxen und „Auswahl übernehmen“ bearbeiten mehrere Personen atomar. Spontane Hilfe nutzt dieselbe Benutzerauswahl wie die Schichtplanung; alternativ reicht ein externer Name. Spontane Personen werden nicht in die geplanten Zuordnungen geschrieben.

`projectAttendance` speichert Status, Namens-/Rollensnapshot, Herkunft aus der Planung, Zeiten, Bemerkung, Version, letzten Bearbeiter und Änderungszeit. Änderungen werden zusätzlich mit Vorher-/Nachherwerten im Auditprotokoll gespeichert. Personen bleiben nach Änderungen der Planung sichtbar. Auch aus der Planung entfernte Schichten mit tatsächlichen Einträgen bleiben als schreibgeschützter Anwesenheitsnachweis erreichbar. Archivierte Projekte sind lesbar.

Lesen benötigt `PROJECTS:VIEW` und `PROJECTS:PROJECT_CREW:VIEW`; Erfassen zusätzlich `PROJECTS:PROJECT_CREW:EDIT`. Die geplante Besetzung benutzt weiterhin ihre bisherigen Berechtigungen. Der allgemeine Projektverlauf gibt keine Anwesenheitsdetails an Nutzer ohne Personalberechtigung weiter.

## Material

Die gemeinsame Materialkomponente wird zwischen der regulären Materialausgabe und dem Live-Betrieb verschoben, nicht doppelt erzeugt. Suche, benannte Materialgruppe und aktuelle Station filtern die Liste. Material gleichen Typs und Status wird kompakt gruppiert. Gruppen sind zunächst geschlossen. Teilmengen verwenden eine Mengensteuerung für ausdrücklich als austauschbar bestätigte Geräte oder die konkrete Inventarauswahl; es gibt keine fiktiven Mengengeräte.

Einzelne Geräte, typgleiche Gruppen und beliebige Mehrfachauswahlen lassen sich verschieben. Ausgangs- und Zielstation bleiben als Transportweg gespeichert. Die vollständige Gruppe lässt sich direkt mit einer Aktion verschieben. Die letzten eigenen Materialbewegungen besitzen serverseitige Belege; „Letzte Bewegung rückgängig“ stellt die vorherigen Stationen atomar wieder her. Sobald eines der Geräte erneut bewegt oder ausgetauscht wurde, verhindert die Versionsprüfung das Überschreiben der neueren Bewegung. Auch die bisherigen Status-/Barcode-/Tag- und Gerätetausch-Endpunkte erhöhen dafür die Materialversion.

Materialänderungen benötigen die vorhandene Berechtigung `PROJECTS:PROJECT_ASSETS:EDIT:ASSIGNMENT_STATUS`. Die Zielstation muss zum Unternehmen des jeweiligen Geräts gehören. Private Materialgruppen bleiben auf ihren Besitzer beschränkt.

## Abgleich und Verbindungsabbrüche

Operative Änderungen werden zuerst dauerhaft im Browserspeicher abgelegt. Aufgaben und Anwesenheit können als ausstehend vorgemerkt erscheinen; Material bleibt bis zur Serverbestätigung am bestätigten Ort. Die Materialübersicht zählt ebenfalls nur bestätigte Bewegungen. Die Warteschlange ist nach Anwendung, Konto, Unternehmen und Projekt getrennt. Der sichtbare Status unterscheidet aktuellen Stand, Offlinebetrieb, ausstehende Änderungen und Konflikte. Nach Wiederverbindung oder erneutem Öffnen werden noch offene Anfragen mit demselben Speicherschlüssel gesendet. Ein verlorener Erfolgsantworttext erzeugt damit keine zweite Aufgabe, Notiz oder Materialbuchung.

Mehrfachaktionen werden vollständig zurückgerollt, wenn ein Datensatz veraltet oder ungültig ist. Bei Konflikten bleibt die Eingabe in der Warteschlange erhalten. Im Live-Betrieb können die ausstehende Eingabe und der aktuelle Stand geprüft werden. „Auf aktuellen Stand anwenden“ speichert nach bewusster Auswahl nur die ursprünglich bearbeiteten Felder mit den neuesten Versionen. Andere fremde Änderungen bleiben erhalten. Ein fehlgeschlagenes Rückgängig überschreibt niemals spätere Bewegungen.

Aktive operative Ansichten gleichen sich alle zehn Sekunden ab. Offene Eingaben, Filter und Ansicht bleiben erhalten. Hintergrundabfragen öffnen keine Anmeldedialoge. Bewusste Schreibaktionen verwenden die bestehende Wiederanmeldung und prüfen vor einer Wiederholung das ursprüngliche Konto und Unternehmen.

Offlineunterstützung betrifft die bereits geladene Projektansicht und ihre gespeicherten Änderungen. Der erstmalige Seitenaufruf benötigt eine Verbindung. Noch nicht synchronisierte Eingaben befinden sich auf dem jeweiligen Gerät; das Löschen des Browserspeichers entfernt sie.

## Ausrollen und Rückweg

1. Vor dem Ausrollen die Datenbank wie üblich sichern.
2. Mit der bestehenden Umgebung `php vendor/bin/phinx migrate` ausführen.
3. Den zugehörigen Anwendungscode bereitstellen. Es gibt keine neuen Dienste, Frameworks oder Laufzeitpakete.

Migration: `20261202200000_project_live_operations.php`. Sie ergänzt nur `projectAttendance`, `projectOperations` sowie `assetsAssignments_revision`. Bestehende Planungs- und Bestandsdaten werden nicht umgeschrieben. Alte Leser können mit dem erweiterten Schema weiterarbeiten.

Zum Rückrollen zuerst die vorherige Anwendungsversion wiederherstellen. Das additive Schema kann zunächst bestehen bleiben. Ein anschließendes Phinx-Rollback auf `20261202180000` entfernt die neuen Anwesenheits-/Operationsdaten; deshalb diese Daten vorher sichern, falls sie bereits produktiv genutzt wurden. Bestehende Materialzuordnungen und ihre aktuellen Status bleiben erhalten.

## Prüfung

Die Tests in `e2e/authenticated/live-operations.spec.ts` decken zehn geplante Personen, spontane/externe Hilfe, Korrekturen und Zeiten, Trennung von Planung und Durchführung, atomare Mehrfachaktionen, Mandanten-/Berechtigungsgrenzen, gleichzeitige Bearbeitung, Offline-Warteschlange, Antwortverlust nach Commit, Wiederöffnung, Materialrückgängig sowie Mobil-/Desktop- und Dark-Mode-Ansichten ab. Die bisherigen Schichtplanungstests prüfen jetzt ausdrücklich die separate Bearbeitungsaktion.

Zusätzlich wurden die bestehenden Aufgaben-, Material-, Sitzungs-, PHP-/Twig- und PDF-Prüfungen mit PHP 8.3 und MySQL 8 ausgeführt. Die Migration wurde auf einer separaten Testdatenbankkopie vorwärts, rückwärts und erneut vorwärts geprüft; die bestehenden Daten in Projekten, Schichten, Besetzung, Aufgaben, Notizen, Materialzuordnungen und Auditprotokoll wurden per SHA-256 verglichen.


Abschließende Läufe am 02.12.2026: **49 Regressionstests bestanden**, anschließend **5 gezielte Seiten-, Mandanten-, XSS- und Sitzungsprüfungen bestanden**. Der bestehende Materialausgabe-Workflow mit Pfeilen und Gerätekennung wurde ebenfalls erfolgreich geprüft. JavaScript-Syntaxprüfungen und `git diff --check` sind fehlerfrei. Die Tests liefen ausschließlich in neu angelegten Testdatenbanken, nicht auf produktiven Daten.
