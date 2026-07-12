#!/usr/bin/env bash
#
# Deployment von Raute Chat auf dem eigenen Server.
#
# Baut/aktualisiert die beiden Container (web = Landing Page + Docs,
# app = Web-App) und bindet sie an die NetBird-IP des Servers — damit
# sind sie genau für die Peers im NetBird-Netz erreichbar. Eine eigene
# NetBird-Route braucht es dafür nicht: die Peer-IP ist im Mesh direkt
# routbar; WER zugreifen darf, regeln die Access-Policies im
# NetBird-Dashboard.
#
# Workflow auf dem Server:
#   git clone https://git.hoerder.cloud/HDR/raute-chat.git && cd raute-chat
#   ./deploy.sh
# Updates später: einfach wieder ./deploy.sh (zieht git, baut neu).
#
# Optionen:
#   -n, --no-pull    kein git pull vor dem Build
#   -b, --bind IP    Bind-Adresse erzwingen (statt NetBird-Erkennung),
#                    z.B. 127.0.0.1 für Reverse-Proxy oder 0.0.0.0
#   -h, --help       diese Hilfe
#
set -euo pipefail

usage() {
  awk 'NR > 1 && !/^#/ { exit } NR > 1 { sub(/^# ?/, ""); print }' "${BASH_SOURCE[0]}" 2>/dev/null || true
}

# --- NetBird-IP des Servers ermitteln -------------------------------------
# 1. netbird status (Zeile "NetBird IP: 100.x.y.z/16")
# 2. Fallback: IP des WireGuard-Interfaces wt0
# leer = kein NetBird gefunden
netbird_ip() {
  if command -v netbird >/dev/null 2>&1; then
    local ip
    ip="$(netbird status 2>/dev/null | awk -F': *' '/NetBird IP/ {print $2}' | cut -d/ -f1)"
    [[ -n "$ip" ]] && { echo "$ip"; return; }
  fi
  if command -v ip >/dev/null 2>&1; then
    ip -4 -o addr show dev wt0 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -1
  fi
}

# BIND_IP idempotent in .env setzen, andere Einträge bleiben erhalten
write_env() {
  local bind="$1"
  touch .env
  if grep -q '^BIND_IP=' .env; then
    sed -i.bak "s|^BIND_IP=.*|BIND_IP=$bind|" .env && rm -f .env.bak
  else
    echo "BIND_IP=$bind" >>.env
  fi
}

main() {
  local no_pull=false bind_override=""
  while [[ $# -gt 0 ]]; do
    case "$1" in
      -n|--no-pull) no_pull=true; shift ;;
      -b|--bind)    bind_override="$2"; shift 2 ;;
      -h|--help)    usage; exit 0 ;;
      *) echo "Unbekannte Option: $1" >&2; usage; exit 1 ;;
    esac
  done

  cd "$(dirname "${BASH_SOURCE[0]}")"

  command -v docker >/dev/null 2>&1 || { echo "Fehler: docker fehlt (https://docs.docker.com/engine/install/)." >&2; exit 1; }
  docker compose version >/dev/null 2>&1 || { echo "Fehler: docker compose (v2-Plugin) fehlt." >&2; exit 1; }

  if [[ "$no_pull" == false ]] && git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    echo "==> git pull"
    git pull --ff-only || echo "WARNUNG: git pull fehlgeschlagen — deploye den lokalen Stand." >&2
  fi

  # --- Bind-Adresse bestimmen ---------------------------------------------
  local bind="$bind_override"
  if [[ -z "$bind" ]]; then
    bind="$(netbird_ip || true)"
    if [[ -n "$bind" ]]; then
      echo "==> NetBird-IP erkannt: $bind"
    else
      bind="127.0.0.1"
      echo "WARNUNG: kein NetBird gefunden (weder CLI noch wt0-Interface)." >&2
      echo "         Binde an 127.0.0.1 — erreichbar nur lokal bzw. über einen Reverse-Proxy." >&2
      echo "         NetBird installieren: https://docs.netbird.io/how-to/getting-started" >&2
    fi
  fi
  write_env "$bind"

  echo "==> Baue und starte Container (bind: $bind)"
  docker compose up -d --build --remove-orphans

  # --- Erreichbarkeit prüfen ------------------------------------------------
  # Bei 0.0.0.0 gegen localhost testen, sonst gegen die Bind-IP selbst
  local check_host="$bind"
  [[ "$bind" == "0.0.0.0" ]] && check_host="127.0.0.1"
  local web_port app_port ok=true
  web_port="$(grep -s '^WEB_PORT=' .env | cut -d= -f2)"; web_port="${web_port:-8480}"
  app_port="$(grep -s '^APP_PORT=' .env | cut -d= -f2)"; app_port="${app_port:-8481}"
  for svc in "web:$web_port" "app:$app_port"; do
    local name="${svc%%:*}" port="${svc##*:}"
    if curl -fsS -o /dev/null --max-time 10 --retry 3 --retry-delay 2 "http://$check_host:$port/"; then
      echo "    ✔ $name antwortet auf http://$check_host:$port/"
    else
      ok=false
      echo "    ✘ $name antwortet NICHT auf http://$check_host:$port/ — docker compose logs $name" >&2
    fi
  done
  [[ "$ok" == true ]] || exit 1

  echo
  echo "==> Fertig. Freigabe im NetBird-Netz:"
  echo "      Website + Docs:  http://$bind:$web_port/   (Docs: /docs/)"
  echo "      Web-App:         http://$bind:$app_port/"
  echo
  echo "    Wer zugreifen darf, steuern die Access-Policies im NetBird-Dashboard"
  echo "    (Peer-Gruppe dieses Servers → Gruppe der Nutzer-Geräte, TCP $web_port/$app_port)."
  echo "    Hübsche Namen statt der IP: NetBird-DNS nutzt den Peer-Namen, z.B."
  echo "    http://<peer-name>.netbird.selfhosted:$app_port/ — siehe Dashboard → DNS."
}

main "$@"
