# MatrixClient — Architektur

Für Entwickler (und das zukünftige Ich). Bedienung: [handbuch.md](handbuch.md),
Bauen/Verteilen: [betrieb.md](betrieb.md).

## Überblick

Single-Page-App (Vite + React 19 + TypeScript) über dem offiziellen
`matrix-js-sdk`. Kein eigener State-Store: **das SDK hält den Zustand**
(Räume, Timelines, Mitglieder), die App liest ihn beim Rendern direkt
aus dem Client und stößt bei SDK-Events nur ein Re-Render an
(`bump()` → Tick-State). Das macht fast alle Features zu reinen
Render-Funktionen über SDK-Daten.

Die nativen Apps (macOS, iOS) sind Tauri-v2-Hüllen um denselben
Web-Build: WKWebView, dieselbe `dist/`, kein plattformspezifischer
App-Code außer den unten genannten Stellen.

## Module (src/)

| Datei         | Zuständigkeit |
| ------------- | ------------- |
| `main.tsx`    | Bootstrap; koppelt die App-Höhe an den `visualViewport` (`--vvh`) — iOS-Tastatur-Handling |
| `App.tsx`     | Herzstück: Client-Lifecycle (Login → connect → Sync), alle SDK-Event-Listener → `bump()`, Slash-Kommandos, Layout (Statusbar/Topicbar/Sidebar/Chat), Overlays (Settings, RoomInfo, SpaceBrowser, Verification) |
| `matrix.ts`   | Session (localStorage), Passwort-Login, `resolveLogin` (user:server → Homeserver via `.well-known`), Mute-Push-Rules, `errorMessage` |
| `config.ts`   | `config.json` zur Laufzeit laden (Vorkonfiguration/Verteilung) |
| `settings.ts` | Client-Einstellungen (localStorage): Theme, Schriftgröße, Inline-Bilder, Membership-Zeilen, Notifications |
| `notify.ts`   | Benachrichtigungs-Abstraktion: Web-Notification-API (Browser) ↔ Tauri-Notification-Plugin (WKWebView hat keine Web-API); synchroner Permission-Cache für den Timeline-Handler |
| `network.ts`  | Herkunft eines Raums: `m.bridge`-State (MSC2346) → Ghost-/Bot-Mitglieder-Heuristik → fremde Room-ID-Domain; gecacht pro Raum |
| `media.ts`    | Medien: authentifizierte Endpoints (fetch mit Token → Blob-URL, gecacht), E2EE-Anhänge (matrix-encrypt-attachment) in beide Richtungen, Upload |
| `format.ts`   | `roomLabel` (IRC-Namen), `nickColor` (Hash → `var(--nick-N)`, Theme entscheidet den Farbwert), `formatTime` |
| `irc.css`     | kompletter Look; Themes als CSS-Variablen (`:root` dunkel, `:root[data-theme="light"]` hell), Mobile-Media-Query ≤ 700px |

## Komponenten (src/components/)

| Komponente          | Inhalt |
| ------------------- | ------ |
| `LoginScreen`       | user:server + Passwort |
| `RoomList`          | Sidebar: Space-Sektionen, Sortierung, collapse all, Netzwerk-Tags, Badges, Mute-Marker, Invites |
| `MessageLog`        | Timeline → IRC-Zeilen (`renderEvent`), Aggregationen aus der Timeline: Reaktionen (m.annotation), Edits (m.replace), Bilderliste für die Lightbox; Scrollback, Auto-Scroll |
| `MxcMedia`          | `MxcImage` (Inline-Thumbnail), `MediaLink` (Download), `Lightbox` (Vollbild + Pfeiltasten) |
| `InputBar`          | Eingabe, Upload-Button, Paste, Tipp-Anzeige (gedrosselt) |
| `MemberList`        | Nickliste: Power-Level-Präfixe @/+, Cap bei 400 |
| `RoomInfo`          | `/info`-Overlay aus State-Events (Encryption, Join-Rules, …) |
| `SettingsPanel`     | Tabs account/appearance/notifications/sessions |
| `SpaceBrowser`      | Space-Hierarchie erkunden, join via via-Server |
| `VerificationPanel` | SAS-Verifikation: Accept → Auto-Start SAS → Emoji-Vergleich; Fehler immer sichtbar |

## Zentrale Mechanismen

- **Re-Render-Modell**: `App.connect()` registriert Listener
  (Timeline, Decrypted, Receipt, Typing, AccountData, …) → alle rufen
  `bump()`. Komponenten lesen bei jedem Render frisch aus dem Client.
  Aggregationen (Reaktionen, Edits) werden pro Render über die geladene
  Timeline gebaut — bewusst simpel statt SDK-Relations-API.
- **E2EE**: `initRustCrypto()` (WASM, lazy Chunk). Verifikation über die
  crypto-api (`requestOwnUserVerification`, `VerificationRequestEvent`).
  Nach Verifikation: `KeyBackupDecryptionKeyCached` → `restoreKeyBackup()`.
- **Medien**: nie nackte `<img src>` auf mxc-URLs — Synapse verlangt
  Authorization. `resolveMedia` lädt per fetch, entschlüsselt ggf. und
  cached Blob-URLs (Map, modulweit).
- **Discovery beim Login**: `resolveLogin` strippt `@`, splittet am `:`,
  fragt `https://<domain>/.well-known/matrix/client`, Fallback
  `https://<domain>`; ohne Domain-Teil greift `config.homeserverUrl`.
- **Mute**: Override-Push-Rule mit Raum-ID und leeren Actions (wie
  Element) — serverseitig, wirkt auf allen Clients.

## Tauri (src-tauri/)

- `tauri.conf.json`: Fenster (dragDropEnabled: false!), Bundle-Identifier
  `de.konsi.matrixclient`, `bundle.iOS.developmentTeam`.
- `src/lib.rs`: registriert `tauri_plugin_notification` (+ Log im Debug).
- `gen/apple/`: generiertes Xcode-Projekt (committet). Handangepasst:
  - `Sources/app/main.mm`: legt die WKWebView-Scrollview still
    (Tastatur-Scroll-Bug) — Änderung überlebt `tauri ios build`,
    würde aber von einem erneuten `tauri ios init` überschrieben.
  - `project.pbxproj`: `ENABLE_USER_SCRIPT_SANDBOXING = NO` (Pflicht).
- Desktop-Benachrichtigungen: `notification:default` in
  `capabilities/default.json`.

## Konventionen

- Kommunikation, Kommentare und Commit-Messages auf Deutsch;
  ausführliche Commit-Beschreibungen.
- Feature-Arbeit: bauen → auf Mac **und** iPhone deployen → committen
  (Kommandos in [betrieb.md](betrieb.md)).
- `.claude/skills/verify/SKILL.md` beschreibt, wie man den laufenden
  Client baut/startet und UI-Zustände über den macOS-Accessibility-Baum
  verifiziert (Screenshots sind auf dieser Maschine nicht möglich).
