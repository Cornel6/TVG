# Teamwahl

Ein Android-MVP für die Vereins-Spielerdatenbank und die Teamauswahl vor dem Training.

## Ablauf

1. Beim Start wählt man die Rolle **Admin** oder **Sportler**. Sportler übernehmen beim Draft die Teamleader-Auswahl.
2. Der Admin richtet beim ersten Start die Kadergröße und eine Admin-PIN ein. Danach kann er jedes Spielerprofil einzeln öffnen und Name sowie Schnelligkeit, Spielintelligenz und Einsatz (je 0–100) bearbeiten.
3. Der Admin bereitet jedes Training mit Anwesenheit und der gewünschten Anzahl von Teamleadern vor und wählt die Leader aus den anwesenden Spielern.
4. Sportler sehen beim Draft nur die drei Werte der verfügbaren Spieler, nicht deren Namen. Jeder anwesende Nicht-Leader kann pro Training nur einmal gewählt werden; Teamleader gehören automatisch ihrem eigenen Team an.
5. Im Adminbereich sind die gespeicherten Teams und Ergebnisse einsehbar.

Vereinskader, Anwesenheit, Trainings und Picks werden in einer lokalen SQLite-Datenbank auf dem Gerät gespeichert. Es gibt keine Cloud-Synchronisierung oder Mehrgeräte-Funktion. Die Admin-PIN ist ein lokaler Sichtschutz für den MVP, keine serverseitige Zugriffskontrolle.

## Starten

Das Projekt in Android Studio öffnen, Gradle synchronisieren und auf einem Android-Gerät oder Emulator starten. Benötigt werden JDK 17, Android SDK 35 und Gradle 8.9.
