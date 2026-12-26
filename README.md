# Compass

A local, single-user life dashboard. You log a few numbers a day (sleep, study, work) and Compass reads your last seven days and tells you what to focus on next. Everything runs on your own computer.

> **Status: v1 done, and v2 stage 1 (the focus timer) and the Focus page built.** Every check in the [QA checklist](docs/qa-checklist.md) has passed except a screen-reader listen-through and a week of real use, which need a person.

## Features

| Feature | What it does |
|---|---|
| **Home** | A score chip per module, the Compass score (0-100) with a headline, today's brief, focus tasks, goals, notes and habits |
| **Module pages** | Sleep, Study and Work each get a page: this week's score on an arc gauge, today's log, the last 7 days and 12 weeks as bars, contributor pills you tap for detail, and the module's goal or schedule. Sleep adds a morning rating, sleep debt, a Nights chart of bed and wake times, and what moves your sleep |
| **Daily brief** | 3-4 rules-based sentences: the area furthest behind (or the one you chose to improve first), one pattern, one action under 30 minutes |
| **Insights** | Weekly review against the week before, patterns from the last 4 weeks, and streaks |
| **Check-in** | Mood (1-5), tags for the day and a rest-day box; rest days lower that week's Study and Work targets |
| **Focus, habits, goals, notes** | Focus tasks, as many as you like (yesterday's unfinished ones offered again), a 7-day habit grid, up to 3 goals, a daily note |
| **Focus timer** | On the Study, Work and Focus pages: 15, 25 or 50 minutes on one of today's tasks, a pomodoro cycle with breaks, and a notification at each change. Session minutes add to that day's hours, and each session can be removed |
| **Focus page** | One place to start the shared Study/Work timer (Timer or Stopwatch), with today and this-week totals by area and a 14-day session log; its stats page has Day/Week/Month views with a focus split ring, the year grid, a level and badges. A daily focus goal, notes on sessions, estimated pomos per task, and break, auto-start and strict-mode options in Settings |
| **Your data** | Export to one JSON file, import it back, or delete everything |

Default targets: Sleep 7.5 h a night, Study 12 h a week, Work 16 h a week. **A blank is a gap, never zero:** a missing value never counts against you. Compass gives no medical or financial advice and makes no AI calls unless you connect one with your own key.

## Privacy

Compass talks only to its own server, with no CDN, online fonts or analytics. The one exception is optional AI: if you add your own key for Gemini, OpenRouter, OpenAI, Claude, Mistral, DeepSeek or Grok, in the setup or in Settings, the text you give an AI feature is sent to that company and to no other by Compass. OpenRouter passes it on to the company running the model. Some companies may keep it, read it or train on it, and the app says which before you agree. The key is kept in your system's password store (on a server without one, in a file only Compass can read), never in backups. By default the server listens on `127.0.0.1` only (see *Phone on the same Wi-Fi* and *Online* for the exceptions), rejects foreign `Host` and `Origin` headers, accepts only JSON writes, and needs an `X-Confirm: delete-all` header to delete your data. Data lives in `compass.db`, which git ignores.

## Getting started

Needs Python 3.12. Node.js 21+ is only needed for the web tests.

```bash
git clone https://github.com/saidn-dev/Compass.git
cd Compass
python start.py
```

The first run creates `.venv` and installs the packages, then opens `http://127.0.0.1:8765/`. Options: `--port 8766`, `--no-browser`. Back up your data with **Settings → Export**.

### Phone on the same Wi-Fi

```bash
python start.py --set-passcode   # once; 6+ characters, stored only as a hash in compass-lan.json
python start.py --lan            # prints the address to open on the phone
```

The laptop never needs the passcode; other devices get a sign-in page and stay signed in for 90 days. Setting a new passcode signs every device out. Five wrong passcodes pause sign-in, longer each time. Only plain IP addresses on the home network are accepted as the address, and the traffic is not encrypted, so use it on your own Wi-Fi only. On the phone, **Add to Home Screen** gives Compass its own icon. If a firewall is on, allow the port from your home network (for ufw: `sudo ufw allow from 192.168.0.0/16 to any port 8765 proto tcp`).

### Online

To use Compass anywhere, with the laptop off, run it on your own server behind HTTPS and a password: see [docs/online.md](docs/online.md).

### Demo data

After the first run, this starts a second copy on port 8770 with a year of made-up data in `demo.db` (your `compass.db` is not touched):

```bash
.venv\Scripts\python.exe tools\demo.py    # Windows
.venv/bin/python tools/demo.py            # macOS / Linux
```

### Tests

```bash
pip install -r server/requirements-dev.txt   # inside .venv
python -m pytest server/tests                # 698 tests
node --test "web/tests/*.test.js"            # 211 tests
```

While the server runs, `http://127.0.0.1:8765/docs` lists every API endpoint and lets you try them.

## Project layout

| Path | Contents |
|---|---|
| `server/app/` | FastAPI server, all rules, SQLite and security (Python) |
| `server/tests/` | pytest suite |
| `web/` | The page: `index.html`, `styles.css`, `js/` (vanilla JS) |
| `web/tests/` | `node:test` tests for the renderers, addresses and the focus timer |
| `tools/demo.py` | Demo data server |
| `tools/importer/` | Java CSV importer, parked until v2 |
| `start.py` | One-command launcher |

## Roadmap

- **v2:** the focus timer (done), then Study page depth (goal steps, plain-words dates) and reminders. After that: TickTick and Google Calendar as data sources, an optional AI assistant, and Movement (steps read from another app, using the parked importer).
- **v3:** points, levels and avatars.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). In short, and the license itself is what counts:

- You can run Compass for yourself, change it to suit you, and share your version for free under the same terms.
- You can't sell it, or anything built on it, or use it commercially in any other way.

The fonts and icons keep their own licenses: [fonts](web/fonts/FONTS-LICENSE.txt), [DSEG7](web/fonts/DSEG-LICENSE.txt), [Tabler icons](web/icons/TABLER-LICENSE.txt), [AI company logos](web/icons/ai/README.md).
