# Compass online

Compass on your own server, for your phone and laptop. You sign in with one password; there is no username, because each Compass belongs to one person. A device stays signed in for 90 days. Compass itself listens on `127.0.0.1:8765` only; Caddy in front gives it HTTPS. The files are in `tools/deploy/`.

You need a server with Caddy, git, curl, Python 3.12 or newer and `python3-venv`, and a web address (an A record) pointing at it. `ss -ltn | grep 8765` should print nothing.

## First install, on the server

```bash
sudo useradd --system --home /srv/apps/compass --shell /usr/sbin/nologin compass
sudo mkdir -p /srv/apps/compass
sudo git clone https://github.com/saidn-dev/Compass.git /srv/apps/compass/code
sudo install -d -o compass -g compass -m 700 /srv/apps/compass/data
sudo python3 -m venv /srv/apps/compass/venv
sudo /srv/apps/compass/venv/bin/pip install -r /srv/apps/compass/code/server/requirements.txt

cd /srv/apps/compass/code/tools/deploy
sudo install -m 644 compass.env.example /srv/apps/compass/compass.env
sudo nano /srv/apps/compass/compass.env          # your address and time zone
sudo install -m 644 compass.service compass-backup.service compass-backup.timer /etc/systemd/system/
```

Set the password (12 characters or more; Compass won't start online without it):

```bash
cd /srv/apps/compass/code/server
sudo -u compass /srv/apps/compass/venv/bin/python -m app.admin set-passcode /srv/apps/compass/data/compass-lan.json
```

Start it, then add `Caddyfile.compass`, with your address, to the server's Caddyfile:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now compass compass-backup.timer
sudo caddy validate --config /etc/caddy/Caddyfile && sudo systemctl reload caddy
```

## Move your data, once

On the laptop: **Settings → Export**. Open the new address and sign in. A new Compass starts with the setup screens: pick any area and skip the rest, because your import replaces it. Then **Settings → Import**. Import replaces everything there, so do it only this once, and from then on use only the online Compass. The AI key is never in an export: add it again online, in **Settings → AI**. Gemini's free plan may refuse a server in the EEA, Switzerland or the UK, and Google doesn't allow it there.

## On your phone, as an app

Open the address and sign in. Android (Chrome): menu → **Add to Home screen** → **Install**. iPhone (Safari): Share → **Add to Home Screen**. It opens full screen with its own icon, and updates by itself. It needs a connection. On Android there is also [an app](android.md), whose reminders ring while Compass is closed.

## Later

- **Update:** `sudo bash /srv/apps/compass/code/tools/deploy/update.sh`. It backs up, fetches `main`, restarts, and goes back to the old version if the new one doesn't start.
- **New password:** the `set-passcode` command above, then `sudo systemctl restart compass`. Every device is signed out.
- **Backups:** every night in `/srv/apps/compass/data/backups`, the newest 14. They are on the same server, so also keep an Export now and then.
- **Restore:** `sudo systemctl stop compass`, `sudo install -o compass -g compass -m 600 <backup> /srv/apps/compass/data/compass.db`, `sudo systemctl start compass`.
