"""Database layer: the only file that talks to SQLite.

Saves and loads days and settings, exports/imports a full backup, deletes all.
Every query uses ? placeholders, never string formatting.
"""
import json
import sqlite3
import threading
from collections.abc import Callable
from datetime import date, timedelta

from pydantic import ValidationError

from app.areas import AREAS
from app.models import Settings, normalize_day
from app.settings_rules import MAX_MODULES, sync_sleep_target, sync_work_target

AREA_IDS = {a.id for a in AREAS}


def upgrade_settings(raw: object) -> object:
    """Fit settings saved by older versions to today's rules, before validation.

    Spending, fasting and steps were removed and the module limit went from 5 to 3:
    unknown modules and their targets are dropped, then the first 3 modules kept.
    """
    if not isinstance(raw, dict) or not isinstance(raw.get("modules"), list):
        return raw
    modules = [m for m in raw["modules"] if m in AREA_IDS][:MAX_MODULES]
    targets = raw.get("targets")
    if isinstance(targets, list):
        targets = [t for t in targets if isinstance(t, dict) and t.get("area_id") in modules]
    return {**raw, "modules": modules, "targets": targets if targets is not None else []}

SCHEMA_VERSION = 1

_TABLES = """
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS days (date TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK (id = 1), json TEXT NOT NULL);
"""


class Repository:
    def __init__(self, path: str) -> None:
        # One shared connection (needed for ":memory:"), guarded by a lock
        # because FastAPI runs handlers on several threads.
        self._conn = sqlite3.connect(path, check_same_thread=False)
        # Re-entrant, so change_day and change_settings can read and write in one go.
        self._lock = threading.RLock()
        with self._lock, self._conn:
            self._conn.executescript(_TABLES)
            self._conn.execute(
                "INSERT OR IGNORE INTO meta (key, value) VALUES ('schema_version', ?)",
                (str(SCHEMA_VERSION),),
            )

    # --- days ---

    def get_day(self, date_key: str) -> dict:
        with self._lock:
            row = self._conn.execute("SELECT json FROM days WHERE date = ?", (date_key,)).fetchone()
        return self._load_day(row[0] if row else None, date_key)

    def put_day(self, day: dict) -> None:
        clean = normalize_day(day, day["date"])
        with self._lock, self._conn:
            self._conn.execute(
                "INSERT OR REPLACE INTO days (date, json) VALUES (?, ?)",
                (clean["date"], json.dumps(clean)),
            )

    def change_day(self, date_key: str, change: Callable[[dict], dict]) -> dict:
        """Read a day, change it and save it with nothing else saving in between."""
        with self._lock:
            self.put_day(change(self.get_day(date_key)))
            return self.get_day(date_key)

    def rename_task(self, old: str, new: str) -> None:
        """Give every Study session and focus task named old the new name, so a renamed study
        goal keeps the time put into it."""
        with self._lock:
            rows = self._conn.execute("SELECT date, json FROM days").fetchall()
            for key, text in rows:
                day = self._load_day(text, key)
                sessions = [{**s, "task": new} if s["area"] == "study" and s["task"] == old else s
                            for s in day["sessions"]]
                tasks = [{**t, "text": new} if t.get("area") == "study" and t["text"] == old else t
                         for t in day["tasks"]]
                if sessions != day["sessions"] or tasks != day["tasks"]:
                    self.put_day({**day, "sessions": sessions, "tasks": tasks})

    def earliest_date(self) -> str | None:
        """The first date anything was saved on, or None before the first save."""
        with self._lock:
            row = self._conn.execute("SELECT MIN(date) FROM days").fetchone()
        return row[0] if row else None

    def days_between(self, start: str, end: str) -> list[dict]:
        """One Day per date from start to end inclusive, oldest first; unlogged dates are empty."""
        with self._lock:
            rows = dict(self._conn.execute(
                "SELECT date, json FROM days WHERE date BETWEEN ? AND ?", (start, end)
            ).fetchall())
        result = []
        current, last = date.fromisoformat(start), date.fromisoformat(end)
        while current <= last:
            key = current.isoformat()
            result.append(self._load_day(rows.get(key), key))
            current += timedelta(days=1)
        return result

    @staticmethod
    def _load_day(text: str | None, date_key: str) -> dict:
        try:
            raw = json.loads(text) if text else {}
        except json.JSONDecodeError:
            raw = {}
        return normalize_day(raw if isinstance(raw, dict) else {}, date_key)

    # --- settings ---

    def get_settings(self) -> Settings:
        with self._lock:
            row = self._conn.execute("SELECT json FROM settings WHERE id = 1").fetchone()
        if row is None:
            return Settings()
        try:
            return Settings.model_validate(upgrade_settings(json.loads(row[0])))
        except (ValueError, ValidationError):
            return Settings()

    def put_settings(self, settings: Settings) -> None:
        with self._lock, self._conn:
            self._conn.execute(
                "INSERT OR REPLACE INTO settings (id, json) VALUES (1, ?)",
                (settings.model_dump_json(),),
            )

    def change_settings(self, change: Callable[[Settings], Settings]) -> Settings:
        """Read the settings, change them and save them with nothing else saving in between."""
        with self._lock:
            self.put_settings(change(self.get_settings()))
            return self.get_settings()

    # --- backup ---

    def export_all(self) -> dict:
        with self._lock:
            rows = self._conn.execute("SELECT date, json FROM days ORDER BY date").fetchall()
        return {
            "schema": SCHEMA_VERSION,
            "settings": self.get_settings().model_dump(),
            "days": [self._load_day(text, key) for key, text in rows],
        }

    def import_all(self, data: dict) -> None:
        """Replace everything with a backup. Raises ValueError and changes nothing if it is invalid."""
        settings, days = self._validate_backup(data)
        with self._lock, self._conn:
            self._conn.execute("DELETE FROM days")
            self._conn.executemany(
                "INSERT OR REPLACE INTO days (date, json) VALUES (?, ?)",
                [(d["date"], json.dumps(d)) for d in days],
            )
            self._conn.execute(
                "INSERT OR REPLACE INTO settings (id, json) VALUES (1, ?)",
                (settings.model_dump_json(),),
            )

    @staticmethod
    def _validate_backup(data: object) -> tuple[Settings, list[dict]]:
        if not isinstance(data, dict):
            raise ValueError("Backup must be a JSON object.")
        if data.get("schema") != SCHEMA_VERSION:
            raise ValueError(f"Backup schema must be {SCHEMA_VERSION}.")
        try:
            settings = Settings.model_validate(upgrade_settings(data.get("settings")))
        except ValidationError as e:
            raise ValueError(f"Backup settings are invalid: {e.error_count()} problem(s).") from None
        # A hand-edited backup could hold a schedule and a sleep target that disagree.
        settings = sync_work_target(sync_sleep_target(settings))
        raw_days = data.get("days")
        if not isinstance(raw_days, list):
            raise ValueError("Backup days must be a list.")
        days = []
        for i, raw in enumerate(raw_days):
            if not isinstance(raw, dict) or not isinstance(raw.get("date"), str):
                raise ValueError(f"Backup day {i} has no date.")
            try:
                days.append(normalize_day(raw, raw["date"]))
            except ValueError:
                raise ValueError(f"Backup day {i} has a bad date: {raw['date']!r}.") from None
        return settings, days

    def delete_all(self) -> None:
        with self._lock, self._conn:
            self._conn.execute("DELETE FROM days")
            self._conn.execute("DELETE FROM settings")
