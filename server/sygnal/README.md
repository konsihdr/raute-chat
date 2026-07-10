# Sygnal-Setup (iOS-Push für Raute Chat)

Einmalig auf dem Server (neben Synapse):

1. **APNs-Key erzeugen**: developer.apple.com → Certificates, Identifiers
   & Profiles → **Keys** → „+" → Namen vergeben, „Apple Push Notifications
   service (APNs)" anhaken → **.p8 herunterladen** (geht nur einmal!) und
   die **Key-ID** notieren.
2. Diesen Ordner auf den Server kopieren, die .p8 als `apns_key.p8`
   daneben legen, in `sygnal.yaml` die `KEY_ID` eintragen.
3. `docker compose up -d`

   **Achtung, Docker-Falle:** `sygnal.yaml` und `apns_key.p8` müssen
   **vor** dem ersten `up` als Dateien neben der docker-compose.yml
   liegen. Fehlt eine, legt Docker ein gleichnamiges **Verzeichnis**
   an → `IsADirectoryError`. Dann: `docker compose down`,
   `rm -rf sygnal.yaml apns_key.p8` (die fälschlich angelegten
   Verzeichnisse), echte Dateien hinlegen, erneut `up -d`.
4. Reverse-Proxy: `push.raute.chat` → `127.0.0.1:5000` (nur HTTPS;
   gebraucht wird ausschließlich `POST /_matrix/push/v1/notify`).
   DNS-Eintrag für push.raute.chat nicht vergessen.
5. Test: `curl https://push.raute.chat/health` → `200 OK`.

Danach ist nichts weiter zu tun: Die App registriert ihren Pusher
bereits bei Synapse (Gateway-URL ist einkompiliert), Synapse ruft Sygnal,
Sygnal ruft Apple.

**Wichtig:** Dev-Builds (per Kabel installiert) bekommen Sandbox-Tokens,
TestFlight-/Store-Builds Production-Tokens. Zum Testen der Pushes daher
den **TestFlight-Build** aufs iPhone nehmen. Ohne Notification-Extension
zeigt der Push generisch „Raute Chat — Neue Nachricht" (E2EE-Inhalte kann
nur die App entschlüsseln).
