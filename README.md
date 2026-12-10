# Coaching-App

Interne App für Ernährungs- und Trainings-Eckdaten: Kalorien, Makros, Prognose, Ziel-Planer, Split-Vorschlag, Check-ins und PDF.

- Läuft auf iPhone und Mac als installierbare Web-App (PWA).
- Alle Klientendaten liegen **nur auf deinen Geräten**. Zwischen den Geräten werden sie **verschlüsselt** über ein privates GitHub-Repository abgeglichen.
- Es fallen keine Kosten an, und du schließt keine Verträge mit Drittanbietern ab.

---

## 1. App online stellen (einmalig, ca. 2 Minuten)

1. Öffne github.com/soenke-work/Coaching-app.
2. Klicke oben auf **Settings** und links auf **Pages**.
3. Wähle unter **Build and deployment → Source** die Option **GitHub Actions**.
4. Klicke oben auf **Actions**. Starte dort den Lauf „App veröffentlichen“ mit **Run workflow**, falls er nicht schon läuft. Nach 1–2 Minuten ist er grün.
5. Die App ist jetzt erreichbar unter: **https://soenke-work.github.io/Coaching-app/**

Jede Änderung am Code wird danach automatisch getestet und neu veröffentlicht.

Auf dieser Adresse liegt nur das Programm, keine Klientendaten.

## 2. Zugangsschlüssel für die Synchronisierung erstellen (einmalig)

Der Schlüssel erlaubt der App nur, das private Repository `coaching-daten` zu lesen und zu beschreiben.

1. Klicke auf github.com rechts oben auf dein Profilbild und dann auf **Settings**.
2. Klicke links ganz unten auf **Developer settings**, dann auf **Personal access tokens** und **Fine-grained tokens**.
3. Klicke auf **Generate new token** und fülle aus:
   - **Token name:** `Coaching-Sync`
   - **Expiration:** die längste mögliche Laufzeit. Trag dir den Ablauf in den Kalender ein und erstelle dann einen neuen Schlüssel.
   - **Repository access:** *Only select repositories* und dann `coaching-daten`
   - **Permissions → Repository permissions → Contents:** *Read and write*
4. Klicke auf **Generate token** und kopiere den Schlüssel. Er beginnt mit `github_pat_…`.
   Leg ihn in deinem Passwort-Manager ab (z. B. im iCloud-Schlüsselbund). GitHub zeigt ihn nur ein einziges Mal an.

## 3. Auf dem Mac installieren

1. Öffne die App-Adresse in **Safari**.
2. Klicke in der Menüleiste auf **Ablage** und dann auf **Zum Dock hinzufügen**.
   - In Chrome geht es über das Installieren-Symbol rechts in der Adresszeile.
3. Öffne die App aus dem Dock. Gehe zu **Einstellungen → Synchronisierung** und trag ein:
   - Repository: `soenke-work/coaching-daten`
   - den Zugangsschlüssel
   - ein **Verschlüsselungs-Passwort**, zweimal

> **Wichtig:** Gut merken und im Passwort-Manager speichern. Ohne dieses Passwort lassen sich die Daten nicht wiederherstellen, auch nicht von GitHub.

## 4. Auf dem iPhone installieren

1. Öffne die App-Adresse in **Safari**.
2. Tippe unten auf **Teilen** (Quadrat mit Pfeil), dann auf **Zum Home-Bildschirm** und auf **Hinzufügen**.
3. Öffne die App über das neue Symbol. Gehe zu **Einstellungen → Synchronisierung** und trag **dasselbe Repository, denselben Schlüssel und dasselbe Passwort** ein wie am Mac.

Danach läuft alles automatisch:
- Die App gleicht ab, sobald du sie öffnest, wenige Sekunden nach jeder Änderung und alle 5 Minuten.
- Oben siehst du den Status „✓ synchronisiert“.
- Ohne Internet arbeitest du ganz normal weiter. Die App holt den Abgleich nach, sobald wieder Netz da ist.

## PDF erstellen

Öffne beim Klienten den Reiter **PDF** und wähle „Klienten-Version“ oder „Coach-Version“. Tippe dann auf **PDF erstellen**.

- **Mac:** Im Druckdialog unten links „Als PDF sichern“ wählen.
- **iPhone:** Im Druckdialog die Vorschau mit zwei Fingern aufziehen, dann auf **Teilen** und **In Dateien sichern** (oder direkt per WhatsApp oder Mail senden).

Logo und Name hinterlegst du unter **Einstellungen → Coach**.

## Datenschutz (Art. 9 DSGVO)

- **Speicherort:** Die Daten liegen nur auf deinen Geräten. Bei GitHub liegt ausschließlich ein mit AES-256 verschlüsselter Datenblock. Der Schlüssel wird aus deinem Passwort abgeleitet (PBKDF2, 250.000 Runden).
- **Einwilligung:** Für jeden Klienten muss ein Einwilligungsdatum eingetragen sein, sonst lässt sich der Klient nicht speichern.
- **Auskunft:** Unter **Profil → Daten exportieren** bekommst du alle Daten eines Klienten als Datei.
- **Löschen:** Unter **Profil → Klient komplett löschen** werden die Daten auf allen Geräten entfernt.
  - Ältere verschlüsselte Stände bleiben in der Versionsgeschichte des Daten-Repositorys. Ohne Passwort sind sie nicht lesbar.
  - Wenn du sie komplett entfernen willst: das Repository `coaching-daten` löschen, neu anlegen und die Synchronisierung neu verbinden.

---

## Für Entwickler

```bash
npm install
npm run dev        # lokaler Entwicklungsserver
npm test           # 60 Unit-Tests (Engine + Sync)
npm run examples   # Beispielrechnungen in der Konsole
npm run build
```

- `src/lib/engine/` enthält die komplette Berechnungslogik als reine Funktionen, ohne UI und ohne Datenbank. Alle Faktoren stehen in `config.ts`.
- `src/data/` enthält die lokale Datenbank (IndexedDB/Dexie), die Verbindung zur Engine und die verschlüsselte Synchronisierung.
- `src/pages/` und `src/ui/` enthalten die Oberfläche (React, Tailwind).
