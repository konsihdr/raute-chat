# Raute Chat — Architektur

Für Entwickler (und das zukünftige Ich). Bedienung: [handbuch.md](handbuch.md),
Bauen/Verteilen: [betrieb.md](betrieb.md).

## Überblick

Single-Page-App (Vite + React 19 + TypeScript) über dem offiziellen
`matrix-js-sdk`. Kein eigener State-Store: **das SDK hält den Zustand**
(Räume, Timelines, Mitglieder), die App liest ihn beim Rendern direkt
aus dem Client und stößt bei SDK-Events nur ein Re-Render an
(`bump()` → Tick-State). Das macht fast alle Features zu reinen
Render-Funktionen über SDK-Daten.

## Module (src/)

| Datei         | Zuständigkeit |
| ------------- | ------------- |
| `main.tsx`    | Bootstrap; koppelt die App-Höhe an den `visualViewport` (`--vvh`) — iOS-Tastatur-Handling; registriert den Service Worker (nur im PROD-Build) |
| `App.tsx`     | Herzstück: Client-Lifecycle (Login → connect → Sync), alle SDK-Event-Listener → `bump()`, Slash-Kommandos, Layout (Statusbar/Topicbar/Sidebar/Chat), Overlays (Settings, RoomInfo, SpaceBrowser, Verification) |
| `matrix.ts`   | Session (localStorage), Passwort-Login, `resolveLogin` (user:server → Homeserver via `.well-known`), Verifikation per Wiederherstellungsschlüssel, Mute-Push-Rules, DM-Räume, `errorMessage` |
| `settings.ts` | Client-Einstellungen (localStorage): Theme, Schriftgröße, Inline-Bilder, Membership-Zeilen, Notifications, Raumgruppierung |
| `notify.ts`   | Desktop-Benachrichtigungen über die Web-Notification-API; synchroner Permission-Cache für den Timeline-Handler |
| `update.ts`   | pollt `version.json` gegen das einkompilierte `__APP_VERSION__` → Update-Hinweis in der Statusleiste |
| `network.ts`  | Herkunft eines Raums: `m.bridge`-State (MSC2346) → Ghost-/Bot-Mitglieder-Heuristik → fremde Room-ID-Domain; gecacht pro Raum, manuell übersteuerbar (localStorage) |
| `media.ts`    | Medien: authentifizierte Endpoints (fetch mit Token → Blob-URL, gecacht), E2EE-Anhänge (matrix-encrypt-attachment) in beide Richtungen, Upload |
| `format.ts`   | `roomLabel` (IRC-Namen), `nickColor` (Hash → `var(--nick-N)`, Theme entscheidet den Farbwert), `formatTime` |
| `linkify.tsx` | URLs im Nachrichtentext anklickbar machen (Satzzeichen am Ende gehören nicht zur URL) |
| `irc.css`     | kompletter Look; Themes als CSS-Variablen (`:root` dunkel, `:root[data-theme="light"]` hell), Mobile-Media-Query ≤ 700px |

Es gibt bewusst **keine Laufzeit-Konfiguration** mehr: früher lud
`config.ts` eine `config.json` neben dem Build (vorkonfigurierte
Verteilung inkl. Auto-Login mit Klartext-Passwort). Das ist mit dem
Wechsel auf Cloudflare Workers entfallen — der Client startet immer mit
der Login-Maske.

## Komponenten (src/components/)

| Komponente          | Inhalt |
| ------------------- | ------ |
| `LoginScreen`       | user:server + Passwort |
| `RoomList`          | Sidebar: Space-Sektionen, Sortierung, collapse all, Netzwerk-Tags, Badges, Mute-Marker, Invites |
| `MessageLog`        | Timeline → IRC-Zeilen (`renderEvent`), Aggregationen aus der Timeline: Reaktionen (m.annotation), Edits (m.replace), Bilderliste für die Lightbox; Scrollback, Auto-Scroll |
| `MxcMedia`          | `MxcImage` (Inline-Thumbnail), `MediaLink` (Download), `Lightbox` (Vollbild + Pfeiltasten) |
| `InputBar`          | Eingabe, Upload-Button, Paste, Tipp-Anzeige (gedrosselt) |
| `MemberList`        | Nickliste: Power-Level-Präfixe @/+, Cap bei 400 |
| `RoomInfo`          | `/info`-Overlay aus State-Events (Encryption, Join-Rules, …), übergeordnete Spaces inkl. `[join]`, manuelles Netzwerk-Override |
| `UserInfo`          | Klick auf einen Nick: Anzeigename, Matrix-ID, Power-Level, `[private message]` → DM-Raum |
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
  `https://<domain>`; der Domain-Teil ist Pflicht.
- **Mute**: Override-Push-Rule mit der Raum-ID als `rule_id` und der
  Action `dont_notify` — serverseitig, wirkt auf allen Clients. Nur
  diese Form (nicht: leere Actions) erkennen Element und FluffyChat als
  Stummschaltung; beim Lesen sind wir tolerant und zählen jede aktive
  Override-Regel ohne `notify` als stumm.

## Konventionen

- Kommunikation, Kommentare und Commit-Messages auf Deutsch;
  ausführliche Commit-Beschreibungen.
- Feature-Arbeit: bauen (`npm run build`) → testen → committen
  (Kommandos in [betrieb.md](betrieb.md)).
