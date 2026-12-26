# Compass online: design

> **On hold 2026-11-19 to 2026-12-02:** the free hosting route didn't work out in time. The focus timer went first instead, laptop-only; see `2026-11-19-focus-sessions-design.md`.

## Changed 2026-12-02 (read this first; it overrides the sections below)
- **Money.** A small monthly cost is now fine. "$0" becomes "no charge beyond the server".
- **Hosting.** A small rented server replaces the free cloud VM. Caddy, systemd, uvicorn on `127.0.0.1:8765`, the firewall and the update script all stay as below.
- **Address.** Any web address that points at the server, in place of the cloud provider's DNS name.
- **Login reuses `server/app/lan.py`** (the home Wi-Fi passcode, built 2026-11-25). That replaces the new scrypt + SQLite-sessions design below: same scrypt hash, signed cookie, and lockout after 5 wrong tries, and setting a new passcode is the "sign out everywhere". Sessions last LAN's 90 days, not 30. Server mode needs three changes to it:
  1. **No loopback pass.** Behind Caddy every request comes from 127.0.0.1, so in server mode `LanAuthMiddleware` must not let loopback through. Every client signs in.
  2. **Real client address for the lockout.** Read `X-Forwarded-For` only when the request comes from loopback (Caddy). Otherwise one attacker's wrong tries would pause everyone, the user included.
  3. **Secure cookie.** Add `secure=True` to the cookie in server mode.
  The host check accepts the configured public host in place of `127.0.0.1`, as planned.
- **Backups.** The host's daily backup and a copy of the nightly backups pulled to the laptop are added to the nightly timer and Export.
- **User must do.** Steps 0-1 below are replaced by setting up the server. Steps 2-3 stay.

2026-11-17. Project 1 of 4 replacing TickTick: (1) online, (2) task list, (3) focus timer, (4) phone app.

## Why
Run focus sessions and log sleep on the phone while out, with the laptop off. Must cost $0 at first; paying later is acceptable.

## Done when
- Compass is on one HTTPS address, usable from laptop and phone with the laptop off.
- One password; each device stays signed in 30 days.
- All existing data moved over, nothing lost.
- Open pages refresh every 5 minutes, so changes show on the other device.
- Nightly automatic backup; Export in Settings still works.
- $0, and nothing can ever charge the user.

**Not in this project:** phone layouts, offline use and the offline queue (projects 3-4), tasks, timer, multiple users, password reset by email.
**Must never happen:** a surprise charge; data reachable without the password; data loss; the password or its hash in git (the repo is public).

## Approaches
1. Every device runs Compass, Cloudflare free plan as sync mailbox: free forever, but by far the most work (merging, Python in the phone browser). Not chosen.
2. A managed app platform: simple, but SQLite becomes Postgres. Not chosen.
3. **One always-on Linux VM running Compass as it is (chosen):** SQLite and code unchanged; cost is looking after a small server.

## Design
**Hosting.** One small Ubuntu LTS VM, reached by a web address that points at it. Caddy in front for automatic HTTPS; uvicorn stays on `127.0.0.1:8765`. Firewall opens 443, 80 (certificate and redirect) and 22 (SSH key only). Compass runs as a systemd service under its own user. Code arrives by `git clone`; one update script does `git pull` and a restart.

**Server mode.** A config file on the VM (outside the repo) turns it on and names the public host. Then `security.py` accepts that host instead of `127.0.0.1`, keeping the Origin and JSON checks. Server mode refuses to start without a password set. Local mode (`start.py`, tests) is unchanged: `127.0.0.1`, no login.

**Login.** One password, set on the VM with a command that stores a `hashlib.scrypt` hash (salted) in a file readable only by the service user. `POST /api/login` sets a session cookie (random, HttpOnly, Secure, SameSite=Strict); a session lasts 30 days from the device's last use, renewed at most once a day (builder's call: a fixed 30 days would ask for the password mid-use on the phone); sessions are stored in SQLite so Settings can offer "Sign out everywhere". All `/api` routes except login and `/health` answer 401 without a session; the page then shows a sign-in screen. 5 wrong passwords in 15 minutes from one address gives 429 until the window passes. Static files stay public (no data in them).

**Moving data.** Export on the laptop, Import on the server, compare Home and one module page. After that the laptop uses the online address too; the server is the only live copy. The laptop's `compass.db` is kept untouched as a fallback, and local mode (`start.py`) is for development only, so nothing is ever Imported twice (Import replaces everything). `start.py` prints a one-line reminder of this.

**Backups.** Nightly systemd timer copies the database with SQLite's backup API, keeping 14. Off-server copy is the user's Export; Settings shows the date of the last export as a weekly reminder.

**5-minute refresh.** One copy of the data, so devices just re-fetch: every 5 minutes while visible and on returning to the tab, without moving focus or wiping typed input.

**Keeping the cost down.** One VM, the smallest size and the default disk, no other paid services.

**Docs.** The v1 design (`2026-10-21-compass-v1-design.md`): new decision note; local-only constraints become "local mode binds 127.0.0.1; server mode only via HTTPS on its host, after login"; the "TickTick is a data source, not rebuilt" decision is replaced. Reword `docs/product-spec.md` line 91 and the welcome line in `web/index.html` ("Everything stays on this laptop...") for server mode. README gets a "Running Compass online" section; QA checklist gets server-mode lines.

## User must do
0. Sign up with a hosting provider (if it fails, revisit the approaches).
1. Sign in once on the laptop. Each setup step is explained in plain words before it runs, and the steps are saved as a script so they can be repeated.
2. Type the password into the set-password command themselves.
3. Export on the laptop, Import on the server.

## Left to the builder
Deploy file layout, config format, sign-in screen look (current dark style), session and attempt tables (schema bump, old databases still load), and tests (login, 401, lockout, host check, no-password refusal, refresh not clobbering input). Existing 482 Python and 63 JS tests keep passing.
