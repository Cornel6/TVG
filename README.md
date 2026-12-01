# TV Güttingen

Die responsive Web-App/PWA für Android-Handys und Desktop-Browser wird über HTTPS geöffnet und benötigt keinen APK-Download. Die Vereinsdaten werden gemeinsam in Supabase gespeichert.

## Web-App einrichten und veröffentlichen

1. Ein Supabase-Projekt erstellen und `supabase/schema.sql` vollständig im Supabase SQL Editor ausführen. Bei einer bestehenden Installation das aktualisierte Schema erneut ausführen, damit Tabellen, RLS-Regeln und Funktionsrechte aktualisiert werden. Dabei werden 26 Aktivmitglieder, drei Profile „Mitturner 1–3“ und 26 Mittwoch-/Freitagstrainings vom 4. November 2026 bis 29. Januar 2027 angelegt. Neue Profile starten mit neutralen Fähigkeitswerten von 50; ein Admin kann diese ändern.
2. In `web/config.js` die Projektwerte eintragen:

   ```js
   window.TEAMWAHL_CONFIG = {
     supabaseUrl: "https://<projekt-id>.supabase.co",
     supabaseAnonKey: "<öffentlicher-anon-oder-publishable-key>"
   };
   ```

   Nur den öffentlichen `anon`/`publishable` Key verwenden. Den `service_role` Key niemals in den Web-Client oder in GitHub eintragen.
3. In Supabase unter **Authentication → Users** ein Admin-Konto anlegen. Danach im SQL Editor dessen UUID in die Admin-Tabelle eintragen:

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where email = 'admin@example.ch'
   on conflict do nothing;
   ```

4. Die Änderungen nach `main` pushen. Unter **GitHub → Settings → Pages** als Quelle **GitHub Actions** wählen. Der Workflow veröffentlicht den Inhalt von `web/` unter:

   **https://cornel6.github.io/TVG/**

5. Den Link in Chrome auf dem Handy öffnen. Über das Chrome-Menü **„Zum Startbildschirm hinzufügen“** lässt sich die PWA wie eine App starten. Für gemeinsame Daten und Live-Aktualisierungen ist eine Internetverbindung erforderlich.

## Funktionen der Web-App

- Die Startseite bietet fünf Einstiege: **Als Admin weiter**, **Anwesenheit**, **Teams erstellen**, **Trainingswerte** und **Spielerprofile**.
- Zusätzlich zeigt die Startseite die letzten drei Trainings und das nächste Training; vergangene und zukünftige Termine sind farblich unterschieden.
- **Admin:** Nur der Admin kann die Fähigkeitswerte der Sportler bearbeiten.
- **Anwesenheit:** Jede Person kann ohne Admin-Anmeldung die Teilnehmenden eines Trainings erfassen. Nach dem Start einer Teamauswahl lässt sich die Anwesenheit nicht mehr ändern.
- **Teams erstellen:** Die Teams basieren auf den erfassten Anwesenden. Zwei bis vier anwesende Sportler können direkt namentlich als Teammaster ausgewählt werden.
- In der Trainingsauswahl für Teams und Trainingswerte erscheinen nur Trainings mit gespeicherter Anwesenheit.
- **Spielerprofile:** Alle Sportler können ihr öffentliches Profil mit Trainingsbesuchen, Trainingswerten, persönlichen Rängen über alle Disziplinen und Hall-of-Fame-Einträgen ansehen.
- **Sportler:** Trainings und Teams öffnen, den Snake-Draft verfolgen und die Punkte des jeweiligen Trainings ansehen. Die Auswahlkarten zeigen vor dem Pick nur Werte; zusätzlich ist – wie gewünscht – eine Namensliste der noch freien Spieler sichtbar. Der Name eines gewählten Spielers erscheint sofort im Team.
- **Hall of Fame:** Die Vereinsrekorde werden als Vergleich oberhalb der jeweiligen Trainingswert-Rangliste angezeigt und in den passenden Spielerprofilen aufgeführt. Die Legacy wird mangels genauem Wettkampftag in ganzen Jahren ab dem Anlassjahr berechnet.
- **Trainingswerte:** Zuerst wird die Disziplin gewählt. Danach lassen sich für ein Training mit gespeicherter Anwesenheit Werte bei den Anwesenden eintragen. Bestehende Werte sind vorausgefüllt; unveränderte Werte werden nicht erneut gespeichert. Meterwerte und 100-m-Zeiten werden als `xx,xx` oder `xx.xx` eingegeben; 800 m und 1000 m als `x.xx.xx` oder `x,xx,xx` (Minuten, Sekunden, Hundertstel). Ein Regler bestimmt das Startdatum der Rangliste; das Enddatum ist das letzte Training im Trainingsplan. Ein Klick auf einen Namen zeigt den vollständigen Trainingsverlauf dieser Disziplin chronologisch. Die ersten vier Rangplätze sind farblich hervorgehoben.
- Bei 2–4 Teammaster läuft die Auswahl im Snake-Muster, z. B. A–B–C–C–B–A.
- Ergebnisse werden je Team erfasst. Jeder Spieler des Siegerteams erhält **3 Punkte**, bei einem Gleichstand **1 Punkt**, bei einer Niederlage **0 Punkte**. Das Punktekonto und die Teambalance berücksichtigen ausschliesslich Resultate aus demselben Training; Punkte werden nicht zwischen Trainings übertragen.
- Pro Teamrunde können mehrere Spiele mit denselben Teams erfasst werden. Erst wenn eine neue Runde angefordert wird, werden die Teams neu gemischt.
- Nach einem gespeicherten Ergebnis kann jeder eine neue Runde anfordern. Die zufällige Verteilung versucht, die durchschnittlichen individuellen Sieg-Punkte der Teams auszugleichen.
- Trainingswerte, Anwesenheiten, Teamauswahlen und Resultate können ohne Admin-Anmeldung bearbeitet werden. Fähigkeitswerte können nur nach einer Admin-Anmeldung geändert werden.
- Farben und Vereinslogo der Web-App orientieren sich an der Homepage des TV Güttingen.

Für eine einmalige Bereinigung vorhandener Anwesenheiten, Teams und Resultate kann `supabase/reset-training-data.sql` im Supabase SQL Editor ausgeführt werden. Trainingswerte, Trainingsplan, Sportler und Hall of Fame bleiben erhalten. Dieses Skript nicht mit `schema.sql` verwechseln und nur bei gewünschtem Datenreset ausführen.

Die Mitgliederprofile wurden von [tvguettingen.ch/turnverein.html](https://www.tvguettingen.ch/turnverein.html) übernommen. Fähigkeitswerte sind keine Angaben der Website und müssen vom Admin angepasst werden.

## Android-MVP

Der Ordner `app/` enthält weiterhin die ältere native Android-Version. Diese speichert Daten lokal auf einem Gerät und synchronisiert sie nicht mit der Web-App. Zum Bauen des Android-MVP das Projekt in Android Studio öffnen, Gradle synchronisieren und auf einem Android-Gerät oder Emulator starten. Benötigt werden JDK 17, Android SDK 35 und Gradle 8.9.
