# Live-Betrieb und Regieplan – Bedienung ab 03.12.2026

Die Überarbeitung verwendet die vorhandenen Projektansichten und APIs. Es gibt keine neue Datenbankmigration, keine zusätzliche Anwendung und keine neue Laufzeitabhängigkeit. Bestehende Gerätezuordnungen, Anwesenheitsversionen, Operationsbelege, Cue-Snapshots, Rechte und Integrationen bleiben erhalten.

## Material transportieren

1. Im Live-Betrieb „Material“ öffnen und Ausgangsort sowie Ziel wählen. „Transportweg verwenden“ klappt die Einrichtung zu. Der Weg bleibt beim Wechsel der Bereiche und nach erneutem Öffnen gespeichert.
2. Die offene Liste zeigt Materialtyp, Stückzahl und bestätigten Standort. „Alle N verschieben“ transportiert die gesamte Gruppe unmittelbar. Inventarnummern erscheinen erst beim Öffnen der Gruppe; deren Gruppenaktion wird dabei ausgeblendet.
3. Unter „Teilmenge“ stehen große Plus-/Minus-Tasten und direkte Mengeneingabe bereit. Bei austauschbaren Geräten muss ausdrücklich bestätigt werden, dass nur die Menge zählt. Andernfalls werden die konkreten Geräte ausgewählt. Erkannte Seriennummern verhindern eine automatische Mengenzuordnung. AdamRMS besitzt kein allgemeines Serialisierungsmerkmal; Seriennummern werden aus entsprechend benannten vorhandenen Gerätefeldern erkannt. Die ausdrückliche Auswahl steht unabhängig davon immer bereit.
4. Einzelgeräte lassen sich direkt bewegen. Barcode-Erfassung verwendet den bestehenden AdamRMS-Scanner mit Kamera, USB/Bluetooth und Texteingabe. Ein Scan wählt das tatsächlich zugeordnete Gerät; er bucht keine beliebigen Geräte gleichen Typs.
5. „Mehrere auswählen“ erlaubt Gruppen- und geräteübergreifende Auswahl; Sammelaktionen erscheinen erst bei vorhandener Auswahl. Suche sowie Filter nach Kategorie, Materialtyp, Materialgruppe und Status/Station bleiben erreichbar.
6. „Am Ziel“ zeigt angekommenes Material. Der Fortschritt nennt bestätigte Geräte am Ziel und am Ausgangsort. Die Anzeige zählt den aktuellen Bestand; sie behauptet keine historische Transportleistung des gerade angemeldeten Benutzers.

Bis zur Serverbestätigung bleibt Material an seinem bestätigten Ort. Ausstehende und fehlgeschlagene Bewegungen werden kenntlich gemacht; betroffene Geräte sind gegen erneute Bewegungen gesperrt. Die Übersicht verwendet ebenfalls ausschließlich bestätigte Materialstände. Erst der Serverbeleg erzeugt die kurze Erfolgsmeldung. Rückgängig verwendet die vorhandene atomare Versionsprüfung und überschreibt keine zwischenzeitlichen fremden Änderungen. Gewöhnliche Bewegungen benötigen keinen Bestätigungsdialog.

Die Stationen bleiben die bestehenden Materialstatus des Projekts. Es wird keine zweite Standortverwaltung eingeführt. Kleine vorhandene Typbilder werden bei verfügbarer Dateiablage verzögert geladen; fehlende Bilder blockieren die Liste nicht.

## Personal, Aufgaben und Ablauf

Schichtdetails zeigen deutsche Datums-/Zeitformate sowie Summen für anwesend, abwesend und noch offen. „Da“ und „Fehlt“ erfassen den Status jeweils direkt. Das Menü „•••“ öffnet die bestehenden Korrekturen, tatsächlichen Zeiten und Bemerkungen. Spontane Hilfe sowie Mehrfachaktionen bleiben verfügbar.

„Alle Geplanten anwesend“ ergänzt nur noch offene Einträge. Bereits erfasste Abwesenheiten, Zeiten und Bemerkungen werden dabei nicht verändert. Offene Detailkorrekturen werden nicht von Sammelerfassung oder direkten Statustasten überholt. Bewusste Mehrfachkorrekturen bleiben über die Auswahl möglich.

Schnellaktionen sind innerhalb des Live-Betriebs ohne Wechsel in die Projektplanung erreichbar. „Ablauf“ zeigt zeitlich geplante Aufgaben und Schichten direkt und führt zur Cue-Durchführung. Mobile Aufgaben verwenden kompakte Aktionsflächen; Navigation und Sammelleisten berücksichtigen die untere Live-Navigation.

## Regieplan und Durchführung

Der Regieplan steht vor der Verwaltung. Auswahlaktionen werden nur bei ausgewählten Cues sichtbar. Einfügen bleibt direkt am Cue möglich; Duplizieren, Löschen und Sortierpfeile liegen im jeweiligen Menü. Drag-and-drop und Tastaturbefehle bleiben erhalten. Auf kleinen Bildschirmen zeigt eine kompakte Liste Auslöser und nach Gewerk beschriftete Anweisungen. „Bearbeiten“ öffnet die Felder des jeweiligen Cues.

