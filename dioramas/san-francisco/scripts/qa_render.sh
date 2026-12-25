#!/usr/bin/env bash
# Captures 6 deterministic WebGL QA screenshots into sf-diorama/qa_shots/
# Run from your Mac Terminal while `python3 -m http.server 8080` is serving sf-diorama.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"
OUT_DIR="$PROJECT_DIR/qa_shots"
mkdir -p "$OUT_DIR"

CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
if [[ ! -x "$CHROME" ]]; then
  echo "Error: Google Chrome not found at $CHROME"
  exit 1
fi

PORT="${1:-8080}"
SHOTS=("overview" "embarcadero" "market_fidi" "chinatown" "bay_bridge_edge" "slab_corner")

echo "Capturing 6 QA camera views from http://localhost:$PORT into $OUT_DIR ..."
for shot in "${SHOTS[@]}"; do
  URL="http://localhost:${PORT}/?qa=1&shot=${shot}&clean=1"
  OUT_FILE="$OUT_DIR/${shot}.png"
  echo "  -> $shot ($OUT_FILE)"
  "$CHROME" \
    --headless=new \
    --use-gl=angle \
    --use-angle=metal \
    --enable-webgl \
    --ignore-gpu-blocklist \
    --window-size=1440,900 \
    --virtual-time-budget=12000 \
    --screenshot="$OUT_FILE" \
    "$URL" 2>/dev/null
done

echo "Done! Saved 6 screenshots to: $OUT_DIR"
