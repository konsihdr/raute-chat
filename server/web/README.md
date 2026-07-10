# Web-Hosting (raute.chat + app.raute.chat)

Auf dem Server:

```sh
# 1. Repo holen/aktualisieren (der Bot pusht nach jedem Stand):
git clone https://git.hoerder.cloud/HDR/raute-chat.git && cd raute-chat
# bzw. später: git pull

# 2. Web-App bauen (braucht Node ≥ 20) — oder dist/ vom Mac kopieren:
npm install && npm run build

# 3. Statisches Hosting starten:
cd server/web
ln -sfn ../../website website
ln -sfn ../../dist dist
docker compose up -d
```

Reverse-Proxy (TLS wie gehabt):

| Domain           | Ziel                  |
| ---------------- | --------------------- |
| `raute.chat`     | `127.0.0.1:8480`      |
| `app.raute.chat` | `127.0.0.1:8481`      |

**Update einspielen:** `git pull && npm run build && docker compose restart app`
(die nginx-Config cached gehashte Assets ein Jahr, `index.html`/`sw.js`
nie — Nutzer bekommen neue Versionen beim nächsten Laden).

Ohne Node auf dem Server: auf dem Mac `npm run build`, dann
`rsync -av --delete dist/ server:pfad/zu/raute-chat/dist/`.
