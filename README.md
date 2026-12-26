# Compass

**Your sleep, study and work in one app, with one clear answer to "what should I do next?"**

![Compass Home with demo data: a Compass score of 84, today's brief, and scores for Sleep, Study and Work over a view of Rome](docs/images/home.webp)

A sleep tracker doesn't know you have an exam on Friday. A study planner doesn't know you slept five hours. A work timer doesn't know either. Compass does, because it is all of them in one place.

You log a little each day. Compass gives you one score, one short brief and one next step, and shows how each part of your life moves the others.

## One app instead of six

| Instead of | You get |
|---|---|
| A sleep tracker | Tonight's bedtime, a plan to pay back sleep debt, and what helps or hurts your nights |
| A study planner | Your hours spread up to each deadline, and reshared when you miss a day |
| A revision schedule | The right topic to review next, so it sticks |
| A focus timer | A timer and stopwatch whose minutes count toward your study and work hours by themselves |
| A timesheet | Hours and money per client, with a monthly CSV |
| A habit and mood tracker | Habits, goals and a quick check-in on the same page as everything else |

## Better because it's together

- **Your day plans itself.** Today's study goes around your work hours and fixed times, at the hours you study best.
- **Your nights explain your days.** After a few weeks, Compass can show you things like how much you study after eight hours of sleep, or what late caffeine costs you.
- **Late work gets noticed.** If long evenings go with shorter nights, it says so.
- **You always know the next step.** The daily brief picks one action of 30 minutes or less and shows the reason for it.
- **Missing a day is fine.** A gap stays a gap. It never counts as zero, and streaks can be paused.

Only need part of it? Turn on just the modules you want.

## See it

| Sleep | Study |
|---|---|
| ![The Sleep page: a 24-hour dial, tonight's bedtime, sleep debt and today's likely energy](docs/images/sleep.webp) | ![The Study page: hours this week, a focus timer and the next topic to review](docs/images/study.webp) |
| **Work** | **Focus** |
| ![The Work page: hours against your limit, a focus timer and this week's outcomes](docs/images/work.webp) | ![The Focus page: a 25-minute timer, the daily goal and a record of past sessions](docs/images/focus.webp) |

**Insights** puts the whole week in one picture:

![The Insights page: the week's score and a chart of work and study above sleep, with mood on top](docs/images/insights.webp)

The view of Rome on Home follows the time of day, from night to sunrise to sunset. All pictures here use made-up data.

## Yours, and only yours

- **Private:** no account, no ads and no tracking. Your data stays in one file on your own computer.
- **Free** for personal use, and you can change it to suit you.
- **On your phone too,** over your home Wi-Fi or your own server.
- **AI if you want it:** off until you add your own key. Everything else works without it.

## Getting started

You need Python 3.12 or newer.

```bash
git clone https://github.com/saidn-dev/Compass.git
cd Compass
python start.py
```

The first run creates `.venv`, installs the packages and opens `http://127.0.0.1:8765/`. A setup of up to six screens asks one question at a time and ends with your first plan.

Pick the modules you want; you can change them later in Settings. Press `?` in the app for keyboard shortcuts.

Press Ctrl+C to stop. `--port 8766` picks another port and `--no-browser` leaves the browser closed.

## Optional AI

With your own key, AI fills in the setup from a few sentences about your week and turns a course outline into topics. You check the result before it is saved. Everything else works without it.

You can connect Gemini or OpenRouter (free or paid), OpenAI, Claude, Mistral, DeepSeek or Grok. On paid plans you set the most Compass may spend in a month. Add the key in the setup or in **Settings → AI**, on the computer Compass runs on or on your online Compass, not over home Wi-Fi.

- Nothing is sent without your key and your explicit yes.
- The text you type into an AI feature, with today's date and Compass's instructions, goes only to the company you chose. OpenRouter passes it to the company running the model. Your logs, notes and saved times are not sent.

> [!WARNING]
> Some companies may keep your text, read it or train on it, especially on free plans. The app says which before you agree.

## Privacy and your data

- Your data is saved in `compass.db` in the Compass folder. The page loads nothing from other websites.
- The server listens on `127.0.0.1` only, unless you start it with `--lan` or set it up online.
- An AI key is kept in your system's password store (where there is none, in a file only Compass can read) and is never in a backup.
- Sleep and energy figures are rough guides, not medical advice.
- **Settings → Export** saves your data to one JSON file. **Import** replaces your data with such a file, and **Delete everything** starts over.

## Use it on a second device

These are extras, so that you can reach the same data from your phone and your computer.

### On the same Wi-Fi

```bash
python start.py --set-passcode
python start.py --lan
```

Set the passcode once (6 characters or more). `--lan` prints the address to open on your phone, where you sign in and stay signed in for 90 days. **Add to Home Screen** gives Compass its own icon.

> [!WARNING]
> Home Wi-Fi traffic is not encrypted. Use `--lan` only on a network you trust.

If a firewall is on, allow the port from your home network. With ufw, adjust the address range to match yours:

```bash
sudo ufw allow from 192.168.0.0/16 to any port 8765 proto tcp
```

### On your own server

Run Compass behind HTTPS and a password, then install it from the browser as an app on your phone or computer. It needs a connection; there is no offline mode. See [Compass online](docs/online.md).

### As an Android app

A small app around your own Compass, with reminders that ring while it is closed. You build it yourself: see [The Android app](docs/android.md).

## Development

The server is Python (FastAPI and SQLite). The page is plain HTML, CSS and JavaScript with no build step.

| Path | Contents |
|---|---|
| `server/app/` | API, rules, storage and security |
| `server/tests/` | pytest suite |
| `web/` | The page, its scripts and their tests |
| `tools/deploy/` | Files for running on a server |
| `tools/demo.py` | Demo data server |
| `tools/importer/` | Java CSV importer, parked |
| `start.py` | Launcher |

To try Compass with a year of made-up data, run `python start.py` once, then start the demo on port 8770. It writes `demo.db` and leaves your `compass.db` alone.

```bash
.venv/bin/python tools/demo.py            # macOS / Linux
```

```powershell
.venv\Scripts\python.exe tools\demo.py    # Windows
```

To run the tests, activate `.venv`, then run these (the web tests need Node.js 21 or newer):

```bash
pip install -r server/requirements-dev.txt
python -m pytest server/tests
node --test "web/tests/*.test.js"
```

While Compass is running, `http://127.0.0.1:8765/docs` lists the API endpoints.

Every feature is listed in [Compass features](docs/features.md).

## License

[PolyForm Noncommercial 1.0.0](LICENSE). In short, and the license itself is what counts:

- You can run Compass for yourself, change it to suit you, and share your version for free under the same terms.
- You can't sell it, or anything built on it, or use it commercially in any other way.

The fonts and icons keep their own licenses: [fonts](web/fonts/FONTS-LICENSE.txt), [Tabler icons](web/icons/TABLER-LICENSE.txt), [AI company logos](web/icons/ai/README.md).
