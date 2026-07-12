#!/usr/bin/env bash
#
# One-Click-Installer für Raute Chat.
#
# Baut den Client und legt eine config.json mit Homeserver + Zugangsdaten
# daneben — heraus kommt ein fertig vorkonfigurierter Ordner, den ein
# einzelner Nutzer nur noch mit einem Webserver öffnen muss.
#
# Nutzung im geklonten Repo:
#   ./scripts/install.sh -s https://matrix.example.org -u @alice:example.org -o ~/raute-chat
#
# Nutzung remote per curl (für den Ein-Befehl-Install eines Nutzers):
#   curl -fsSL https://git.hoerder.cloud/HDR/raute-chat/raw/branch/main/scripts/install.sh \
#     | bash -s -- -r https://git.hoerder.cloud/HDR/raute-chat.git \
#         -s https://matrix.example.org -u @alice:example.org -p 'geheim'
#
# Optionen:
#   -s, --homeserver URL   Basis-URL des Homeservers (Pflicht)
#   -u, --user ID          Matrix-ID oder Localpart für den Auto-Login
#   -p, --password PW      Passwort (alternativ: Umgebungsvariable MATRIX_PASSWORD
#                          oder interaktive Abfrage)
#   -d, --room RAUM        Raum-Alias/-ID, der nach dem Start ausgewählt wird
#   -o, --out DIR          Zielordner (Standard: ./raute-chat-app)
#   -r, --repo URL         Git-Repo, falls das Skript außerhalb des Repos läuft
#       --no-autologin     Zugangsdaten nur vorbelegen, nicht automatisch einloggen
#   -h, --help             Diese Hilfe
#
set -euo pipefail

HOMESERVER=""
MATRIX_USER=""
MATRIX_PASSWORD="${MATRIX_PASSWORD:-}"
DEFAULT_ROOM=""
OUT="./raute-chat-app"
REPO=""
AUTO_LOGIN=true

usage() {
  # Der Kommentarkopf oben ist zugleich die Hilfe (bis zur ersten Nicht-#-Zeile)
  awk 'NR > 1 && !/^#/ { exit } NR > 1 { sub(/^# ?/, ""); print }' "${BASH_SOURCE[0]}" 2>/dev/null || true
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    -s|--homeserver)  HOMESERVER="$2"; shift 2 ;;
    -u|--user)        MATRIX_USER="$2"; shift 2 ;;
    -p|--password)    MATRIX_PASSWORD="$2"; shift 2 ;;
    -d|--room)        DEFAULT_ROOM="$2"; shift 2 ;;
    -o|--out)         OUT="$2"; shift 2 ;;
    -r|--repo)        REPO="$2"; shift 2 ;;
    --no-autologin)   AUTO_LOGIN=false; shift ;;
    -h|--help)        usage; exit 0 ;;
    *) echo "Unbekannte Option: $1" >&2; usage; exit 1 ;;
  esac
done

if [[ -z "$HOMESERVER" ]]; then
  echo "Fehler: --homeserver fehlt." >&2
  usage
  exit 1
fi

command -v node >/dev/null 2>&1 || { echo "Fehler: node wird benötigt (https://nodejs.org)." >&2; exit 1; }
command -v npm  >/dev/null 2>&1 || { echo "Fehler: npm wird benötigt." >&2; exit 1; }

# Passwort interaktiv abfragen, wenn möglich (landet so nicht in der Shell-History).
# Bei "curl | bash" gibt es kein Terminal auf stdin — dann fragt der Client
# beim ersten Start selbst nach dem Passwort (Felder sind vorbelegt).
if [[ -n "$MATRIX_USER" && -z "$MATRIX_PASSWORD" && "$AUTO_LOGIN" == true && -t 0 ]]; then
  read -r -s -p "Passwort für $MATRIX_USER: " MATRIX_PASSWORD
  echo
fi

# Quellcode finden: liegt das Repo schon hier, nutzen wir es — sonst klonen.
is_repo() { [[ -f "$1/package.json" ]] && grep -q '"name": "raute-chat"' "$1/package.json"; }

SRC=""
CLEANUP=""
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" 2>/dev/null && pwd || true)"
if [[ -n "$SCRIPT_DIR" ]] && is_repo "$SCRIPT_DIR/.."; then
  SRC="$(cd "$SCRIPT_DIR/.." && pwd)"
elif is_repo "$PWD"; then
  SRC="$PWD"
elif [[ -n "$REPO" ]]; then
  command -v git >/dev/null 2>&1 || { echo "Fehler: git wird benötigt, um $REPO zu klonen." >&2; exit 1; }
  SRC="$(mktemp -d)"
  CLEANUP="$SRC"
  echo "==> Klone $REPO"
  git clone --depth 1 --quiet "$REPO" "$SRC"
else
  echo "Fehler: weder im Raute-Chat-Repo, noch wurde --repo angegeben." >&2
  exit 1
fi
trap '[[ -n "$CLEANUP" ]] && rm -rf "$CLEANUP"' EXIT

echo "==> Baue Client aus $SRC"
(
  cd "$SRC"
  if [[ -f package-lock.json ]]; then npm ci --silent; else npm install --silent; fi
  npm run build --silent
)

mkdir -p "$OUT"
cp -R "$SRC/dist/." "$OUT/"

# config.json sicher (korrekt escaped) über node erzeugen
node - "$HOMESERVER" "$MATRIX_USER" "$MATRIX_PASSWORD" "$DEFAULT_ROOM" "$AUTO_LOGIN" > "$OUT/config.json" <<'EOF'
const [hs, user, pw, room, auto] = process.argv.slice(2);
const cfg = { homeserverUrl: hs };
if (user) cfg.userId = user;
if (pw) cfg.password = pw;
if (room) cfg.defaultRoom = room;
cfg.autoLogin = auto === "true" && Boolean(user && pw);
console.log(JSON.stringify(cfg, null, 2));
EOF
chmod 600 "$OUT/config.json"

echo
echo "==> Fertig: $OUT"
echo "    Starten z.B. mit:"
echo "      python3 -m http.server -d '$OUT' 8080     # dann http://localhost:8080"
echo "    oder den Ordner auf einen beliebigen statischen Webserver legen."
if [[ -n "$MATRIX_PASSWORD" ]]; then
  echo
  echo "    ACHTUNG: $OUT/config.json enthält das Passwort im Klartext (chmod 600 gesetzt)."
  echo "    Nur für die persönliche Ein-Nutzer-Verteilung gedacht."
fi
