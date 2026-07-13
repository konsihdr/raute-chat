# Raute Chat — Bauen, Verteilen, Betreiben

Bedienung steht im [handbuch.md](handbuch.md), Interna in
[architektur.md](architektur.md).

## Web-Build

```sh
npm install
npm run dev       # Dev-Server, http://localhost:5173
npm run build     # tsc --noEmit + vite build → dist/
npm run preview   # gebauten Client lokal testen
```

`dist/` ist eine statische Web-App (relative Pfade, `base: "./"`) und
läuft aus jedem Ordner, Unterverzeichnis oder Webserver.

## Vorkonfiguration (`config.json`)

Neben der `index.html` des Builds kann eine `config.json` liegen
(Vorlage: `public/config.sample.json`):

| Feld            | Bedeutung                                                            |
| --------------- | -------------------------------------------------------------------- |
| `homeserverUrl` | Homeserver-URL für `autoLogin` bzw. Fallback, wenn beim Login kein `:server` angegeben wird |
| `userId`        | Vorbelegter Login-Name (volle Matrix-ID oder Localpart)              |
| `password`      | Passwort für den Auto-Login (Klartext! Siehe Sicherheitshinweis)     |
| `autoLogin`     | `true` = ohne Login-Maske direkt anmelden                            |
| `defaultRoom`   | Raum (Alias oder ID), der nach dem Start ausgewählt wird             |

Alle Felder optional. `public/config.json` ist gitignored.

**Sicherheitshinweis:** `config.json` mit `password` enthält das Passwort
im Klartext — bewusster Kompromiss für die persönliche Ein-Nutzer-
Verteilung auf eigener Infrastruktur. Der Client tauscht das Passwort
beim ersten Start gegen ein Access-Token; die Datei nie öffentlich
hosten (`chmod 600` setzt der Installer automatisch).

## One-Click-Install (Web)

`scripts/install.sh` baut den Client und backt die Zugangsdaten hinein:

```sh
./scripts/install.sh -s https://matrix.example.org -u @alice:example.org -o ~/raute-chat-app
# oder remote per curl — siehe ./scripts/install.sh --help
python3 -m http.server -d ~/raute-chat-app 8080
```

## macOS-App (Tauri)

Voraussetzungen: Rust (`rustup default stable`), Xcode.

```sh
npm run tauri dev     # Desktop-App gegen den Vite-Dev-Server
npm run tauri build   # Release:
                      #   src-tauri/target/release/bundle/macos/Raute\ Chat.app
                      #   src-tauri/target/release/bundle/dmg/Raute\ Chat_*.dmg
```

- Eine `config.json` in `dist/` **vor** dem `tauri build` wird in die
  App eingebacken.
- Die DMG ist ad-hoc-signiert: auf fremden Macs einmal
  Rechtsklick → Öffnen.
- `dragDropEnabled: false` in `src-tauri/tauri.conf.json` ist Absicht —
  sonst fängt Tauri Datei-Drops nativ ab und der Upload im Client
  bekommt keine Events.
- Benachrichtigungen laufen über das Tauri-Notification-Plugin
  (die WKWebView hat keine Web-Notification-API).

## iOS-App (Tauri)

Voraussetzungen: Xcode mit iOS-SDK, CocoaPods, Rust-Targets
(`rustup target add aarch64-apple-ios aarch64-apple-ios-sim`), eine in
Xcode angemeldete Apple-ID (Provisioning-Profil entsteht automatisch),
iPhone mit aktiviertem Entwicklermodus.

```sh
npx tauri ios build --export-method debugging   # baut die signierte IPA
xcrun devicectl list devices                    # Geräte-ID ermitteln
xcrun devicectl device install app --device <ID> \
  src-tauri/gen/apple/build/"arm64/Raute Chat.ipa"
xcrun devicectl device process launch --device <ID> chat.raute.app
```

### Stolperfallen (alle selbst erlebt)

