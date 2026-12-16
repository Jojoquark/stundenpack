# Stundenpack

Stundenplan als Pack-Opening, als installierbare PWA.

## Lokal starten
    python3 -m http.server 5173
Dann http://localhost:5173 öffnen.

## Auf dem Handy installieren
Eine PWA braucht HTTPS. Den Ordner auf GitHub Pages, Netlify oder Vercel hochladen (statische Seite, kein Build).
- Android/Chrome: Menü > „App installieren“
- iPhone/Safari: Teilen > „Zum Home-Bildschirm“ (Benachrichtigungen gehen auf iOS nur in der installierten App)

## Echte Daten: Server mit Schulmanager-Login
Der Ordner `server/` enthält einen kleinen Python-Server. Er meldet sich mit deinen Zugangsdaten bei
Schulmanager an und liefert Stundenplan, Klausuren und Hausaufgaben an die App. Er meldet sich in einem
unsichtbaren Chrome an und nutzt dann dieselbe JSON-Schnittstelle (`/api/calls`) wie die Schulmanager-Webseite.
Die Idee stammt von der [Schulmanager-API](https://github.com/SchmueI/Schulmanager-API).

    cd server
    ./setup.sh     # einmalig: Pakete
    ./run.sh       # startet auf http://localhost:8787

Danach in der App: Zahnrad > „Mit Schulmanager anmelden“, Server-Adresse `http://localhost:8787`.
Beim ersten Login lädt Selenium einmalig Chrome herunter (dauert 1–3 Minuten).

- Das Passwort wird nicht gespeichert. Der Server hält nur die Sitzungs-Cookies pro Konto in `server/data/`.
- Der Server fragt Schulmanager höchstens alle 10 Minuten pro Woche ab (`SM_CACHE_SECONDS`).
- Fehlstunden liefert die Bibliothek nicht. Das Stats-Pack zeigt mit echten Daten nur Entfall, EVA und Quests.
- Wie Entfall, EVA und Vertretung erkannt werden, steht in `lesson()` in `server/app.py`.
  EVA erkennt der Server am Kommentar „Eigenverantwortliches Arbeiten“ bzw. „Aufgaben im Team“.
  Entfall ist mit echten Daten noch nicht gesehen und deshalb geschätzt.

### Fürs Handy
`localhost` erreicht nur dieser Rechner. Fürs Handy muss der Server per HTTPS im Netz laufen,
z. B. mit dem `Dockerfile` auf Render, Railway oder Fly.io (Volume auf `/data`).
Die Adresse der GitHub-Pages-Seite muss in `ALLOWED_ORIGINS` stehen (Standard: jojoquark.github.io).

## Benachrichtigungen
Die App prüft alle 30 s und beim Öffnen auf Änderungen. Für Benachrichtigungen bei geschlossener App
braucht es Web Push von einem Server (der `push`-Handler in sw.js ist vorbereitet).
