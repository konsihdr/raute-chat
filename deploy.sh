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
    # "|| true": ein Fehler von `netbird status` (z.B. Daemon kurz nicht
    # bereit) darf unter `set -e` nicht die Funktion abbrechen — sonst
    # würde der wt0-Fallback unten nie versucht.
    ip="$(netbird status 2>/dev/null | awk -F': *' '/NetBird IP/ {print $2}' | cut -d/ -f1 || true)"
    [[ -n "$ip" ]] && { echo "$ip"; return; }
  fi
  if command -v ip >/dev/null 2>&1; then
    ip -4 -o addr show dev wt0 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -1 || true
  fi
}

# Variable idempotent in .env überschreiben/setzen (für Werte, die sich
# bei jedem Deploy ändern dürfen, z.B. BIND_IP oder abgeleitete URLs)
write_var() {
  local key="$1" value="$2"
  touch .env
  if grep -q "^${key}=" .env; then
    sed -i.bak "s|^${key}=.*|${key}=${value}|" .env && rm -f .env.bak
  else
    echo "${key}=${value}" >>.env
  fi
}

# Secret NUR erzeugen, wenn es noch nicht existiert — einmal gesetzt,
# bleibt es über Redeploys stabil (sonst verliert Plausible bei jedem
# Lauf alle Logins/Sessions, weil SECRET_KEY_BASE sich ändert).
ensure_secret() {
  local key="$1" gen_cmd="$2"
  touch .env
  if ! grep -q "^${key}=" .env; then
    echo "${key}=$(eval "$gen_cmd")" >>.env
  fi
}

# Optionalen Wert aus .env lesen, sonst Default. Das "|| true" ist Pflicht:
# unter `set -e` würde ein grep ohne Treffer (Exit 1) sonst das ganze
# Skript lautlos beenden, sobald das Ergebnis einer Variable zugewiesen wird.
env_var() {
  local key="$1" default="$2" value
  value="$(grep -s "^${key}=" .env | cut -d= -f2 || true)"
  echo "${value:-$default}"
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
  command -v openssl >/dev/null 2>&1 || { echo "Fehler: openssl fehlt (wird für die Analytics-Secrets gebraucht)." >&2; exit 1; }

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
  write_var BIND_IP "$bind"

  # --- Analytics-Secrets & BASE_URL -----------------------------------------
  # SECRET_KEY_BASE/DB-Passwort einmalig erzeugen (Plausible-eigene Vorgabe:
  # `openssl rand -base64 48`); BASE_URL dagegen bei jedem Lauf neu setzen,
  # falls sich Bind-IP oder Port geändert haben (steuert u.a. den CSWSH-
  # Schutz des Live-Dashboards, muss also immer stimmen).
  local analytics_port
  analytics_port="$(env_var ANALYTICS_PORT 8482)"
  ensure_secret PLAUSIBLE_SECRET_KEY_BASE "openssl rand -base64 48"
  ensure_secret PLAUSIBLE_DB_PASSWORD "openssl rand -hex 24"
  write_var PLAUSIBLE_BASE_URL "http://$bind:$analytics_port"

  echo "==> Baue und starte Container (bind: $bind)"
  docker compose up -d --build --remove-orphans

  # --- Erreichbarkeit prüfen ------------------------------------------------
  # Bei 0.0.0.0 gegen localhost testen, sonst gegen die Bind-IP selbst
  local check_host="$bind"
  [[ "$bind" == "0.0.0.0" ]] && check_host="127.0.0.1"
  local web_port app_port ok=true
  web_port="$(env_var WEB_PORT 8480)"
  app_port="$(env_var APP_PORT 8481)"

  # Eigene Retry-Schleife statt curl --retry: dessen --max-time deckelt bei
  # manchen curl-Versionen die GESAMTE Retry-Sequenz statt nur den
  # einzelnen Versuch — ein 90s-Budget schrumpfte damit real auf ~10s.
  check() {
    local name="$1" port="$2" attempts="$3" delay="$4" i=1
    while [[ "$i" -le "$attempts" ]]; do
      if curl -fsS -o /dev/null --max-time 5 "http://$check_host:$port/"; then
        echo "    ✔ $name antwortet auf http://$check_host:$port/"
        return
      fi
      [[ "$i" -lt "$attempts" ]] && sleep "$delay"
      i=$((i + 1))
    done
    ok=false
    echo "    ✘ $name antwortet NICHT auf http://$check_host:$port/ — docker compose logs $name" >&2
  }
  check web "$web_port" 5 2
  check app "$app_port" 5 2
  # Erster Start: Postgres- und ClickHouse-Migrationen brauchen bis zu ~1 min,
  # bevor Plausible überhaupt einen Port öffnet — entsprechend geduldiger.
  check plausible "$analytics_port" 40 3
  [[ "$ok" == true ]] || exit 1

  echo
  echo "==> Fertig. Freigabe im NetBird-Netz:"
  echo "      Website + Docs:  http://$bind:$web_port/   (Docs: /docs/)"
  echo "      Web-App:         http://$bind:$app_port/"
  echo "      Analytics:       http://$bind:$analytics_port/   (Plausible-Dashboard)"
  echo
  echo "    Wer zugreifen darf, steuern die Access-Policies im NetBird-Dashboard"
  echo "    (Peer-Gruppe dieses Servers → Gruppe der Nutzer-Geräte, TCP $web_port/$app_port/$analytics_port)."
  echo "    Hübsche Namen statt der IP: NetBird-DNS nutzt den Peer-Namen, z.B."
  echo "    http://<peer-name>.netbird.selfhosted:$app_port/ — siehe Dashboard → DNS."
  echo
  echo "    Falls noch nicht geschehen: einmal http://$bind:$analytics_port/ öffnen"
  echo "    und den ersten (Admin-)Account anlegen, danach dort zwei Sites"
  echo "    registrieren — Domain-Feld exakt: 'raute.chat' und 'app.raute.chat'"
  echo "    (siehe docs/betrieb.md → Analytics)."
}

main "$@"