- **Team-ID**: In `bundle.iOS.developmentTeam` (tauri.conf.json) gehört
  die Team-ID aus dem **OU-Feld** des Entwicklerzertifikats
  (`security find-identity -v -p codesigning`, dann das Zertifikat
  ansehen) — **nicht** die Kennung in Klammern im Zertifikatsnamen.
  Falsche ID → „No Account for Team …".
- **Kein roher `xcodebuild`**: Die „Build Rust Code"-Phase spricht per
  WebSocket mit dem Tauri-CLI-Elternprozess. Immer `npx tauri ios build`
  bzw. `ios dev` verwenden, sonst „Connection refused".
- **`ENABLE_USER_SCRIPT_SANDBOXING` muss `NO` bleiben** (project.pbxproj).
  Xcodes „Update to recommended settings" schaltet es ein → die
  Rust-Phase scheitert mit „Operation not permitted".
- **Gerät gesperrt**: `devicectl … launch` schlägt fehl, solange das
  iPhone gesperrt ist — App einfach am Gerät öffnen.
- **Freier Apple-Account (Personal Team)**: Provisioning-Profile gelten
  **7 Tage**, danach startet die App nicht mehr → neu bauen und
  installieren (die zwei Kommandos oben). Außerdem kein APNs → keine
  Push-Benachrichtigungen. Beides löst das bezahlte Apple Developer
  Program (99 €/Jahr); der Push-Plan (APNs + Sygnal) ist vorbereitet.
- **Scroll-Lock**: `src-tauri/gen/apple/Sources/app/main.mm` legt die
  native WKWebView-Scrollview still — sonst lässt sich das Fenster bei
  offener Tastatur aus dem Bild ziehen. Bei einem `tauri ios init`
  von Grund auf ginge diese Änderung verloren (Datei ist committet).

## Server-Deployment (Docker + NetBird)

Website, Docs, Web-App und Nutzungsstatistik laufen als Docker-Container
(`docker-compose.yml` im Repo-Root):

| Container   | Port (Standard) | Inhalt                                                  |
| ----------- | --------------- | -------------------------------------------------------- |
| `web`       | `8480`          | `website/` — Landing Page + `/docs/`-Handbuch (Bind-Mount, `git pull` genügt) |
| `app`       | `8481`          | die Web-App — wird im `Dockerfile` aus `src/` gebaut (Node nur im Build-Container) |
| `plausible` | `8482`          | Analytics-Dashboard (Plausible Community Edition, + zwei DB-Container ohne eigenen Port) |

Auf dem Server (braucht nur git, Docker und den NetBird-Client):

```sh
git clone https://git.hoerder.cloud/HDR/raute-chat.git && cd raute-chat
./deploy.sh
```

`deploy.sh` zieht das Repo, baut die Container und bindet beide Ports an
die **NetBird-IP** des Servers — damit sind Website und App genau für die
Peers im NetBird-Netz erreichbar (`http://<netbird-ip>:8480` bzw. `:8481`).
Eine eigene NetBird-*Route* ist dafür nicht nötig: Routen dienen dem
Erreichen ganzer fremder Subnetze, die Peer-IP selbst ist im Mesh direkt
routbar. **Wer** zugreifen darf, steuern die Access-Policies im
NetBird-Dashboard (Gruppe des Servers ↔ Gruppe der Client-Geräte); über
NetBird-DNS ist der Server auch als `http://<peer-name>.netbird.selfhosted`
erreichbar.

- **Update einspielen:** einfach wieder `./deploy.sh` (macht `git pull`,
  Rebuild, Neustart, Health-Check).
- **Bind-Adresse erzwingen:** `./deploy.sh -b 127.0.0.1` (nur lokal, z.B.
  hinter einem Reverse-Proxy für die öffentlichen Domains) oder `-b 0.0.0.0`
  (alle Interfaces — dann selbst per Firewall absichern). Der Wert landet
  in `.env` (gitignored), Ports dort über `WEB_PORT`/`APP_PORT` änderbar.
