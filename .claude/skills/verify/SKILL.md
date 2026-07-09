---
name: verify
description: Raute Chat bauen, als Mac-App starten und am laufenden UI verifizieren
---

# Raute Chat verifizieren

## Bauen & Starten

```sh
npm run build           # Web-Build nach dist/ (tsc + vite)
npm run tauri dev       # Desktop-App im Dev-Modus (lädt localhost:5173)
npm run tauri build     # Release: .app + .dmg (dauert ~1 min nach Erst-Build)
open "src-tauri/target/release/bundle/macos/Raute Chat.app"
```

Bundles landen in `src-tauri/target/release/bundle/{macos,dmg}/`;
iOS: `npx tauri ios build --export-method debugging` →
`src-tauri/gen/apple/build/arm64/Raute Chat.ipa`, installieren per
`xcrun devicectl device install app --device <ID> <ipa>`
(Bundle-ID `chat.raute.app`). Nur Web-Änderungen testen:
`npm run dev` + Browser reicht oft.

## Evidenz vom laufenden UI holen

`screencapture` scheitert ohne Bildschirmaufnahme-Berechtigung fürs Terminal
("could not create image"). Stattdessen funktioniert der **Accessibility-Baum**
(Berechtigung ist erteilt): PID via `pgrep -f "Raute Chat.app"`, dann

```applescript
tell application "System Events"
  tell (first process whose unix id is <PID>)
    -- entire contents of front window liefert alle UI-Elemente;
    -- AXStaticText-Werte = gerenderter Text der WKWebView
  end tell
end tell
```

Damit sieht man Login-Maske, Statusleiste, Raumliste und Timeline als Text.
Achtung: Fenster kann auf dem Zweitmonitor liegen (globale Koordinaten > 2000).

## Gotchas

- **Keine synthetischen Klicks/Keystrokes**, wenn Konsi gerade selbst am
  Rechner ist — erst passiv den AX-Baum lesen, ob sich Feldinhalte ändern.
- Login braucht echte Zugangsdaten zum Homeserver (matrix.hdr-it.de);
  automatisiert nur bis zur Login-Maske bzw. Fehlerpfad testen.
- WKWebView: Web-Notification-API existiert nicht (`typeof Notification`
  ist undefined) — Settings zeigen "unsupported", das ist erwartet.
- `dragDropEnabled: false` in tauri.conf.json ist Absicht (HTML5-Drag&Drop
  für Datei-Upload) — nicht "reparieren".
