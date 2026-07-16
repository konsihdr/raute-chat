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

## Server-Deployment (Docker + NetBird)

Website, Docs und Web-App laufen als Docker-Container
(`docker-compose.yml` im Repo-Root):

| Container   | Port (Standard) | Inhalt                                                  |
| ----------- | --------------- | -------------------------------------------------------- |
| `web`       | `8480`          | `website/` — Landing Page + `/docs/`-Handbuch (Bind-Mount, `git pull` genügt) |
| `app`       | `8481`          | die Web-App — wird im `Dockerfile` aus `src/` gebaut (Node nur im Build-Container) |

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
Fürs Installieren
der PWA aus dem NetBird-Netz heraus gilt: HTTP ohne TLS reicht Browsern
dafür nicht — entweder später hinter einen TLS-Reverse-Proxy hängen oder
die App im Browser nutzen.

## Cookies & Tracking

**Es werden keine Cookies gesetzt — weder von der Website noch von der
App — und aktuell gibt es keine Nutzungsstatistik/kein Tracking. Kein
Cookie-Banner nötig.**

- Der Client (`src/matrix.ts`, `src/settings.ts`) speichert Session,
  Einstellungen und den Sync-Cache ausschließlich in `localStorage` und
  `IndexedDB`; damit der Login über Browser-Neustarts erhalten bleibt,
  fordert er zusätzlich persistenten Speicher an
  (`navigator.storage.persist()` — funktionaler First-Party-Speicher,
  kein Cookie). Matrix-Auth läuft über einen Access-Token im Request-
  Header, nicht über Cookies.
- Eine self-hosted Nutzungsstatistik (früher Plausible, in diesem Repo)
  wird als **eigenes Projekt** umgesetzt und ist nicht mehr Teil von
  Raute Chat.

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
auf dem Server bemerkt würde.

## Updates einspielen

Der Client hat keinen Auto-Updater. Nach Änderungen:

- **Server (Web + Website/Docs)**: auf dem Server
  `./deploy.sh` — zieht git, baut die Container neu und prüft die
  Erreichbarkeit. Nutzer mit offener Sitzung sehen den Update-Hinweis
  oben binnen 20 Minuten.
- **Web manuell**: `npm run build`, `dist/` neu ausliefern (config.json bleibt).