Vollständige Entwürfe werden nach kurzer Eingabepause automatisch mit der vorhandenen Planrevision gespeichert. Unvollständige Pflichtfelder bleiben lokal als Entwurf erhalten, statt eine fehlgeschlagene Speicherung in die Warteschlange zu stellen. Der Tastaturfokus bleibt beim Speichern erhalten. Manuelles Speichern und das Abschalten der automatischen Speicherung sind weiterhin möglich. Konflikte werden ausdrücklich gemeldet; laufende Durchführungen behalten ihren unveränderlichen Planstand.

Bei einer Durchführung werden Einrichtung und seltene Aktionen eingeklappt. Sichtbar bleiben Veranstaltung/Durchführung, bestätigter beziehungsweise ausstehender Synchronisationsstatus, zuletzt ausgeführter Cue, der nächste GO-Cue mit Auslöser und Gewerkeanweisungen sowie eine kompakte Vorschau. Die Gesamtübersicht enthält weiterhin sämtliche Anweisungsdetails und deren Bestätigungen. GO bleibt eine manuelle Bestätigung ohne externe Gerätesteuerung. Der Vollbildmodus verwendet einen dunklen Hintergrund. Zurück, Überspringen, Wiederaufnahme, Verlauf, geschütztes Abschließen, PDF und Display-Wachhalten bleiben vorhanden.

## Prüfung und Grenzen

Die Browserprüfungen verwenden PHP 8.3, MySQL 8 und Chrome mit ausschließlich temporären Testdatenbanken. Getestete Breiten: 320, 375, 390, 430, 768 und 1440 Pixel. Screenshots werden in den Playwright-Ergebnissen erzeugt und visuell geprüft.

Geprüfte Abläufe: vollständige und teilweise Gruppenbewegung, Inventargerät/Barcode, Undo, ausstehende Materialbewegungen, Doppelbedienung, wiederholte Transporte, Anwesenheitskorrekturen, große Regiepläne, automatische Speicherung, Tastaturfokus, Probe/GO, Offlinebetrieb, Antwortverlust, Wiederaufnahme, Parallelität, Rechte und Mandantengrenzen. Die bestehenden Material-, Schicht-, Aufgaben- und Cue-Regressionen einschließlich PDF werden ebenfalls ausgeführt.

Kamera, echter Hardware-Barcodescanner, Display-Wachhalten auf einem physischen Mobilgerät und ein realer Veranstaltungseinsatz bleiben Geräte-/Praxistests. Browser-Offlineunterstützung betrifft wie bisher bereits geladene Ansichten. Eine Produktivbereitstellung oder Migration auf dem Raspberry Pi ist nicht Teil dieses lokalen Updates.

Abschließender Lauf am 03.12.2026: **60/60 betroffene Regressionstests bestanden**, einschließlich PHP-/Twig-Prüfung, Material-, Schicht-, Aufgaben-, Cue-, PDF- und TickTick-Vertragstests. JavaScript-Syntax und `git diff --check` sind fehlerfrei. Lokale Screenshots und Protokolle liegen unter `output/live-ux-qa/`. Der gesamte Repository-Testbestand wurde nicht ausgeführt.

## Korrektur der Dateiauslieferung am 03.12.2026

Die erste Bereitstellung konnte neue HTML-Ansichten mit alten CSS-/JavaScript-Dateien aus Browser- oder CDN-Caches kombinieren. Im produktiven Browser wurde der konkrete Fehler im alten Material-Skript nachgewiesen: Es griff auf den inzwischen entfernten Schnellmodus zu und brach vor dem Einhängen der Materialansicht ab. Die bisherige Prüfung mit frischen Browserkontexten deckte diesen Updatefall nicht ab.

Die acht betroffenen CSS-/JavaScript-Dateien verwenden jetzt eine gemeinsame Inhaltsversion aus den Dateien und zugehörigen Templates. Geänderte Komponenten bekommen automatisch neue URLs; unveränderte Stände bleiben zwischenspeicherbar. Die Materialkomponente bleibt bis zum Einhängen verborgen und erscheint bei Skriptfehlern nicht unter anderen Projektansichten. Im Live-Bereich wird ein Ladefehler verständlich angezeigt.

Zwei zusätzliche Browser-Regressionstests in `e2e/authenticated/live-assets.spec.ts` reproduzieren den veralteten Cache sowie einen ausgefallenen Material-Skriptaufruf. Beide schlugen vor der Korrektur fehl und bestehen danach. Für die Bereitstellung reichen wie bisher Git-Pull, Image-Neubau und Ersetzen des Compose-Dienstes; anschließend die Projektseite neu laden. Browserspeicher mit offenen Eingaben muss nicht gelöscht werden. Es gibt keine zusätzliche Datenbankmigration.

Abschließende Prüfung dieser Korrektur: **62/62 bestanden** (bisherige 60 Prüfungen und zwei Cache-/Ladefehler-Regressionen). PHP-/Twig- und JavaScript-Prüfung sowie `git diff --check` sind fehlerfrei. Protokolle und Screenshot liegen lokal unter `output/live-asset-cache-fix/`.
