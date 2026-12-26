#!/usr/bin/env bash
# Run on the server: back up, fetch the newest Compass, restart, and go back if it doesn't start.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
app=/srv/apps/compass
. "$app/compass.env"

works() {
  for _ in $(seq 15); do
    curl -fsS -o /dev/null -H "Host: $COMPASS_PUBLIC_HOST" http://127.0.0.1:8765/login.html 2>/dev/null && return 0
    sleep 1
  done
  return 1
}
use() {
  git -C "$app/code" checkout -q --detach "$1" &&
    "$app/venv/bin/pip" install -q --disable-pip-version-check -r "$app/code/server/requirements.txt" &&
    systemctl restart compass && works
}

old=$(git -C "$app/code" rev-parse HEAD)
systemctl start compass-backup
git -C "$app/code" fetch -q origin main
new=$(git -C "$app/code" rev-parse FETCH_HEAD)
if use "$new"; then
  echo "Compass is running ${new:0:7} (it was ${old:0:7})."
else
  echo "The new version didn't start. Going back to ${old:0:7}."
  use "$old" && echo "The old version is running again." || echo "It isn't running. See: journalctl -u compass -n 50"
  exit 1
fi
