"""The optional AI: where the key lives, who may change it, the monthly cap and checking the answers.

The real clients run over a pretend network, so nothing is sent and nothing is billed.
"""
import json
import os

import anthropic
import httpx2
import pytest
from fastapi.testclient import TestClient
from keyring.errors import NoKeyringError

from app import ai_providers, ai_store
from app.ai import SetupDraft
from app.ai_providers import MAX_TOKENS, PROVIDERS, ChatProvider, Claude, flat_schema
from app.ai_store import AiStore, CapReached
from app.lan import save_passcode
from app.main import create_app

KEY = "sk-ant-test-0123456789"
TODAY = "2026-12-25"
EMPTY = {"improve_first": None, "sleep": None, "work": None, "work_kind": None, "work_role": None, "work_goal": None,
         "work_focus": None, "commitments": [], "study_goals": [], "personal_goals": [], "habits": [], "unclear": []}


class Network:
    """Stands in for every company and remembers what it was sent."""

    def __init__(self) -> None:
        self.requests: list[httpx2.Request] = []
        self.answer: dict = EMPTY
        self.model = Claude.model
        self.stop = "end_turn"
        self.error: tuple[int, str] | None = None
        self.errors: list[tuple[int, str]] = []  # used up one at a time, before anything else
        self.hidden: dict | None = None  # an error inside a 200, as OpenRouter can send
        self.raises: Exception | None = None

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        if self.raises:
            raise self.raises
        if self.errors or self.error:
            status, message = self.errors.pop(0) if self.errors else self.error
            return httpx2.Response(status, json={"type": "error", "error": {"type": "x", "message": message}})
        if request.method == "GET":
            return httpx2.Response(200, json={"data": [], "has_more": False, "first_id": None, "last_id": None})
        if self.hidden:
            return httpx2.Response(200, json={"error": self.hidden})
        if request.url.host != "api.anthropic.com":
            return httpx2.Response(200, json={
                "choices": [{"finish_reason": "stop" if self.stop == "end_turn" else self.stop,
                             "message": {"role": "assistant", "content": json.dumps(self.answer)}}],
                "usage": {"prompt_tokens": 1000, "completion_tokens": 500, "cost": 0.0004}})
        return httpx2.Response(200, json={
            "id": "msg_1", "type": "message", "role": "assistant", "model": self.model, "stop_reason": self.stop,
            "stop_sequence": None, "usage": {"input_tokens": 1000, "output_tokens": 500},
            "content": [{"type": "text", "text": json.dumps(self.answer)}]})


@pytest.fixture
def network(monkeypatch) -> Network:
    net = Network()
    monkeypatch.setattr(ai_providers, "RETRY_WAIT", 0)
    monkeypatch.setattr(Claude, "client", lambda self, key: anthropic.Anthropic(
        api_key=key, base_url=self.url, max_retries=0,
        http_client=anthropic.DefaultHttpxClient(transport=httpx2.MockTransport(net))))
    monkeypatch.setattr(ChatProvider, "client", lambda self, key: httpx2.Client(
        base_url=self.url, headers={"Authorization": f"Bearer {key}"}, transport=httpx2.MockTransport(net)))
    return net


@pytest.fixture
def store() -> AiStore:
    return AiStore()


@pytest.fixture
def client(network, store) -> TestClient:
    return TestClient(create_app(":memory:", ai=store), base_url="http://127.0.0.1:8765", client=("127.0.0.1", 5000))


KEYS = {"claude": KEY, "openai": "sk-proj-0123456789", "gemini": "AIza0123456789", "gemini_paid": "AIza0123456789", "openrouter": "sk-or-v1-0123456789",
        "openrouter_free": "sk-or-v1-0123456789", "mistral": "Ab3" * 10 + "xy", "deepseek": "sk-" + "0a" * 16,
        "grok": "xai-0123456789"}
CHAT = [p for p in PROVIDERS if p != "claude"]


def connect(client: TestClient, provider: str = "claude"):
    r = client.put("/api/ai/key", json={"provider": provider, "key": KEYS[provider], "agreed": True})
    assert r.status_code == 200, r.text
    return r


