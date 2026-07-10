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
./scripts/install.sh -s https://matrix.example.org -u @alice:example.org -o ~/matrixclient
# oder remote per curl — siehe ./scripts/install.sh --help
python3 -m http.server -d ~/matrixclient 8080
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

## Web-Hosting (raute.chat)

Zwei statische Hosts, kein Server-Code:

| Domain             | Inhalt                                                    |
| ------------------ | --------------------------------------------------------- |
| `raute.chat`       | der Ordner `website/` (Landing Page + `/docs/`-Handbuch)  |
| `app.raute.chat`   | der Build-Output `dist/` (`npm run build`)                |

Für `app.raute.chat` ohne `config.json` deployen — Besucher bekommen die
leere Login-Maske und melden sich mit `user:server` an. Der Homeserver
braucht offene CORS-Header (Synapse-Standard).

Die Web-App ist eine **PWA**: über HTTPS ausgeliefert ist sie am Handy
("Zum Home-Bildschirm") und im Desktop-Browser installierbar — eigenes
Icon, Standalone-Fenster. Der Service Worker (`public/sw.js`) cached
bewusst konservativ: `index.html`/`config.json` network-first (Updates
kommen sofort an), nur die content-gehashten `/assets/` cache-first.
In den Tauri-Apps wird er gar nicht erst registriert.

## Updates einspielen

Der Client hat keinen Auto-Updater. Nach Änderungen:

- **Web**: `npm run build`, `dist/` neu ausliefern (config.json bleibt).
- **Mac**: `npx tauri build`, App ersetzen/neu starten (Session bleibt —
  Token und Crypto-Store liegen im WebKit-Datencontainer der App).
- **iPhone**: IPA bauen + `devicectl … install` (Session bleibt ebenfalls).
