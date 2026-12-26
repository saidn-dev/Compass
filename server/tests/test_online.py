"""Compass online: everyone signs in, one address only, and backups."""
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app.admin import KEEP, backup
from app.lan import MAX_TRIES, MIN_ONLINE, save_passcode
from app.main import create_app

HOST = "compass.example.com"
PASSCODE = "river-lamp-42-stone"


@pytest.fixture
def passcode_file(tmp_path):
    path = tmp_path / "compass-lan.json"
    save_passcode(path, PASSCODE, MIN_ONLINE)
    return path


def visitor(passcode_file, ip: str = "127.0.0.1", host: str = HOST) -> TestClient:
    return TestClient(create_app(":memory:", lan_config=passcode_file, public_host=HOST),
                      base_url=f"https://{host}", client=(ip, 50000), follow_redirects=False)


def test_a_request_from_the_server_itself_must_sign_in(passcode_file):
    c = visitor(passcode_file)
    assert c.get("/api/settings").status_code == 401
    assert c.get("/api/export").status_code == 401
    assert c.get("/").headers["location"] == "/login.html"


def test_signing_in_works_and_the_cookie_is_https_only(passcode_file):
    c = visitor(passcode_file)
    r = c.post("/api/login", json={"passcode": PASSCODE})
    assert r.status_code == 200
    assert "Secure" in r.headers["set-cookie"] and "HttpOnly" in r.headers["set-cookie"]
    assert c.get("/api/settings").status_code == 200


@pytest.mark.parametrize("host", ["evil.com", "127.0.0.1", "localhost", "192.168.1.5"])
def test_only_its_own_address_is_answered(passcode_file, host):
    assert visitor(passcode_file, host=host).get("/login.html").status_code == 403


def test_it_will_not_start_without_a_passcode(tmp_path):
    for config in (None, tmp_path / "missing.json"):
        with pytest.raises(RuntimeError):
            create_app(":memory:", lan_config=config, public_host=HOST)


def test_it_will_not_start_with_a_short_passcode(tmp_path):
    save_passcode(tmp_path / "short.json", "river7")
    with pytest.raises(RuntimeError):
        create_app(":memory:", lan_config=tmp_path / "short.json", public_host=HOST)


def test_the_ai_cap_changes_only_after_signing_in(passcode_file):
    c = visitor(passcode_file, ip="203.0.113.9")
    assert c.put("/api/ai/cap", json={"monthly_cap": 5}).status_code == 401
    c.post("/api/login", json={"passcode": PASSCODE})
    assert c.put("/api/ai/cap", json={"monthly_cap": 5}).status_code == 200


def test_backup_copies_the_data_and_keeps_the_newest(tmp_path):
    db = tmp_path / "compass.db"
    with sqlite3.connect(db) as conn:
        conn.execute("CREATE TABLE days (date TEXT)")
        conn.execute("INSERT INTO days VALUES ('2026-12-26')")
    folder = tmp_path / "backups"
    for n in range(1, KEEP + 3):
        made = backup(db, folder, f"2026-12-{n:02}")
    assert sqlite3.connect(made).execute("SELECT date FROM days").fetchall() == [("2026-12-26",)]
    names = sorted(p.name for p in folder.iterdir())
    assert len(names) == KEEP and names[0] == "compass-2026-12-03.db"
    assert oct(made.stat().st_mode & 0o777) == "0o600"


def test_backup_of_a_missing_database_makes_nothing(tmp_path):
    with pytest.raises(ValueError):
        backup(tmp_path / "no.db", tmp_path / "backups", "2026-12-26")
    assert not (tmp_path / "no.db").exists()


def test_an_empty_address_in_the_settings_file_lets_nothing_in(passcode_file):
    app = create_app(":memory:", lan_config=passcode_file, public_host="")
    c = TestClient(app, base_url="http://127.0.0.1:8765", client=("127.0.0.1", 5000), follow_redirects=False)
    assert c.get("/login.html").status_code == 403


def test_wrong_passcodes_from_one_ipv6_connection_count_together(passcode_file):
    app = create_app(":memory:", lan_config=passcode_file, public_host=HOST)

    def attempt(ip: str) -> int:
        c = TestClient(app, base_url=f"https://{HOST}", client=(ip, 5000))
        return c.post("/api/login", json={"passcode": "wrong"}).status_code

    assert [attempt(f"2001:db8:1:2::{n}") for n in range(1, MAX_TRIES + 2)] == [401] * MAX_TRIES + [429]
    assert attempt("2001:db8:1:3::1") == 401
    assert attempt("203.0.113.5") == attempt("203.0.113.6") == 401
