# Raute Chat

Ein Matrix-Client mit IRC-Look-and-Feel — gebaut für den Betrieb gegen einen
eigenen [Synapse](https://github.com/element-hq/synapse)-Homeserver, aber mit
jedem Matrix-Server kompatibel.

Der Build ist eine rein statische Web-App **ohne eigenes Backend**: angemeldet
wird mit `user:server`, den Homeserver findet der Client per
`.well-known`-Discovery selbst. Gehostet wird auf Cloudflare Workers —
[raute.chat](https://raute.chat) für die Landing Page,
[app.raute.chat](https://app.raute.chat) für den Client. Die JavaScript-Basis:
Vite + React + matrix-js-sdk.

## Dokumentation

- **[Handbuch](docs/handbuch.md)** — Bedienung: Oberfläche, alle
  Slash-Kommandos, E2EE/Verifikation Schritt für Schritt, Mute,
  Themes, iPhone-Bedienung
- **[Betrieb](docs/betrieb.md)** — bauen & deployen: Web-Build,
  Cloudflare Workers, Analytics, Impressum
- **[Architektur](docs/architektur.md)** — für Entwickler: Module,
  Render-Modell, E2EE-/Medien-Pipeline

## Features (Stand jetzt)

- Login nur mit `user:server` + Passwort — der Homeserver wird aus dem
  Domain-Teil abgeleitet (`.well-known`-Discovery, sonst `https://<domain>`),
  ein Server-Feld gibt es nicht. Danach Session über Access-Token
  (localStorage) — kein Re-Login bei jedem Seitenaufruf
- Sync über das offizielle `matrix-js-sdk`
- **E2EE**: Rust-Crypto (`initRustCrypto`), Senden/Empfangen in
  verschlüsselten Räumen, Geräte-Verifikation per SAS-Emojis
  (eingehend von anderen Clients oder ausgehend via `/verify`) **oder
  ohne zweites Gerät per Wiederherstellungsschlüssel/Sicherheitsphrase
  (`/verify <key>`)**, automatischer Key-Backup-Restore nach der
  Verifikation. Verschlüsselte Räume zeigen `[+e]` in der Topicleiste.
- **Bilder & Anhänge**: Inline-Thumbnails für Bilder und Sticker,
  Download-Links für Dateien/Audio/Video; Upload per `[+file]`-Button,
  Einfügen aus der Zwischenablage oder Drag & Drop. Funktioniert mit
  Synapse' authentifizierten Media-Endpoints und mit verschlüsselten
  Anhängen (matrix-encrypt-attachment) in beide Richtungen.
- **Sidebar für Bridge-Setups**: Gruppierung umschaltbar —
  `group: network` (Default) sortiert alle Räume nach erkanntem
  Messenger (matrix zuerst, dann whatsapp/telegram/signal/… a–z),
  `group: spaces` zeigt die klassische Space-Ansicht (eine Sektion pro
  Bridge-Space, Rest unter `channels`), `group: none` wirft alles flach
  in eine Liste. DMs sammeln sich (außer bei `none`) unter `queries`.
  Sortierung umschaltbar (Aktivität ↔ a–z), collapse/expand all,
  Mentions rot hervorgehoben — alles wird gespeichert.
- **Netzwerk-Tags**: jeder Raum zeigt seine Herkunft als farbiges
  Kürzel vor dem Namen und in der Topicleiste — `wa` `tg` `sig` `dc`
  `sl` `ig` `fb` `irc` für Bridges (erkannt über das `m.bridge`-State-
  Event der mautrix-Bridges, sonst über Bot-/Ghost-Mitglieder), bei
  föderierten Räumen die Server-Kurzform; Spaces fremder Server tragen
  `@domain` am Sektions-Header. Liegt die Heuristik daneben, lässt sich
  das Netzwerk in der Rauminfo (`/info`) manuell setzen.
- **Space-Browser** (`[…]` am Space-Header oder `/space [name]`):
  erkundet die komplette Space-Hierarchie inkl. Subspaces und noch
  nicht beigetretener Räume — mit Mitgliederzahl, Topic, ★ für
  empfohlene Räume und direktem `[join]` (nutzt die via-Server aus
  dem Space, funktioniert also auch für restricted Rooms).
  Einem neuen Space beitreten: `/join #space:server`.
- IRC-Oberfläche:
  - Nachrichten als Zeilen: `<nick> text`, `* nick action` (/me),
    `-nick- text` (Notices), `--> joined` / `<-- left`, `*** topic …`
  - stabile Nickfarben (Hash der Matrix-ID), Statusleiste im irssi-Blau
  - `new messages`-Trennlinie an der Leseposition beim Öffnen des Raums
- **Einstellungen** (`/settings` oder Klick in der Statusleiste),
  Element-artig mit Tabs, gespeichert in localStorage:
  - *account*: Anzeigename und Avatar ändern
  - *appearance*: Theme (dark = irssi, light = Papier, system = folgt
    dem OS — auch Nickfarben wechseln passend), Schriftgröße,
    Inline-Bilder aus (nur Links), Join/Leave-Zeilen ausblenden
    (gegen Bridge-Spam)
  - *notifications*: Desktop-Benachrichtigungen nach den eigenen
    Matrix-Push-Regeln (Mentions, DMs); ein Klick springt in den Raum.
    Dazu die Diagnose, ob der IndexedDB-Sync-Cache greift
  - *sessions*: Geräteliste mit Verifikationsstatus (✔/✘), Verifikation
    direkt anstoßen, Session umbenennen, Key-Backup-Status + Restore
- **Nickliste** (`/names` oder Klick auf die `[Mitgliederzahl]` in der
  Topicleiste):
  rechte Spalte im mIRC-Stil, `@` = Op (PL ≥ 100), `+` = Voice (PL ≥ 50),
  sortiert nach Power-Level; Sichtbarkeit wird gespeichert. Mobil als
  Overlay von rechts.
- **Rauminfo** (`/info` oder `[i]`): Alias, Room-ID, Herkunfts-Netzwerk
  (manuell übersteuerbar), Verschlüsselung (inkl. Algorithmus),
  Mitgliederzahl, eigenes Power-Level, Join-Regel, History-Sichtbarkeit,
  Raumversion, übergeordnete Space(s) inkl. `[join]`, Topic.
- **User-Info & Privatchat**: Klick auf einen Nick (im Log oder in der
  Nickliste) zeigt Anzeigename, Matrix-ID und Power-Level;
  `[private message]` öffnet den bestehenden DM-Raum oder legt einen
  neuen verschlüsselten an (inkl. m.direct-Pflege).
- **Antworten**: `[↩]` an jeder Nachricht zitiert sie (Reply-Leiste über
  der Eingabe, `[x]` bricht ab); gesendet wird ein Rich Reply
  (`m.in_reply_to` + Zitat-Fallback). Empfangene Replies zeigen eine
  kompakte `↳ nick: zitat`-Zeile statt des Fallback-Blocks.
- **Schneller Start**: Sync-Cache in IndexedDB — Räume und Timelines
  stehen sofort beim Öffnen, der Sync läuft im Hintergrund weiter
  (spürbar v.a. auf dem iPhone).
- **Update-Hinweis**: die Web-App zeigt `-!- update available — [reload]`
  in der Statusleiste, sobald der Server eine neuere Version ausliefert
  als die laufende Sitzung geladen hat — praktisch bei tagelang offenen
  Chat-Sessions. Details: [`docs/betrieb.md`](docs/betrieb.md).
- Slash-Kommandos: `/join` `/leave` `/msg` `/me` `/topic` `/nick` `/space`
  `/names` `/info` `/mute` `/unmute` `/verify` `/settings` `/shrug`
  `/help` (`//text` schickt einen mit `/` beginnenden Text)
- **Mute**: `/mute` legt (wie Element) eine Override-Push-Rule mit
  `dont_notify` für den Raum an — der Server zählt dann keine
  Notifications mehr, Badges und Desktop-Benachrichtigungen verstummen
  auf allen Geräten. Stumme Räume stehen kursiv/gedimmt mit `[m]` in der
  Sidebar; `/unmute` hebt es auf.
- Lesebestätigungen, Scrollback (ältere Nachrichten nachladen),
  Auto-Scroll nur solange man unten ist

## Plan: Bilder/Medien (nächste Ausbaustufen)

Aktuell wird das Originalbild geladen (mit Auth-Token, als Blob gecacht)
und auf 240px Höhe verkleinert angezeigt. Geplant:

1. **Server-Thumbnails** für unverschlüsselte Räume (`/thumbnail`-Endpoint)
   → spart Bandbreite bei großen Bildern; in E2EE-Räumen gibt es keine
   Server-Thumbnails, dort ggf. die mitgeschickten verschlüsselten
   `info.thumbnail_file` der Bridges nutzen
2. Optionales Verkleinern vor dem Upload

## Plan: Voice

Zwei Stufen, beide brauchen serverseitig Vorbereitung:

1. **1:1-Anrufe (Legacy-VoIP, `m.call.*`)** — steckt schon im SDK
   (`createNewMatrixCall`, WebRTC). Voraussetzung: ein TURN-Server
   (coturn) in der Synapse-Config (`turn_uris`), sonst scheitern Anrufe
   an NAT. UI-seitig fehlen nur Klingel-Banner + `<audio>`-Element —
   kompatibel mit Element-Gegenstellen. Das ist der nächste Schritt.
2. **Gruppen-Calls (MatrixRTC / Element Call)** — braucht zusätzlich
   einen LiveKit-SFU + JWT-Dienst neben Synapse. Pragmatischer Einstieg:
   Element Call als eingebettetes Widget öffnen; native MatrixRTC-
   Integration später, wenn die SDK-Unterstützung stabiler ist.

## Roadmap

- [x] E2EE (Rust-Crypto, SAS-Verifikation, Key-Backup-Restore,
      Verifikation per Wiederherstellungsschlüssel)
- [x] Datei-/Bild-Upload, Inline-Vorschau, authentifizierte Medien
- [x] Spaces (Sidebar-Gruppierung + Hierarchie-Browser), Mentions-Hervorhebung
- [x] Einstellungen (`/settings`): Profil, Darstellung, Sessions/Geräte
- [x] Desktop-Benachrichtigungen (Push-Regeln, abschaltbar)
- [x] Lightbox (Vollbild, Esc schließt, ←/→ blättert durch die Bilder
      des Raums), Bild-Captions (MSC2530)
- [x] Reaktionen (anzeigen + per Pill/[+] senden), Tipp-Anzeigen
      (sehen + gedrosselt senden), editierte Nachrichten zeigen den
      finalen Text mit "(edited)"-Marker statt `* …`-Duplikaten
- [x] Mitgliederliste (`/names`, IRC-Nickliste mit @/+), Rauminfo (`/info`)
- [x] Web-App als PWA (app.raute.chat): installierbar mit Manifest +
      App-Icon, Standalone-Modus, konservativer Service Worker
      (network-first für index.html, cache-first für gehashte Assets)
- [ ] Suche (Räume + Nachrichten)
- [ ] Threads & Nachrichten bearbeiten (senden)
- [ ] WebPush im Browser (Service Worker — Benachrichtigungen auch bei
      geschlossenem Tab)
- [ ] Server-Thumbnails & Upload-Verkleinerung
- [ ] 1:1-Voice (coturn), dann Element-Call-Widget

## Entwicklung

```sh
npm install
npm run dev       # Dev-Server, http://localhost:5173
npm run build     # tsc + Produktions-Build nach dist/
npm run preview   # gebauten Client lokal testen
```

## Deployment (Cloudflare Workers)

**Zwei** Worker mit statischen Assets, beide aus diesem Repo, beide
bauen automatisch bei jedem Push auf `main`:

| Worker           | Build-Kommando  | Assets    | Wrangler-Config      | Domain           |
| ---------------- | --------------- | --------- | -------------------- | ---------------- |
| `raute-chat-web` | *(keins)*       | `website` | `wrangler.web.jsonc` | `raute.chat`     |
| `raute-chat-app` | `npm run build` | `dist`    | `wrangler.app.jsonc` | `app.raute.chat` |

Einrichtung, Caching-Header, Analytics und der Update-Hinweis stehen in
[`docs/betrieb.md`](docs/betrieb.md).

## Mobile

Die Web-App ist responsiv: auf schmalen Screens (≤ 700px, gilt auch für
schmale Desktop-Fenster) wird die Raumliste zum Drawer — Toggle über den
`[#]`-Button in der Statusleiste; Safe-Areas für Dynamic Island und
Home-Indicator sind berücksichtigt. Als PWA lässt sie sich auf dem
iPhone-Homescreen installieren (Teilen → „Zum Home-Bildschirm").

## Datenschutz

Keine Cookies, kein Login-Server, kein Backend. Session, Einstellungen
und der Sync-Cache liegen ausschließlich im `localStorage` bzw. in der
IndexedDB des Browsers; die Matrix-Authentifizierung läuft über einen
Access-Token im Request-Header. Reichweitenmessung übernimmt Cloudflare
Web Analytics (cookielos, ohne personenbezogene Daten) — Details in
[`docs/betrieb.md`](docs/betrieb.md).
