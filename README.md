# Stundenpack

Stundenplan als Pack-Opening, als installierbare PWA.

## Lokal starten
    python3 -m http.server 5173
Dann http://localhost:5173 öffnen.

## Auf dem Handy installieren
Eine PWA braucht HTTPS. Den Ordner auf GitHub Pages, Netlify oder Vercel hochladen (statische Seite, kein Build).
- Android/Chrome: Menü > „App installieren“
- iPhone/Safari: Teilen > „Zum Home-Bildschirm“ (Benachrichtigungen gehen auf iOS nur in der installierten App)

## Daten
Alle Stunden, Lehrer und Zahlen sind Beispieldaten (`Source` in app.js).
Echte Daten: https://github.com/SchmueI/Schulmanager-API ist ein Python-Selenium-Scraper
(Login mit E-Mail/Passwort, Chrome nötig). Er läuft nur auf einem Server, nicht im Browser.
Ein kleiner Server müsste ihn aufrufen und JSON im Format von `Source.fetch()` liefern:

    { "wk": "2026-51", "ch": { "Tag-Stunde": { "type": "entfall|eva|vertretung|raum", "t": "...", "r": "...", "note": "..." } },
      "stats": { "fehl": 6, "unent": 0, "versp": 1 } }

## Benachrichtigungen
Die App prüft alle 30 s und beim Öffnen auf Änderungen. Für Benachrichtigungen bei geschlossener App
braucht es Web Push von einem Server (der `push`-Handler in sw.js ist vorbereitet).