def setup(client: TestClient, text: str = "I sleep at 11", **more):
    return client.post("/api/ai/setup", json={"text": text, "today": TODAY, **more})


def code(r) -> str:
    return r.json()["error"]["code"]


# --- the key ---

def test_a_new_key_is_tested_and_never_shown(client, network, store):
    r = connect(client)
    assert r.json() == {"connected": True, "provider": "claude", "model": "claude-haiku-5-5", "monthly_cap": 2.0, "spent": 0.0}
    assert [q.method for q in network.requests] == ["GET"]
    assert network.requests[0].headers["authorization"] == f"Bearer {KEY}"
    assert store.current() == ("claude", KEY)
    for url in ("/api/ai", "/api/settings", "/api/export"):
        assert KEY not in client.get(url).text


def test_a_refused_key_is_not_kept_or_repeated(client, network, store):
    network.error = (401, f"invalid x-api-key {KEY}")
    r = client.put("/api/ai/key", json={"provider": "claude", "key": KEY, "agreed": True})
    assert (r.status_code, code(r)) == (400, "ai_key_refused")
    assert KEY not in r.text
    assert store.current() is None


@pytest.mark.parametrize("body", [{"key": KEY}, {"key": KEY, "agreed": False}, {"key": KEY, "agreed": True, "provider": None}, {"key": "short", "agreed": True},
                                  {"key": "sk-ant two words", "agreed": True}, {"key": "sk-ant-é0123456", "agreed": True}])
def test_no_consent_or_a_bad_key_sends_nothing(client, network, body):
    r = client.put("/api/ai/key", json={"provider": "claude", **body})
    assert r.status_code == 422
    assert body["key"] not in r.text
    assert network.requests == []


def test_a_signed_in_phone_cannot_change_the_key_or_cap(tmp_path, network, store):
    path = tmp_path / "compass-lan.json"
    save_passcode(path, "river-lamp-42")
    phone = TestClient(create_app(":memory:", lan_config=path, ai=store), base_url="http://192.168.1.5:8765",
                       client=("192.168.1.9", 5000))
    assert phone.post("/api/login", json={"passcode": "river-lamp-42"}).status_code == 200
    for r in (phone.put("/api/ai/key", json={"provider": "claude", "key": KEY, "agreed": True}), phone.delete("/api/ai/key"),
              phone.put("/api/ai/cap", json={"monthly_cap": 50})):
        assert (r.status_code, code(r)) == (403, "laptop_only")
    assert phone.get("/api/ai").json()["connected"] is False
    assert network.requests == []


def test_removing_the_key_turns_ai_off(client, network):
    connect(client)
    assert client.delete("/api/ai/key").json()["connected"] is False
    assert code(setup(client)) == "ai_off"
    assert len(network.requests) == 1


def test_delete_all_data_forgets_the_key_too(client, store):
    connect(client)
    store.set_cap(9)
    assert client.delete("/api/data", headers={"X-Confirm": "delete-all"}).status_code == 200
    assert store.current() is None and store.cap() == ai_store.DEFAULT_CAP


def test_an_app_made_without_a_store_never_uses_the_real_key(monkeypatch):
    monkeypatch.setattr(ai_store.keyring, "get_password", lambda *_: pytest.fail("read the real password store"))
    app = create_app(":memory:")
    assert TestClient(app, base_url="http://127.0.0.1:8765").get("/api/ai").json()["connected"] is False


# --- where it is kept ---

@pytest.fixture
def vault(monkeypatch) -> dict:
    kept: dict = {}
    monkeypatch.setattr(ai_store.keyring, "get_password", lambda s, n: kept.get((s, n)))
    monkeypatch.setattr(ai_store.keyring, "set_password", lambda s, n, v: kept.update({(s, n): v}))
    monkeypatch.setattr(ai_store.keyring, "delete_password", lambda s, n: kept.pop((s, n)))
    return kept


