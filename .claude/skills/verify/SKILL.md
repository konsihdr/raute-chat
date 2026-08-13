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

`npm run build` ist die eigentliche Prüfung: `tsc --noEmit` läuft mit
`strict` + `noUnusedLocals` + `noUnusedParameters`, ein ungenutzter Import
lässt den Build also scheitern.

## Deployten Stand prüfen

Deployt wird über Cloudflare Workers Builds (Push auf `main` → automatischer
Build + Deploy je Worker).
Ohne Browser lässt sich der ausgelieferte Stand per `curl` verifizieren:

```sh
curl -s  https://app.raute.chat/version.json                  # ausgelieferte Version
curl -s  https://app.raute.chat/ | grep -o '/assets/[^"]*\.js' # Bundle-Pfad
curl -sI https://app.raute.chat/assets/<datei>.js | grep -i cache-control  # immutable?
curl -sI https://raute.chat/.well-known/security.txt           # muss 200 sein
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
- Es gibt keine `config.json` und keinen Auto-Login mehr — die App startet
  immer mit der Login-Maske.
