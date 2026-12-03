#!/bin/sh
# Capture the three dashboard screenshots (board, detail, filtered) with headless Chrome at 1440x900.
# Usage: tools/shoot.sh <path to snapshot.json>
set -eu
cd "$(dirname "$0")/.."
SNAP="${1:-/input/snapshot.json}"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
TMP="$(mktemp -d)"
mkdir -p "$TMP/out/dashboard"
# data.js is written before the screenshot check, so this run may stop at "hand in 3": that is fine here.
MAKEFUN_OUTPUT_DIR="$TMP/out" node main.ts --input "$SNAP" >/dev/null 2>&1 || true
cp dashboard/* "$TMP/out/dashboard/"
URL="file://$TMP/out/dashboard/index.html"
shot() {
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --window-size=1440,900 --force-device-scale-factor=1 \
    --virtual-time-budget=3000 --user-data-dir="$TMP/profile" --screenshot="screenshots/$1.png" "$URL$2" 2>/dev/null
}
shot 1-board '#/board'
shot 2-detail '#/p/steakhouse-financial'
shot 3-filtered '#/board?wl=below&grow=1&tier=independent&sort=net&dir=desc'
shot 4-model '#/model'
rm -rf "$TMP"
ls -l screenshots
