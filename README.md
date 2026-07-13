# Raute Chat

Ein Matrix-Client mit IRC-Look-and-Feel — gebaut für den Betrieb gegen einen
eigenen [Synapse](https://github.com/element-hq/synapse)-Homeserver, aber mit
jedem Matrix-Server kompatibel.

Kernidee: **vorkonfigurierte Verteilung**. Der Build ist eine statische
Web-App, die ihre Konfiguration zur Laufzeit aus einer `config.json` liest.
Damit lässt sich derselbe Build für einen bestimmten Server *und* einen
bestimmten Nutzer (inkl. Auto-Login) verteilen — per Ordner, Webserver oder
One-Click-Installer. Die JavaScript-Basis (Vite + React + matrix-js-sdk)
hält den Weg zu nativen Apps offen (Tauri/Electron als Wrapper).

## Dokumentation

- **[Handbuch](docs/handbuch.md)** — Bedienung: Oberfläche, alle
  Slash-Kommandos, E2EE/Verifikation Schritt für Schritt, Mute,
  Themes, iPhone-Bedienung
- **[Betrieb](docs/betrieb.md)** — bauen & verteilen: Web-Build,
  `config.json`/Installer, macOS- und iOS-App inkl. aller Stolperfallen
- **[Architektur](docs/architektur.md)** — für Entwickler: Module,
  Render-Modell, E2EE-/Medien-Pipeline, Tauri-Anpassungen

## Features (Stand jetzt)

- Login nur mit `user:server` + Passwort — der Homeserver wird aus dem
  Domain-Teil abgeleitet (`.well-known`-Discovery, sonst `https://<domain>`),
  ein Server-Feld gibt es nicht. Danach Session über Access-Token
  (localStorage) — kein Re-Login bei jedem Seitenaufruf
- Sync über das offizielle `matrix-js-sdk`
- **E2EE**: Rust-Crypto (`initRustCrypto`), Senden/Empfangen in
  verschlüsselten Räumen, Geräte-Verifikation per SAS-Emojis
  (eingehend von anderen Clients oder ausgehend via `/verify`),
  automatischer Key-Backup-Restore nach der Verifikation.
  Verschlüsselte Räume zeigen `[+e]` in der Topicleiste.
- **Bilder & Anhänge**: Inline-Thumbnails für Bilder und Sticker,
  Download-Links für Dateien/Audio/Video; Upload per `[+file]`-Button,
  Einfügen aus der Zwischenablage oder Drag & Drop. Funktioniert mit
  Synapse' authentifizierten Media-Endpoints und mit verschlüsselten
  Anhängen (matrix-encrypt-attachment) in beide Richtungen.
- **Sidebar für Bridge-Setups**: Gruppierung umschaltbar —
  `group: network` (Default) sortiert alle Räume nach erkanntem
  Messenger (matrix zuerst, dann whatsapp/telegram/signal/… a–z),
  `group: spaces` zeigt die klassische Space-Ansicht (eine Sektion pro
  Bridge-Space, Rest unter `channels`). DMs sammeln sich immer unter
  `queries`. Sortierung umschaltbar (Aktivität ↔ a–z), collapse/expand
  all, Mentions rot hervorgehoben — alles wird gespeichert.
- **Netzwerk-Tags**: jeder Raum zeigt seine Herkunft als farbiges
  Kürzel vor dem Namen und in der Topicleiste — `wa` `tg` `sig` `dc`
  `sl` `ig` `fb` `irc` für Bridges (erkannt über das `m.bridge`-State-
  Event der mautrix-Bridges, sonst über Bot-/Ghost-Mitglieder), bei
  föderierten Räumen die Server-Kurzform; Spaces fremder Server tragen
  `@domain` am Sektions-Header.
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
- **Einstellungen** (`/settings` oder Klick in der Statusleiste),
  Element-artig mit Tabs, gespeichert in localStorage:
  - *account*: Anzeigename und Avatar ändern
  - *appearance*: Theme (dark = irssi, light = Papier, system = folgt
    dem OS — auch Nickfarben wechseln passend), Schriftgröße,
    Inline-Bilder aus (nur Links), Join/Leave-Zeilen ausblenden
    (gegen Bridge-Spam)
  - *notifications*: Desktop-Benachrichtigungen nach den eigenen
    Matrix-Push-Regeln (Mentions, DMs); ein Klick springt in den Raum
    (Mac-App: Fokus-Heuristik — bekommt die App binnen 15 s nach einer
    Meldung den Fokus, wird der zuletzt gemeldete Raum ausgewählt)
  - *sessions*: Geräteliste mit Verifikationsstatus (✔/✘), Verifikation
    direkt anstoßen, Session umbenennen, Key-Backup-Status + Restore
- **Nickliste** (`/names` oder Klick auf die `[Mitgliederzahl]` in der
  Topicleiste):
  rechte Spalte im mIRC-Stil, `@` = Op (PL ≥ 100), `+` = Voice (PL ≥ 50),
  sortiert nach Power-Level; Sichtbarkeit wird gespeichert. Mobil als
  Overlay von rechts.
- **Rauminfo** (`/info` oder `[i]`): Alias, Room-ID, Herkunfts-Netzwerk,
  Verschlüsselung (inkl. Algorithmus), Mitgliederzahl, eigenes
  Power-Level, Join-Regel, History-Sichtbarkeit, Raumversion, Topic.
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
- **Nutzungsstatistik**: im Server-Deployment self-hosted Analytics
  (Plausible) — cookielos, ohne persistente IDs, same-origin proxied,
  läuft nur im Web-Build. Details inkl. Cookie-Erklärung:
  [`docs/betrieb.md`](docs/betrieb.md#analytics-plausible--wer-nutzt-die-app-und-cookies).
- Slash-Kommandos: `/join` `/leave` `/msg` `/me` `/topic` `/nick` `/space`
  `/names` `/info` `/mute` `/unmute` `/verify` `/settings` `/shrug`
  `/help` (`//text` schickt einen mit `/` beginnenden Text)
- **Mute**: `/mute` legt (wie Element) eine Override-Push-Rule mit leeren
  Actions für den Raum an — der Server zählt dann keine Notifications
  mehr, Badges und Desktop-Benachrichtigungen verstummen auf allen
  Geräten. Stumme Räume stehen kursiv/gedimmt mit `[m]` in der Sidebar;
  `/unmute` hebt es auf.
- Lesebestätigungen, Scrollback (ältere Nachrichten nachladen),
  Auto-Scroll nur solange man unten ist

## Plan: Bilder/Medien (nächste Ausbaustufen)

Aktuell wird das Originalbild geladen (mit Auth-Token, als Blob gecacht)
und auf 240px Höhe verkleinert angezeigt. Geplant:

1. **Server-Thumbnails** für unverschlüsselte Räume (`/thumbnail`-Endpoint)
   → spart Bandbreite bei großen Bildern; in E2EE-Räumen gibt es keine
   Server-Thumbnails, dort ggf. die mitgeschickten verschlüsselten
   `info.thumbnail_file` der Bridges nutzen
2. **Lightbox** statt neuem Tab (Zoom, Pfeiltasten durch die Bilder)
3. ~~Schalter für Inline-Bilder~~ → gibt es jetzt in `/settings`
   (appearance → inline images)
4. Optionales Verkleinern vor dem Upload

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

- [x] E2EE (Rust-Crypto, SAS-Verifikation, Key-Backup-Restore)
- [x] Datei-/Bild-Upload, Inline-Vorschau, authentifizierte Medien
- [x] Spaces (Sidebar-Gruppierung + Hierarchie-Browser), Mentions-Hervorhebung
- [x] Einstellungen (`/settings`): Profil, Darstellung, Sessions/Geräte
- [x] Desktop-Benachrichtigungen (Push-Regeln, abschaltbar)
- [x] Lightbox (Vollbild, Esc schließt, ←/→ blättert durch die Bilder
      des Raums), Bild-Captions (MSC2530)
- [x] Reaktionen (anzeigen + per Pill/[+] senden), Tipp-Anzeigen
      (sehen + gedrosselt senden), editierte Nachrichten zeigen den
      finalen Text mit "(edited)"-Marker statt `* …`-Duplikaten
- [ ] Server-Thumbnails (s. Plan oben)
- [ ] Antworten/Threads, Nachrichten bearbeiten (senden)
- [x] Mitgliederliste (`/names`, IRC-Nickliste mit @/+), Rauminfo (`/info`)
- [ ] Suche
- [ ] 1:1-Voice (Legacy-VoIP + coturn), dann Element-Call-Widget (s. Plan)
- [x] macOS-App via Tauri (s. unten); Windows/Linux später
- [x] iOS-App via Tauri (s. unten): Mobile-Layout mit Raumlisten-Drawer,
      Deploy aufs eigene iPhone per devicectl
- [x] Web-App als PWA (app.raute.chat): installierbar mit Manifest +
      App-Icon, Standalone-Modus, konservativer Service Worker
      (network-first für index/config, cache-first für gehashte Assets)
- [ ] Android-App via Tauri (`tauri android init/build` — Codebasis und
      Icons liegen bereit; fehlt: Android SDK + NDK + Rust-Targets,
      am einfachsten über Android Studio, dann ANDROID_HOME setzen)

**Fokus seit 2026-07-10: die Web-App (app.raute.chat).** iOS/TestFlight
und APNs-Push sind pausiert (Stand: App-Seite komplett, Sygnal-Setup
in server/sygnal/, Sandbox-Schalter VITE_PUSH_SANDBOX). Nächste
Web-Ausbaustufen:

- [ ] Suche (Räume + Nachrichten)
- [ ] Threads & Nachrichten bearbeiten (senden)
- [ ] WebPush im Browser (Sygnal-WebPush-Pushkin + Service Worker —
      Benachrichtigungen auch bei geschlossenem Tab)
- [ ] Server-Thumbnails & Upload-Verkleinerung
- [ ] 1:1-Voice (coturn), dann Element-Call-Widget
- [x] Desktop-Benachrichtigungen in der Mac-App (Tauri-Notification-Plugin —
      die Web-Notification-API gibt es in der WKWebView nicht)

## Entwicklung

```sh
npm install
npm run dev       # Dev-Server, http://localhost:5173
npm run build     # tsc + Produktions-Build nach dist/
npm run preview   # gebauten Client lokal testen
```

## Deployment (eigener Server, NetBird)

Website + Docs, Web-App und Analytics laufen als Docker-Container und
werden über das NetBird-Netz freigegeben — auf dem Server genügt:

```sh
git clone https://git.hoerder.cloud/HDR/raute-chat.git && cd raute-chat
./deploy.sh
```

Details (Bind-Adressen, Ports, Update-Ablauf, PWA-Hinweis):
[`docs/betrieb.md`](docs/betrieb.md).

## macOS-App (Tauri)

Der Client läuft auch als native Mac-App: [Tauri](https://tauri.app) packt
den Web-Build in eine WKWebView — die App ist ~15 MB statt ~200 MB
(Electron), E2EE (Rust-Crypto-WASM), IndexedDB und localStorage
funktionieren darin unverändert.

```sh
npm run tauri dev     # Desktop-App gegen den Vite-Dev-Server
npm run tauri build   # Release-Build:
                      #   src-tauri/target/release/bundle/macos/Raute\ Chat.app
                      #   src-tauri/target/release/bundle/dmg/Raute\ Chat_*.dmg
```

Voraussetzungen: Rust-Toolchain (`rustup default stable`) und Xcode
(Command Line Tools). Eine `config.json` im `dist/`-Ordner vor dem
`tauri build` wird mit in die App gebacken (Vorkonfiguration wie gehabt).

Details in [`src-tauri/tauri.conf.json`](src-tauri/tauri.conf.json);
`dragDropEnabled: false` ist Absicht, sonst fängt Tauri Datei-Drops nativ
ab und der Drag&Drop-Upload im Client bekommt keine Events.
Benachrichtigungen laufen in der App über das Tauri-Notification-Plugin
(`src/notify.ts` abstrahiert Web-API ↔ Tauri); die macOS-Berechtigung
wird beim Aktivieren in `/settings` abgefragt.

## iOS-App (Tauri)

Gleiche Codebasis, gleiches Prinzip: WKWebView, E2EE-WASM läuft. Auf
schmalen Screens (≤ 700px, gilt auch für schmale Desktop-Fenster) wird
die Raumliste zum Drawer — Toggle über den `[#]`-Button in der
Statusleiste, Safe-Areas für Dynamic Island und Home-Indicator sind
berücksichtigt.

```sh
npx tauri ios build --export-method debugging   # baut die IPA
xcrun devicectl list devices                    # Geräte-ID des iPhones
xcrun devicectl device install app --device <ID> \
  src-tauri/gen/apple/build/"arm64/Raute Chat.ipa"
```

Stolperfallen:

- **Team-ID**: In `bundle.iOS.developmentTeam` gehört die Team-ID aus
  dem **OU-Feld** des Entwicklerzertifikats (hier `SBHCCJY972`), *nicht*
  die Kennung in Klammern im Zertifikatsnamen. Mit falscher ID meldet
  Xcode "No Account for Team …".
- **Kein roher `xcodebuild`**: Die "Build Rust Code"-Phase redet per
  WebSocket mit dem Tauri-CLI-Elternprozess — immer über
  `npx tauri ios build` (bzw. `ios dev`) bauen, sonst
  "Connection refused".
- **`ENABLE_USER_SCRIPT_SANDBOXING` muss `NO` bleiben**: Xcodes
  "Update to recommended settings" schaltet es ein, danach scheitert
  die Rust-Phase mit "Operation not permitted" beim Lesen der
  project.pbxproj.
- Fürs Gerät braucht es eine einmal in Xcode angemeldete Apple-ID
  (Provisioning-Profil entsteht automatisch) und auf dem iPhone den
  Entwicklermodus.

## Vorkonfiguration (`config.json`)

Neben `index.html` des Builds kann eine `config.json` liegen
(Vorlage: [`public/config.sample.json`](public/config.sample.json)):

| Feld            | Bedeutung                                                        |
| --------------- | ---------------------------------------------------------------- |
| `homeserverUrl` | Homeserver-URL für `autoLogin` bzw. Fallback, wenn beim Login kein `:server` angegeben wird |
| `userId`        | Vorbelegter Login-Name (volle Matrix-ID oder Localpart)          |
| `password`      | Passwort für den Auto-Login (siehe Sicherheitshinweis!)          |
| `autoLogin`     | `true` = ohne Login-Maske direkt anmelden                        |
| `defaultRoom`   | Raum (Alias oder ID), der nach dem Start ausgewählt wird         |

Alle Felder sind optional: ohne `config.json` startet der Client mit leerer
Login-Maske, mit `homeserverUrl`/`userId` sind die Felder vorbelegt, mit
`autoLogin: true` + Zugangsdaten landet man direkt im Chat.

`public/config.json` ist gitignored — Zugangsdaten gehören nicht ins Repo.

## One-Click-Install für einen Nutzer

[`scripts/install.sh`](scripts/install.sh) baut den Client und backt die
Zugangsdaten hinein:

```sh
# im geklonten Repo (fragt das Passwort interaktiv ab):
./scripts/install.sh -s https://matrix.example.org -u @alice:example.org -o ~/raute-chat-app

# remote per curl, ein Befehl pro Nutzer:
curl -fsSL https://git.hoerder.cloud/HDR/raute-chat/raw/branch/main/scripts/install.sh \
  | bash -s -- -r https://git.hoerder.cloud/HDR/raute-chat.git \
      -s https://matrix.example.org -u @alice:example.org -p 'geheim'

# danach z. B.:
python3 -m http.server -d ~/raute-chat-app 8080
```

`./scripts/install.sh --help` zeigt alle Optionen (`--room`, `--no-autologin`, …).

## Sicherheitshinweis

`config.json` mit `password` enthält das Passwort **im Klartext**. Das ist ein
bewusster Kompromiss für die persönliche Ein-Nutzer-Verteilung auf eigener
Infrastruktur. Beachten:

- Der Client tauscht das Passwort beim ersten Start gegen ein Access-Token
  und nutzt danach nur noch das Token — das Passwort bleibt aber in der Datei.
- Die `config.json` niemals öffentlich hosten (Webserver-Zugriffsschutz bzw.
  lokale Nutzung); der Installer setzt `chmod 600`.
- Geplante Alternative: Verteilung mit vorab erzeugtem Access-Token statt
  Passwort (Synapse: Admin-API/`login`), dann ist das Passwort nie auf der Platte.