def test_the_key_goes_in_the_password_store_not_the_file(tmp_path, vault):
    path = tmp_path / "compass-ai.json"
    AiStore(path).save_key("claude", KEY, TODAY)
    assert KEY in vault.values() and KEY not in path.read_text()
    again = AiStore(path)
    assert again.current() == ("claude", KEY)
    again.remove_key()
    assert vault == {} and again.current() is None


def test_a_key_from_before_there_was_a_choice_is_a_claude_key(tmp_path, vault):
    path = tmp_path / "compass-ai.json"
    path.write_text(json.dumps({"agreed_on": TODAY, "cap": 5}))
    vault[("Compass", "claude-api-key")] = KEY
    assert AiStore(path).current() == ("claude", KEY)


def test_changing_company_forgets_the_old_key(tmp_path, vault):
    path = tmp_path / "compass-ai.json"
    store = AiStore(path)
    store.save_key("claude", KEY, TODAY)
    store.save_key("gemini", KEYS["gemini"], TODAY)
    assert store.current() == ("gemini", KEYS["gemini"])
    assert list(vault.values()) == [KEYS["gemini"]]


def test_a_key_kept_for_an_unknown_company_is_never_used(tmp_path, vault):
    path = tmp_path / "compass-ai.json"
    path.write_text(json.dumps({"agreed_on": TODAY, "provider": "other", "key": KEY}))
    assert AiStore(path).current() is None


def test_without_a_password_store_the_file_is_private(tmp_path, monkeypatch):
    def none(*_):
        raise NoKeyringError
    for name in ("get_password", "set_password", "delete_password"):
        monkeypatch.setattr(ai_store.keyring, name, none)
    path = tmp_path / "compass-ai.json"
    store = AiStore(path)
    store.save_key("claude", KEY, TODAY)
    assert store.current() == ("claude", KEY)
    if os.name != "nt":
        assert path.stat().st_mode & 0o777 == 0o600
    store.remove_key()
    assert KEY not in path.read_text() and store.current() is None
    assert [p.name for p in tmp_path.iterdir()] == ["compass-ai.json"]


def test_a_damaged_file_means_ai_is_off(tmp_path, vault):
    path = tmp_path / "compass-ai.json"
    path.write_text("{oops")
    assert AiStore(path).current() is None


# --- spending ---

def test_a_reply_is_counted_at_its_price(client, store):
    connect(client)
    assert setup(client).status_code == 200
    assert store.spent() == pytest.approx(0.00035)  # 1,000 in at $0.10 and 500 out at $0.50 a million


def test_a_request_that_could_pass_the_cap_is_not_sent(client, network, store):
    connect(client)
    assert client.put("/api/ai/cap", json={"monthly_cap": 0.001}).json()["monthly_cap"] == 0.001
    r = setup(client)
    assert (r.status_code, code(r)) == (409, "ai_cap")
    assert len(network.requests) == 1 and store.spent() == 0


@pytest.mark.parametrize("cap", [0, -1, 101, "nan"])
def test_bad_caps_are_refused(client, cap):
    assert client.put("/api/ai/cap", json={"monthly_cap": cap}).status_code == 422


def test_two_requests_at_once_cannot_share_the_last_of_the_cap(store):
    store.set_cap(1)
    store.set_aside(0.6)
    with pytest.raises(CapReached):
        store.set_aside(0.6)


def test_a_new_month_starts_from_zero(store):
    store.set_aside(1.5)
    assert store.spent() == 1.5 and store.spent("2099-01-01") == 0


def test_unknown_costs_count_in_full_and_failures_count_nothing(client, network, store):
    connect(client)
    network.error = (529, "overloaded")
    assert code(setup(client)) == "ai_busy"
    assert store.spent() == 0
    network.error, network.raises = None, httpx2.ReadTimeout("slow")
    assert code(setup(client)) == "ai_offline"
    timed_out = store.spent()
    assert timed_out > 0.003


# --- what is sent, and what comes back ---

def test_a_preview_needs_no_key_and_names_nobody_without_one(client, network):
    shown = setup(client, preview=True).json()["preview"]
    assert network.requests == [] and shown["to"] is None and shown["text"].endswith("I sleep at 11")