- **Nach einem Server-Reboot** starten die Container automatisch
  (`restart: unless-stopped`); kommt NetBird später hoch als Docker,
  schlagen die ersten Bind-Versuche fehl und Docker wiederholt sie,
  bis die NetBird-IP da ist.

Die App wird **ohne `config.json`** ausgeliefert — Besucher bekommen die
leere Login-Maske und melden sich mit `user:server` an (der Homeserver
braucht offene CORS-Header, Synapse-Standard). Fehlt die Datei, liefert
nginx bewusst 404 statt des SPA-Fallbacks. Vorkonfigurierte Verteilung
(mit Zugangsdaten) bleibt Sache von `scripts/install.sh`.

Die Web-App ist eine **PWA**: über HTTPS ausgeliefert ist sie am Handy
("Zum Home-Bildschirm") und im Desktop-Browser installierbar — eigenes
Icon, Standalone-Fenster. Der Service Worker (`public/sw.js`) cached
bewusst konservativ: `index.html`/`config.json` network-first (Updates
kommen sofort an), nur die content-gehashten `/assets/` cache-first.
In den Tauri-Apps wird er gar nicht erst registriert. Fürs Installieren
der PWA aus dem NetBird-Netz heraus gilt: HTTP ohne TLS reicht Browsern
dafür nicht — entweder später hinter einen TLS-Reverse-Proxy hängen oder
die App im Browser nutzen.

## Analytics (Plausible) — wer nutzt die App, und Cookies

**Kurzfassung: nirgends im Projekt wird ein Cookie gesetzt — weder von
Raute Chat selbst noch von der Analytics-Lösung. Kein Cookie-Banner
nötig**, weder auf der Website noch in der App. Im Detail:

- Der Client (`src/matrix.ts`, `src/settings.ts`) speichert Session,
  Einstellungen und den Sync-Cache ausschließlich in `localStorage` und
  `IndexedDB` — Matrix-Auth läuft über einen Access-Token im Request-
  Header, nicht über Cookies. Das war schon vor diesem Feature so.
