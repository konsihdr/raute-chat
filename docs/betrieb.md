# Raute Chat — Bauen, Deployen, Betreiben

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
läuft aus jedem Ordner, Unterverzeichnis oder Webserver. Ein Backend
braucht sie nicht: der Client spricht direkt mit dem Homeserver, der
dafür die üblichen CORS-Header liefern muss (Synapse-Standard).

## Deployment (Cloudflare Pages)

Das Repo speist **zwei Pages-Projekte**. Beide hängen am selben
GitHub-Repo (`github.com/konsihdr/raute-chat`) und bauen bei jedem Push
auf `main` automatisch neu.

| Projekt          | Build-Kommando  | Output-Verzeichnis | Domain           |
| ---------------- | --------------- | ------------------ | ---------------- |
| `raute-chat-web` | *(leer lassen)* | `website`          | `raute.chat`     |
| `raute-chat-app` | `npm run build` | `dist`             | `app.raute.chat` |

Einrichtung pro Projekt (Cloudflare Dashboard → Workers & Pages →
Create → Pages → Connect to Git):

1. Repo auswählen, Production branch `main`.
2. Build-Kommando und Output-Verzeichnis aus der Tabelle eintragen.
   Beim Website-Projekt bleibt das Build-Kommando **leer** — `website/`
   ist fertiges HTML, es wird nur hochgeladen.
3. Custom Domain zuweisen (Pages-Projekt → Custom domains). Liegt die
   Zone `raute.chat` schon bei Cloudflare, legt Pages den CNAME selbst
   an und stellt das Zertifikat aus.

Node-Version: `.node-version` im Repo-Root pinnt Node 22 für den
App-Build — sonst nimmt Pages seinen (älteren) Default, mit dem Vite 8
und TypeScript 6 nicht bauen.

Weil beide Projekte am selben Repo hängen, baut jeder Push zunächst
beide neu. Wen das stört, setzt pro Projekt *Settings → Build →
Build watch paths*: `website/*` für die Website, alles andere für die App.

Es gibt bewusst **keine `_redirects` mit SPA-Fallback** für die App:
Pages liefert für unbekannte Pfade ohnehin die `index.html` aus, solange
kein `404.html` im Output liegt — und die App macht gar kein
Client-Routing, sie lebt komplett unter `/`.

### Caching-Header

`public/_headers` landet über den Vite-Build in `dist/` und ersetzt die
frühere nginx-Konfiguration:

- `/assets/*` → `max-age=31536000, immutable` (Vite hasht die Dateinamen)
- `/sw.js`, `/version.json`, `/index.html` → `no-cache`, damit Updates
  sofort greifen und der Update-Hinweis nicht an einer alten Kopie klebt
- global `X-Content-Type-Options` und `Referrer-Policy`

Bewusst **ohne CSP**: die App verbindet sich zu einem beliebigen
Homeserver, lädt Medien als `blob:` und führt die Krypto-WASM aus — eine
CSP, die das alles erlaubt, schränkt praktisch nichts mehr ein.

### security.txt

Die Datei liegt als `website/security.txt`, also **ohne**
Punkt-Verzeichnis. `website/_redirects` liefert sie zusätzlich unter dem
von RFC 9116 verlangten Pfad `/.well-known/security.txt` aus (Rewrite mit
Status 200, kein Redirect):

```
/.well-known/security.txt  /security.txt  200
```

Grund: ob Cloudflare Pages Verzeichnisse mit führendem Punkt mit
ausliefert, ist nicht dokumentiert und in der Community umstritten. So
stimmt die kanonische Adresse unabhängig davon. **Nach dem ersten Deploy
einmal prüfen:**

```sh
curl -sI https://raute.chat/.well-known/security.txt   # muss 200 liefern
curl -s  https://raute.chat/security.txt
```

## Cookies & Reichweitenmessung

**Es werden keine Cookies gesetzt — weder von der Website noch von der
App. Kein Cookie-Banner nötig.**

- Der Client (`src/matrix.ts`, `src/settings.ts`) speichert Session,
  Einstellungen und den Sync-Cache ausschließlich in `localStorage` und
  `IndexedDB`; damit der Login über Browser-Neustarts erhalten bleibt,
  fordert er zusätzlich persistenten Speicher an
  (`navigator.storage.persist()` — funktionaler First-Party-Speicher,
  kein Cookie). Matrix-Auth läuft über einen Access-Token im Request-
  Header, nicht über Cookies.
- Reichweitenmessung über **Cloudflare Web Analytics**: im Dashboard pro
  Pages-Projekt unter *Analytics → Web Analytics* aktivieren. Cookielos,
  ohne personenbezogene Daten und ohne seitenübergreifendes Tracking —
  im Repo steht dafür kein Zeilchen Code. Der frühere eigene Collector
  (`stats/collector.py`, Python + SQLite) ist entfallen: Pages hostet nur
  statische Dateien, ein dauerhaft laufender Prozess ist dort nicht
  vorgesehen.

## Impressum & security.txt

- **`website/impressum/index.html`** — Gerüst nach § 5 DDG steht
  (Haftungsausschluss, Kontakt-E-Mail `kontakt@raute.chat`), aber Name
  und ladungsfähige Anschrift sind noch `[Platzhalter]` (deutlich als
  solche markiert, Seite steht bis dahin auf `noindex`). **Vor dem
  öffentlichen Go-live ausfüllen**, dann laut Kommentaren im Quelltext
  `noindex` und den Warnbanner entfernen. Verlinkt aus dem Footer von
  `website/index.html` und `website/docs/index.html`.
- **`website/security.txt`** (RFC 9116) — fertig,
  `Contact: mailto:kontakt@raute.chat`, `Expires` jährlich erneuern.
  Ausgeliefert auch unter `/.well-known/security.txt` (siehe oben).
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
weil Chat-Sitzungen oft tagelang offen bleiben, ohne dass ein Deploy
bemerkt würde.

Damit das funktioniert, **muss `version.json` ungecacht ausgeliefert
werden** — dafür sorgt der `no-cache`-Eintrag in `public/_headers`.

## Updates einspielen

Push auf `main` genügt: Cloudflare Pages baut und veröffentlicht beide
Projekte automatisch. Nutzer mit offener Sitzung sehen den
Update-Hinweis oben binnen 20 Minuten.

Vor dem Push lokal prüfen:

```sh
npm run build     # tsc --noEmit + vite build — muss fehlerfrei durchlaufen
```

Rollback: im Pages-Dashboard unter *Deployments* ein früheres Deployment
auf „Rollback to this deployment" setzen.