def test_a_preview_matches_what_is_sent(client, network):
    connect(client)
    shown = setup(client, preview=True).json()["preview"]
    assert len(network.requests) == 1 and shown["to"] == "Anthropic"
    setup(client)
    request = network.requests[-1]
    body = json.loads(request.content)
    assert str(request.url).startswith("https://api.anthropic.com/")
    assert body["model"] == shown["model"] and body["system"] == shown["instructions"]
    assert body["messages"] == [{"role": "user", "content": shown["text"]}]
    assert shown["text"] == "Today is Friday 2026-12-25.\n\nI sleep at 11"
    assert body["output_config"]["effort"] == "low" and "fallbacks" not in body
    assert body["output_config"]["format"]["type"] == "json_schema"


def test_a_good_setup_comes_back_ready_and_saves_nothing(client, network):
    connect(client)
    before = client.get("/api/settings").json()
    network.answer = {
        **EMPTY, "improve_first": "sleep", "sleep": {"bedtime": "23:00", "wake_time": "07:00"},
        "work": {"days": [0, 1, 2, 3, 4], "start": "09:00", "end": "17:00"},
        "commitments": [{"name": "Choir", "days": [2], "start": "19:00", "end": "21:00"}],
        "study_goals": [{"name": "Driving theory", "date": "2027-03-12", "hours": 20, "topics": ["Signs", "signs ", "Speed"]}],
        "unclear": [{"screen": "day", "text": " When does choir end? "}, {"screen": "goals", "text": " "}]}
    draft = setup(client).json()["draft"]
    assert draft["sleep_schedule"]["bedtime"] == "23:00" and draft["work_schedule"]["end"] == "17:00"
    assert draft["commitments"][0]["name"] == "Choir"
    assert [t["text"] for t in draft["study_goals"][0]["topics"]] == ["Signs", "Speed"]
    assert draft["unclear"] == [{"screen": "day", "text": "When does choir end?"}] and draft["skipped"] == []
    assert client.get("/api/settings").json() == before


def test_impossible_answers_are_left_out_and_named(client, network):
    connect(client)
    network.answer = {
        **EMPTY, "sleep": {"bedtime": "25:00", "wake_time": "07:00"}, "work": {"days": [9], "start": "09:00", "end": "17:00"},
        "commitments": [{"name": "Gym", "days": [], "start": "18:00", "end": "19:00"}],
        "study_goals": [{"name": "Old exam", "date": "2020-01-01", "hours": None, "topics": []},
                        {"name": "Piano", "date": None, "hours": -3, "topics": []}]}
    draft = setup(client).json()["draft"]
    assert draft["sleep_schedule"] is None and draft["work_schedule"] is None and draft["commitments"] == []
    assert [(g["name"], g["date"]) for g in draft["study_goals"]] == [("Old exam", None)]
    assert draft["skipped"] == [
        {"screen": "day", "text": "Sleep times"}, {"screen": "day", "text": "Work hours"},
        {"screen": "day", "text": "Gym"}, {"screen": "goals", "text": "The date for Old exam"},
        {"screen": "goals", "text": "Piano"}]


def test_work_answers_personal_goals_and_habits_come_back(client, network):
    connect(client)
    network.answer = {
        **EMPTY, "work_kind": "freelance", "work_role": " Translator ", "work_goal": "Finish the handbook",
        "work_focus": "morning", "personal_goals": [{"name": "Run 5 km", "detail": "By summer"}],
        "habits": ["Stretch", " stretch", "", "Read"]}
    draft = setup(client).json()["draft"]
    assert draft["work"] == {"kind": "freelance", "focus": "morning", "role": "Translator",
                             "goal": "Finish the handbook"}
    assert draft["goals"] == [{"name": "Run 5 km", "percent": 0, "detail": "By summer"}]
    assert draft["habits"] == ["Stretch", "Read"] and draft["skipped"] == []