- [Plausible](https://plausible.io) (self-hosted, Community Edition)
  zählt Besuche/App-Starts **ohne Cookies und ohne persistente IDs**:
  eindeutige Besucher werden über einen täglich rotierenden Hash aus
  IP + User-Agent + Domain erkannt, der nirgends gespeichert wird.
  Genau deshalb gilt Plausible verbreitet als ohne Einwilligungsbanner
  nutzbar (DSGVO/ePrivacy/TTDSG) — es ist aber kein Rechtsrat, im
  Zweifel selbst/anwaltlich prüfen, gerade weil andere Personen (nicht
  nur du) die App nutzen.
- Erfasst wird nur: Seitenaufruf/App-Start, referrer, grobes
  Land/Browser/OS (aus User-Agent/IP abgeleitet, IP selbst wird nicht
  gespeichert) — keine Klarnamen, keine Matrix-IDs, keine Rauminhalte.
- **Opt-out** für einzelne Nutzer: in der Browser-Konsole
  `localStorage.plausible_ignore = "true"` setzen (vom Tracker-Skript
  selbst respektiert, siehe `src/analytics.ts`).
- Läuft **nur im Web-Build**, same-origin über die nginx-Configs von
  `web`/`app` proxied (`/js/script.js`, `/api/event`) — Besucher sehen
  nie einen zweiten Host. Die Tauri-Apps (Mac/iPhone) tracken nicht.
- `localhost`/`127.0.0.1` trackt der Tracker selbst nie (eingebauter
  Schutz gegen versehentliches Zählen von Entwicklung/Tests).

**Einmalige Ersteinrichtung** nach dem ersten `./deploy.sh`:

1. `http://<bind-ip>:8482/` öffnen → landet auf `/register` (erste
   Registrierung ist trotz `DISABLE_REGISTRATION=invite_only` immer
   erlaubt, danach ohne konfigurierten Mailversand faktisch dicht).
2. Admin-Account anlegen.
3. Zwei Sites registrieren, **Domain-Feld exakt so**:
   - `raute.chat` (Website + `/docs/`)
   - `app.raute.chat` (Web-App)

   Diese Strings müssen nicht real per DNS existieren — der Tracker
   sendet sie als freies Label (`data-domain` im `<script>`-Tag), keine
   Domain-Validierung. Bewusst so gewählt, dass es unverändert
   weiterläuft, falls `raute.chat`/`app.raute.chat` später per
   Reverse-Proxy + echtem DNS live gehen (s.o., PWA/TLS-Hinweis).
4. Optional in `.env`: `PLAUSIBLE_DISABLE_REGISTRATION=true`, danach
   `./deploy.sh` erneut — sperrt Neuregistrierungen endgültig.

Secrets (`PLAUSIBLE_SECRET_KEY_BASE`, `PLAUSIBLE_DB_PASSWORD`) erzeugt
`deploy.sh` beim ersten Lauf automatisch in `.env` und lässt sie danach
unangetastet (ein Wechsel würde alle Logins/Sessions im Dashboard
invalidieren). `ANALYTICS_PORT` ist wie `WEB_PORT`/`APP_PORT` in `.env`
überschreibbar.

## Impressum & security.txt

- **`website/impressum/index.html`** — Gerüst nach § 5 DDG steht
  (Haftungsausschluss, Kontakt-E-Mail `kontakt@raute.chat`), aber Name
  und ladungsfähige Anschrift sind noch `[Platzhalter]` (deutlich als
  solche markiert, Seite steht bis dahin auf `noindex`). **Vor dem
  öffentlichen Go-live ausfüllen**, dann laut Kommentaren im Quelltext
  `noindex` und den Warnbanner entfernen. Verlinkt aus dem Footer von
  `website/index.html` und `website/docs/index.html`.
- **`website/.well-known/security.txt`** (RFC 9116) — fertig,
  `Contact: mailto:kontakt@raute.chat`, `Expires` jährlich erneuern.
  `/security.txt` (Alt-Pfad) leitet per nginx dorthin um.
- `kontakt@raute.chat` muss real existieren (Weiterleitung reicht) —
  bislang nur als Adresse in beiden Dateien hinterlegt, noch keine
  Mailbox/DNS-Eintrag dafür eingerichtet.

## Update-Hinweis in der App

Die Web-App zeigt in der Statusleiste `-!- update available (vX.Y.Z) —
[reload]`, sobald der Server eine neuere Version ausliefert als die
gerade laufende Sitzung geladen hat (Vergleich gegen `version.json`,
das `vite build` bei jedem Build mit der aktuellen `package.json`-
Version neu schreibt — Mechanismus: `src/update.ts`, gepollt beim
Start, danach alle 20 Minuten und beim Zurückkehren in den Tab). Sinnvoll,
weil Chat-Sitzungen oft tagelang offen bleiben, ohne dass ein `git pull`
auf dem Server bemerkt würde. Nur im Web-Build aktiv — die Tauri-Apps
haben ohnehin keinen Auto-Updater (s.u.), ein Reload dort würde keine
neue Version holen.

## Updates einspielen

Der Client hat keinen Auto-Updater. Nach Änderungen:

- **Server (Web + Website/Docs + Analytics)**: auf dem Server
  `./deploy.sh` — zieht git, baut die Container neu und prüft die
  Erreichbarkeit. Nutzer mit offener Sitzung sehen den Update-Hinweis
  oben binnen 20 Minuten.
- **Web manuell**: `npm run build`, `dist/` neu ausliefern (config.json bleibt).
- **Mac**: `npx tauri build`, App ersetzen/neu starten (Session bleibt —
  Token und Crypto-Store liegen im WebKit-Datencontainer der App).
- **iPhone**: IPA bauen + `devicectl … install` (Session bleibt ebenfalls).
