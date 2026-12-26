"""What the optional AI needs to remember: the key and whose it is, the consent, the monthly cap and what was spent.

None of it is in Settings or the database, so it never reaches the page's settings or a backup.
The key goes in the system's password store. Only where there is none does it go in
compass-ai.json, which is git-ignored and readable by its owner only.
"""
import json
import os
import threading
from datetime import date
from pathlib import Path

import keyring
from keyring.errors import KeyringError

SERVICE = "Compass"
KEY_NAMES = {"gemini": "gemini-api-key", "gemini_paid": "gemini-paid-api-key", "openai": "openai-api-key", "claude": "claude-api-key",
             "openrouter": "openrouter-api-key", "openrouter_free": "openrouter-free-api-key",
             "mistral": "mistral-api-key", "deepseek": "deepseek-api-key", "grok": "grok-api-key"}
DEFAULT_CAP = 2.0
MAX_CAP = 100.0


class CapReached(Exception):
    """The request could take this month's spending past the cap."""


class AiStore:
    """path: the state file, or None to keep everything in memory (tests and the demo)."""

    def __init__(self, path: Path | None = None) -> None:
        self.path = path
        self._lock = threading.RLock()
        self._memory: dict = {}

    # --- the file ---

    def _read(self) -> dict:
        if self.path is None:
            return dict(self._memory)
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
        return data if isinstance(data, dict) else {}

    def _write(self, data: dict) -> None:
        if self.path is None:
            self._memory = dict(data)
            return
        # Written beside the real file and swapped in, and private from the moment it exists.
        temp = self.path.with_name(self.path.stem + "-new.json")
        temp.unlink(missing_ok=True)
        with os.fdopen(os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "w", encoding="utf-8") as f:
            json.dump(data, f)
        os.replace(temp, self.path)

    # --- the key ---
    # One key at a time, with the company it belongs to. A file from before there was a choice holds a Claude key.

    def current(self) -> tuple[str, str] | None:
        """(provider, key), or None without a key and a yes to that provider."""
        with self._lock:
            data = self._read()
            provider = data.get("provider", "claude")
            if not data.get("agreed_on") or provider not in KEY_NAMES:
                return None
            key = self._from_system(KEY_NAMES[provider]) or data.get("key")
            return (provider, key) if key else None

    def _from_system(self, name: str) -> str | None:
        if self.path is None:
            return None
        try:
            return keyring.get_password(SERVICE, name)
        except KeyringError:
            return None

    def save_key(self, provider: str, key: str, agreed_on: str) -> None:
        with self._lock:
            if self._read().get("provider", "claude") != provider:
                self.remove_key()  # the old company's key and the yes given to it
            data = {k: v for k, v in self._read().items() if k != "key"}
            if not self._save_in_system(KEY_NAMES[provider], key):
                data["key"] = key
            self._write({**data, "provider": provider, "agreed_on": agreed_on})

    def _save_in_system(self, name: str, key: str) -> bool:
        if self.path is None:
            return False
        try:
            keyring.set_password(SERVICE, name, key)
            return keyring.get_password(SERVICE, name) == key
        except KeyringError:
            return False

    def remove_key(self) -> None:
        """Forget every key and the consent. The cap and this month's spending stay."""
        with self._lock:
            self._write({k: v for k, v in self._read().items() if k not in ("key", "provider", "agreed_on")})
            if self.path is None:
                return
            for name in KEY_NAMES.values():
                try:
                    if keyring.get_password(SERVICE, name) is not None:
                        keyring.delete_password(SERVICE, name)
                except KeyringError:
                    pass
            if any(self._from_system(name) for name in KEY_NAMES.values()):
                raise ValueError("The key could not be removed. Delete \"Compass\" in your system's password store.")

    def forget_all(self) -> None:
        with self._lock:
            self.remove_key()
            self._write({})

    # --- spending ---

    def cap(self) -> float:
        return self._read().get("cap", DEFAULT_CAP)

    def set_cap(self, dollars: float) -> None:
        with self._lock:
            self._write({**self._read(), "cap": dollars})

    def spent(self, today: str | None = None) -> float:
        """Dollars spent this month, by Compass's own count."""
        data = self._read()
        return data.get("spent", 0.0) if data.get("month") == (today or date.today().isoformat())[:7] else 0.0

    def set_aside(self, most: float) -> None:
        """Count the most a request could cost before it is sent, so two at once can't pass the cap."""
        with self._lock:
            spent = self.spent()
            if spent + most > self.cap():
                raise CapReached
            self._add(most)

    def settle(self, most: float, real: float) -> None:
        """Swap the amount set aside for what the request really cost."""
        with self._lock:
            self._add(real - most)

    def _add(self, dollars: float) -> None:
        spent = max(0.0, self.spent() + dollars)
        self._write({**self._read(), "month": date.today().isoformat()[:7], "spent": round(spent, 6)})