def test_too_much_for_the_goals_screen_is_named(client, network):
    connect(client)
    network.answer = {
        **EMPTY, "work_role": "x" * 101, "habits": [f"Habit {n}" for n in range(11)],
        "personal_goals": [{"name": n, "detail": ""} for n in ("", "B", "C", "D")]}
    draft = setup(client).json()["draft"]
    assert draft["work"]["role"] is None and len(draft["habits"]) == 10
    assert [g["name"] for g in draft["goals"]] == ["B", "C"]
    assert draft["skipped"] == [{"screen": "goals", "text": t}
                                for t in ("Your role", "A personal goal", "D", "Habit 10")]


def test_topics_are_trimmed_and_listed_once(client, network):
    connect(client)
    network.answer = {"topics": [" Cells ", "cells", "", "x" * 300] + [f"Topic {n}" for n in range(60)]}
    topics = client.post("/api/ai/topics", json={"text": "outline", "today": TODAY}).json()["topics"]
    assert topics[0] == "Cells" and len(topics) == 40 and len(topics[1]) == 100


@pytest.mark.parametrize("stop", ["refusal", "max_tokens", "schema_enforcement_failed"])
def test_an_unfinished_answer_is_never_used(client, network, stop):
    connect(client)
    network.stop = stop
    assert code(setup(client)) == "ai_failed"


def test_a_badly_shaped_answer_is_never_used(client, network):
    connect(client)
    network.answer = {"nonsense": 1}
    assert code(setup(client)) == "ai_failed"


@pytest.mark.parametrize("status,message,expected", [
    (400, "Your credit balance is too low", "ai_no_credit"), (402, "billing", "ai_no_credit"),
    (403, "no", "ai_key_refused"), (429, "slow down", "ai_busy"), (400, "secret detail", "ai_failed")])
def test_errors_are_put_in_our_own_words(client, network, status, message, expected):
    connect(client)
    network.error = (status, message)
    r = setup(client)
    assert code(r) == expected and message not in r.text


@pytest.mark.parametrize("body", [{"text": "", "today": TODAY}, {"text": "x" * 4001, "today": TODAY}, {"text": "hi", "today": "soon"}])
def test_bad_setup_requests_send_nothing(client, network, body):
    connect(client)
    assert client.post("/api/ai/setup", json=body).status_code == 422
    assert len(network.requests) == 1


# --- Google and OpenAI ---

@pytest.mark.parametrize("provider,host,company", [
    ("gemini", "generativelanguage.googleapis.com", "Google"), ("openai", "api.openai.com", "OpenAI"),
    ("openrouter", "openrouter.ai", "OpenRouter"), ("openrouter_free", "openrouter.ai", "OpenRouter"),
    ("mistral", "api.mistral.ai", "Mistral"), ("deepseek", "api.deepseek.com", "DeepSeek"), ("grok", "api.grok.com", "xAI")])
def test_another_company_gets_the_same_request_and_the_same_checks(client, network, provider, host, company):
    assert connect(client, provider).json()["provider"] == provider
    network.answer = {**EMPTY, "sleep": {"bedtime": "23:00", "wake_time": "07:00"}, "habits": ["Read", "read"],
                      "work": {"days": [9], "start": "09:00", "end": "17:00"}}
    shown = setup(client, preview=True).json()["preview"]
    draft = setup(client).json()["draft"]
    assert draft["sleep_schedule"]["bedtime"] == "23:00" and draft["habits"] == ["Read"]
    assert draft["skipped"] == [{"screen": "day", "text": "Work hours"}]
    assert {q.url.host for q in network.requests} == {host}
    assert {q.headers["authorization"] for q in network.requests} == {f"Bearer {KEYS[provider]}"}
    body = json.loads(network.requests[-1].content)
    assert shown["to"] == company
    assert all(model in shown["model"] for model in body.get("models") or [body["model"]])
    assert [m["content"] for m in body["messages"]] == [shown["instructions"], shown["text"]]
    if provider == "deepseek":  # it takes no shape, so the instructions carry it
        assert body["response_format"] == {"type": "json_object"} and '"study_goals"' in shown["instructions"]
    else:
        assert body["response_format"]["json_schema"]["strict"] is True
    assert MAX_TOKENS in (body.get("max_completion_tokens"), body.get("max_tokens"))
    assert body.get("store") is (False if provider == "openai" else None)


