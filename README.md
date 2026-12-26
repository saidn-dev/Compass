# Compass

A private dashboard for your sleep, study and work. It shows how your week is going, places today's study around your fixed hours, times your focus sessions, and names the one thing to do next. It is made for one person and runs on your own computer.

![Compass Home with demo data: a Compass score of 84, today's brief, and scores for Sleep, Study and Work over a view of Rome](docs/images/home.webp)

- **One daily brief:** what is furthest behind, one pattern and one action of 30 minutes or less, worked out by fixed rules.
- **Blanks are fine:** a value you didn't log is a gap, never zero.
- **Plans that adjust:** study hours are spread over the days left, so a missed day is shared among the rest.
- **Your data stays with you:** no account, analytics or online fonts. AI is optional and off until you add your own key.

## Getting started

You need Python 3.12 or newer.

```bash
git clone https://github.com/saidn-dev/Compass.git
cd Compass
python start.py
```

The first run creates `.venv`, installs the packages and opens `http://127.0.0.1:8765/`. A setup of up to six screens asks one question at a time and ends with your first plan.

Press Ctrl+C to stop. `--port 8766` picks another port and `--no-browser` leaves the browser closed.

## What you can do

Pick any of the Sleep, Study and Work modules. You can change the choice later in Settings.

| Page | What it gives you |
|---|---|
| **Home** | Your Compass score, today's brief, today's study plan, a daily check-in, goals, habits and quick notes |
| **Sleep** | Tonight's bedtime, a plan to pay back sleep debt, today's likely energy, what moves your sleep, and a year of nights |
| **Study** | Goals with dates and hours, the topic to review next, grades, and the hours you study best |
| **Work** | Up to three outcomes a week, your hours, clients and projects, and overtime against your schedule |
| **Focus** | A timer and a stopwatch, with breaks, a daily goal, a session log and a stats page |
| **Insights** | This week against the last, a progress report, patterns between sleep, study, work and mood, and streaks you can pause |

- **Spaced review:** rate a topic weak, OK or strong, and Compass brings it back when it is due.
- **Grades:** enter the parts of a course and their weights to see what you need for the grade you want.
- **Clients and projects:** give one an hourly rate and currency, and export a month's timesheet as CSV.
- **Reminders:** while Compass is open, it can tell you when to wind down for bed and when your work day ends.
- **The view of Rome** on Home follows the time of day.
- **Keyboard shortcuts:** press `?` to see them.

Sleep and energy figures are rough guides, not medical advice.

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

## License

[PolyForm Noncommercial 1.0.0](LICENSE). In short, and the license itself is what counts:

- You can run Compass for yourself, change it to suit you, and share your version for free under the same terms.
- You can't sell it, or anything built on it, or use it commercially in any other way.

The fonts and icons keep their own licenses: [fonts](web/fonts/FONTS-LICENSE.txt), [Tabler icons](web/icons/TABLER-LICENSE.txt), [AI company logos](web/icons/ai/README.md).
