# MatrixClient

Ein Matrix-Client mit IRC-Look-and-Feel — gebaut für den Betrieb gegen einen
eigenen [Synapse](https://github.com/element-hq/synapse)-Homeserver, aber mit
jedem Matrix-Server kompatibel.

Kernidee: **vorkonfigurierte Verteilung**. Der Build ist eine statische
Web-App, die ihre Konfiguration zur Laufzeit aus einer `config.json` liest.
Damit lässt sich derselbe Build für einen bestimmten Server *und* einen
bestimmten Nutzer (inkl. Auto-Login) verteilen — per Ordner, Webserver oder
One-Click-Installer. Die JavaScript-Basis (Vite + React + matrix-js-sdk)
hält den Weg zu nativen Apps offen (Tauri/Electron als Wrapper).

## Features (Stand jetzt)

- Login per Passwort, danach Session über Access-Token (localStorage) —
  kein Re-Login bei jedem Seitenaufruf
- Sync über das offizielle `matrix-js-sdk`
- IRC-Oberfläche:
  - Raumliste links (`#alias`, Unread-Badges, Einladungen per Klick annehmen)
  - Nachrichten als Zeilen: `<nick> text`, `* nick action` (/me),
    `-nick- text` (Notices), `--> joined` / `<-- left`, `*** topic …`
  - stabile Nickfarben (Hash der Matrix-ID), Statusleiste im irssi-Blau
- Slash-Kommandos: `/join` `/leave` `/me` `/topic` `/nick` `/shrug` `/help`
  (`//text` schickt einen mit `/` beginnenden Text)
- Lesebestätigungen, Scrollback (ältere Nachrichten nachladen),
  Auto-Scroll nur solange man unten ist
- Anhänge (Bilder/Dateien/Audio/Video) als klickbare Links

## Roadmap

- [ ] **E2EE** über `initRustCrypto()` — das WASM-Modul liegt im Build schon
      als Lazy-Chunk bereit; verschlüsselte Nachrichten werden bis dahin als
      Platzhalterzeile angezeigt
- [ ] Datei-/Bild-Upload, Bild-Inline-Vorschau, authentifizierte Medien
- [ ] Tipp-Anzeigen, Reaktionen, Antworten/Threads, Nachrichten bearbeiten
- [ ] Mitgliederliste (IRC: `/names`), Spaces, Suche
- [ ] Benachrichtigungen (Desktop), Mentions-Hervorhebung
- [ ] Native Apps via Tauri (Mac/Win/Linux), später Mobile
- [ ] VoIP

## Entwicklung

```sh
npm install
npm run dev       # Dev-Server, http://localhost:5173
npm run build     # tsc + Produktions-Build nach dist/
npm run preview   # gebauten Client lokal testen
```

## Vorkonfiguration (`config.json`)

Neben `index.html` des Builds kann eine `config.json` liegen
(Vorlage: [`public/config.sample.json`](public/config.sample.json)):

| Feld            | Bedeutung                                                        |
| --------------- | ---------------------------------------------------------------- |
| `homeserverUrl` | Basis-URL des Homeservers, z. B. `https://matrix.example.org`    |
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
./scripts/install.sh -s https://matrix.example.org -u @alice:example.org -o ~/matrixclient

# remote per curl, ein Befehl pro Nutzer:
curl -fsSL https://raw.githubusercontent.com/<user>/MatrixClient/main/scripts/install.sh \
  | bash -s -- -r https://github.com/<user>/MatrixClient.git \
      -s https://matrix.example.org -u @alice:example.org -p 'geheim'

# danach z. B.:
python3 -m http.server -d ~/matrixclient 8080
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