def test_the_shape_is_strict_and_keeps_every_field():
    shape = flat_schema(SetupDraft)

    def objects(node):
        if isinstance(node, dict):
            yield from [node] if node.get("type") == "object" else []
            for value in node.values():
                yield from objects(value)
        elif isinstance(node, list):
            for value in node:
                yield from objects(value)

    assert "$ref" not in json.dumps(shape) and set(shape["properties"]) == set(SetupDraft.model_fields)
    found = list(objects(shape))
    assert len(found) == 7
    assert all(o["additionalProperties"] is False and set(o["required"]) == set(o["properties"]) for o in found)


@pytest.mark.parametrize("provider", ["gemini", "openrouter_free"])
def test_the_free_plan_costs_nothing_and_ignores_the_cap(client, store, provider):
    connect(client, provider)
    store.set_cap(0.01)
    assert setup(client).status_code == 200 and store.spent() == 0


def test_openai_is_counted_at_its_price_and_stops_at_the_cap(client, network, store):
    connect(client, "openai")
    assert setup(client).status_code == 200
    assert store.spent() == pytest.approx(0.00035)  # 1,000 in at $0.10 and 500 out at $0.50 a million
    store.set_cap(0.001)
    assert code(setup(client)) == "ai_cap" and len(network.requests) == 2


def test_an_openai_reply_that_never_came_counts_in_full(client, network, store):
    connect(client, "openai")
    network.raises = httpx2.ConnectError("no internet")
    assert code(setup(client)) == "ai_offline" and store.spent() == 0
    network.raises = httpx2.ReadTimeout("slow")
    assert code(setup(client)) == "ai_offline" and store.spent() > 0.003


@pytest.mark.parametrize("provider", CHAT)
@pytest.mark.parametrize("stop,answer", [("length", EMPTY), ("content_filter", EMPTY), ("end_turn", {"nonsense": 1})])
def test_another_company_s_unfinished_answer_is_never_used(client, network, provider, stop, answer):
    connect(client, provider)
    network.stop, network.answer = stop, answer
    assert code(setup(client)) == "ai_failed"


@pytest.mark.parametrize("provider,status,message,expected", [
    ("openai", 401, "bad", "ai_key_refused"), ("openai", 429, "insufficient_quota", "ai_no_credit"),
    ("openai", 429, "slow", "ai_busy"), ("openai", 503, "down", "ai_busy"), ("openai", 400, "detail", "ai_failed"),
    ("gemini", 400, "API key not valid", "ai_key_refused"), ("gemini", 429, "quota", "ai_busy"),
    ("gemini", 400, "User location is not supported for the API use.", "ai_region")])
def test_their_errors_are_put_in_our_own_words(client, network, provider, status, message, expected):
    connect(client, provider)
    network.error = (status, message)
    r = setup(client)
    assert code(r) == expected and message not in r.text


@pytest.mark.parametrize("key_of", PROVIDERS)
@pytest.mark.parametrize("given_to", PROVIDERS)
def test_a_key_is_never_sent_to_another_company(client, network, key_of, given_to):
    r = client.put("/api/ai/key", json={"provider": given_to, "key": KEYS[key_of], "agreed": True})
    same = PROVIDERS[key_of].url == PROVIDERS[given_to].url  # OpenRouter's two choices take the same key
    assert r.status_code == (200 if same else 422)
    assert len(network.requests) == same and KEYS[key_of] not in r.text


def test_changing_company_moves_the_key_and_the_yes(client, network):
    connect(client)
    network.error = (401, "no")
    client.put("/api/ai/key", json={"provider": "openai", "key": KEYS["openai"], "agreed": True})
    assert client.get("/api/ai").json()["provider"] == "claude"  # a refused key changes nothing
    network.error = None
    connect(client, "gemini")
    setup(client)
    assert network.requests[-1].url.host == "generativelanguage.googleapis.com"


