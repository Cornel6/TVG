# Teamwahl

Ein Android-MVP für die Vereins-Spielerdatenbank und die Teamauswahl vor dem Training.

## Ablauf

1. Beim ersten Start die Größe des Vereinskaders festlegen und für jeden Spieler Name, Schnelligkeit, Spielintelligenz und Einsatz (je 0–100) eintragen.
2. Der Admin kann später Spieler ergänzen und Namen oder Werte aktualisieren.
3. Vor jedem Training einen Trainingsnamen vergeben, die anwesenden Spieler auswählen, die Zahl der Teamleader festlegen und genau diese Anzahl aus den Anwesenden bestimmen.
4. Jeder Teamleader ist automatisch seinem eigenen Team zugeordnet. Beim Draft werden nur die drei Werte angezeigt; Namen und Profilkennungen anderer Spieler bleiben ausgeblendet. Jeder anwesende Nicht-Leader kann nur einem Team zugewiesen werden.
5. Im Adminbereich sind die gespeicherten Teams und Ergebnisse einsehbar.

Vereinskader, Anwesenheit, Trainings und Picks werden in einer lokalen SQLite-Datenbank auf dem Gerät gespeichert. Es gibt keine Cloud-Synchronisierung oder Mehrgeräte-Funktion. Die Admin-PIN ist ein lokaler Sichtschutz für den MVP, keine serverseitige Zugriffskontrolle.

## Starten

Das Projekt in Android Studio öffnen, Gradle synchronisieren und auf einem Android-Gerät oder Emulator starten. Benötigt werden JDK 17, Android SDK 35 und Gradle 8.9.
