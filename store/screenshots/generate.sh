#!/usr/bin/env bash
# App-Store-Screenshots aus den Szenen rendern.
# 440×956 CSS-px bei DPR 3 = 1320×2868 (iPhone 6,9", Pflichtformat in ASC).
set -euo pipefail
cd "$(dirname "$0")"

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
OUT="out"
mkdir -p "$OUT"

SCENES=(chat-dark drawer chat-light verify login)

i=1
for scene in "${SCENES[@]}"; do
  "$CHROME" --headless --disable-gpu \
    --user-data-dir="$(mktemp -d)" \
    --window-size=440,956 \
    --force-device-scale-factor=3 \
    --hide-scrollbars \
    --screenshot="$OUT/$(printf '%02d' "$i")-$scene.png" \
    "file://$PWD/scenes.html#$scene" 2>/dev/null
  i=$((i + 1))
done

sips -g pixelWidth -g pixelHeight "$OUT"/*.png | grep -E "file|pixel"