def test_every_company_has_a_place_for_its_key():
    assert set(ai_store.KEY_NAMES) == set(PROVIDERS)
    assert len(set(ai_store.KEY_NAMES.values())) == len(PROVIDERS)


# --- fewer failed requests ---

def models_asked(network) -> list:
    bodies = [json.loads(q.content) for q in network.requests if q.method == "POST"]
    return [b.get("models") or b["model"] for b in bodies]


def test_paid_gemini_counts_thinking_and_says_nothing_of_a_free_plan():
    gemini = PROVIDERS["gemini_paid"]
    assert gemini.cost({"prompt_tokens": 1000, "completion_tokens": 200, "total_tokens": 2000}) == pytest.approx(0.0028)
    assert gemini.cost({"prompt_tokens": 1000, "completion_tokens": 200}) == pytest.approx(0.0008)
    for said in (gemini._explain(429, "quota"), gemini._explain(400, "user location is not supported")):
        assert "free" not in said.message


def test_gemini_moves_to_its_other_free_model_at_a_limit(client, network):
    connect(client, "gemini")
    network.errors = [(429, "quota")]
    assert setup(client).status_code == 200
    assert models_asked(network) == ["gemini-4-hydrogen", "gemini-3.5-flash-lite"]


def test_a_busy_company_gets_one_more_try_and_a_limit_does_not(client, network):
    connect(client, "openai")
    network.errors = [(503, "down")]
    assert setup(client).status_code == 200 and len(models_asked(network)) == 2
    network.error = (429, "slow")
    assert code(setup(client)) == "ai_busy" and len(models_asked(network)) == 3


def test_a_reply_that_never_came_is_not_asked_for_again(client, network):
    connect(client, "openai")
    network.raises = httpx2.ReadTimeout("slow")
    assert code(setup(client)) == "ai_offline" and len(models_asked(network)) == 1


@pytest.mark.parametrize("provider", ["openrouter", "openrouter_free"])
def test_openrouter_checks_the_key_and_names_its_backups(client, network, provider):
    connect(client, provider)
    assert network.requests[0].url.path == "/api/v1/key"  # its model list opens without a key
    setup(client)
    body = json.loads(network.requests[-1].content)
    assert 2 <= len(body["models"]) <= 3 and body["provider"]["require_parameters"] is True
    assert all(m.endswith(":free") for m in body["models"]) is (provider == "openrouter_free")
    assert body["provider"].get("data_collection") == ("deny" if provider == "openrouter" else None)


def test_openrouter_is_counted_at_what_it_says_it_cost(client, store):
    connect(client, "openrouter")
    assert setup(client).status_code == 200 and store.spent() == pytest.approx(0.0004)


@pytest.mark.parametrize("status,expected", [(429, "ai_busy"), (402, "ai_no_credit"), (404, "ai_failed"), ("odd", "ai_busy")])
def test_an_error_inside_a_good_reply_is_still_an_error(client, network, store, status, expected):
    connect(client, "openrouter")
    network.hidden = {"code": status, "message": "secret detail"}
    r = setup(client)
    assert code(r) == expected and "secret detail" not in r.text and store.spent() == 0


def test_an_answer_in_parts_is_read_without_its_thinking():
    class Parts(Network):
        def __call__(self, request):
            return httpx2.Response(200, json={"usage": {"prompt_tokens": 1, "completion_tokens": 1}, "choices": [
                {"finish_reason": "stop", "message": {"content": [
                    {"type": "thinking", "thinking": [{"type": "text", "text": "hm"}]},
                    {"type": "text", "text": json.dumps(EMPTY)}]}}]})
    mistral = type("M", (ai_providers.Mistral,), {"client": lambda self, key: httpx2.Client(
        base_url=self.url, transport=httpx2.MockTransport(Parts()))})()
    assert mistral.send("k", "p", "t", SetupDraft)[0] == SetupDraft(**EMPTY)
