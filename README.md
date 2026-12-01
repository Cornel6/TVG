# TV Güttingen

Die responsive Web-App/PWA für Android-Handys und Desktop-Browser wird über HTTPS geöffnet und benötigt keinen APK-Download. Die Vereinsdaten werden gemeinsam in Supabase gespeichert.

## Web-App einrichten und veröffentlichen

1. Ein Supabase-Projekt erstellen und `supabase/schema.sql` vollständig im Supabase SQL Editor ausführen. Bei einer bestehenden Installation das aktualisierte Schema erneut ausführen, damit Tabellen, RLS-Regeln und Funktionsrechte aktualisiert werden. Dabei werden 26 Aktivmitglieder, drei Profile „Mitturner 1–3“ und 13 Mittwoch-/Freitagstrainings vom 18. November bis 30. Dezember 2026 angelegt. Neue Profile starten mit neutralen Fähigkeitswerten von 50; ein Admin kann diese ändern.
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

- Die Startseite bietet genau vier Einstiege: **Als Admin weiter**, **Anwesenheit**, **Teams erstellen** und **Trainingswerte**.
- **Admin:** Nur der Admin kann die Fähigkeitswerte der Sportler bearbeiten.
- **Anwesenheit:** Jede Person kann ohne Admin-Anmeldung die Teilnehmenden eines Trainings erfassen. Nach dem Start einer Teamauswahl lässt sich die Anwesenheit nicht mehr ändern.
- **Teams erstellen:** Die Teams basieren auf den erfassten Anwesenden. Zwei bis vier anwesende Sportler können direkt namentlich als Teammaster ausgewählt werden.
- **Sportler:** Trainings und Teams öffnen, den Snake-Draft verfolgen und die Punkte des jeweiligen Trainings ansehen. Die Auswahlkarten zeigen vor dem Pick nur Werte; zusätzlich ist – wie gewünscht – eine Namensliste der noch freien Spieler sichtbar. Der Name eines gewählten Spielers erscheint sofort im Team.
- **Hall of Fame:** Zeigt die elf Bestmarken der Vereinswebsite, sortiert nach längster Legacy. Da dort nur das Anlassjahr, nicht der genaue Wettkampftag angegeben ist, wird die Legacy in ganzen Jahren ab diesem Jahr berechnet.
- **Trainingswerte:** Zuerst wird die Disziplin gewählt. Danach lassen sich für ein Training nach Datum Werte bei allen dort erfassten Anwesenden eintragen. Der Datumsbereich oberhalb der Rangliste filtert nur die angezeigten Bestwerte; ein Klick auf einen Namen zeigt den vollständigen Trainingsverlauf dieser Disziplin chronologisch. Zeiten werden für den Vergleich numerisch verarbeitet; Eingaben wie `02:08:82` stehen für Minuten, Sekunden und Hundertstel. Die ersten vier Rangplätze sind farblich hervorgehoben.
- Bei 2–4 Teammaster läuft die Auswahl im Snake-Muster, z. B. A–B–C–C–B–A.
- Ergebnisse werden je Team erfasst. Jeder Spieler des Siegerteams erhält **3 Punkte**, bei einem Gleichstand **1 Punkt**, bei einer Niederlage **0 Punkte**. Das Punktekonto und die Teambalance berücksichtigen ausschliesslich Resultate aus demselben Training; Punkte werden nicht zwischen Trainings übertragen.
- Pro Teamrunde können mehrere Spiele mit denselben Teams erfasst werden. Erst wenn eine neue Runde angefordert wird, werden die Teams neu gemischt.
- Nach einem gespeicherten Ergebnis kann jeder eine neue Runde anfordern. Die zufällige Verteilung versucht, die durchschnittlichen individuellen Sieg-Punkte der Teams auszugleichen.
- Trainingswerte, Anwesenheiten, Teamauswahlen und Resultate können ohne Admin-Anmeldung bearbeitet werden. Fähigkeitswerte können nur nach einer Admin-Anmeldung geändert werden.
- Farben und Vereinslogo der Web-App orientieren sich an der Homepage des TV Güttingen.

Die Mitgliederprofile wurden von [tvguettingen.ch/turnverein.html](https://www.tvguettingen.ch/turnverein.html) übernommen. Fähigkeitswerte sind keine Angaben der Website und müssen vom Admin angepasst werden.

## Android-MVP

Der Ordner `app/` enthält weiterhin die ältere native Android-Version. Diese speichert Daten lokal auf einem Gerät und synchronisiert sie nicht mit der Web-App. Zum Bauen des Android-MVP das Projekt in Android Studio öffnen, Gradle synchronisieren und auf einem Android-Gerät oder Emulator starten. Benötigt werden JDK 17, Android SDK 35 und Gradle 8.9.
