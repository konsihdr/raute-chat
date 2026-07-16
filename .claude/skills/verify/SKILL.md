---
name: verify
description: Raute Chat (Web-App) bauen und am laufenden UI verifizieren
---

# Raute Chat verifizieren

## Bauen

```sh
npm run build                        # Web-Build nach dist/ (tsc --noEmit + vite)
npm run dev                          # Dev-Server auf http://localhost:5173
npm run preview                      # den gebauten Client lokal testen
```

Auf einer Node-losen Maschine (z. B. dem Server) läuft der Typecheck + Build
nur über Docker — das führt in der Build-Stage `npm ci && npm run build`
(`tsc --noEmit && vite build`) aus:

```sh
docker build --target build -t raute-chat-verify .
```

## Deployten Stand prüfen

Ohne Browser lässt sich ein ausgelieferter Build per `curl` gegen das Bundle
verifizieren:

```sh
curl -s http://<ip>:8481/version.json                     # ausgelieferte Version
curl -s http://<ip>:8481/ | grep -o '/assets/[^"]*\.js'   # Bundle-Pfad
```

Dann im `/assets/*.js` bzw. `*.css` nach Markern der geänderten Stelle greppen.

## UI verifizieren

`npm run dev` starten und im Browser öffnen. Login braucht echte Zugangsdaten
zum Homeserver (matrix.hdr-it.de); automatisiert nur bis zur Login-Maske bzw.
zum Fehlerpfad testen.

## Gotchas

- **Keine synthetischen Klicks/Keystrokes**, wenn Konsi gerade selbst am
  Rechner ist.
- Login braucht echte Zugangsdaten (matrix.hdr-it.de).
