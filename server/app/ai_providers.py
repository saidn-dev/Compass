"""The companies whose AI a person can connect with their own key: Google (Gemini), OpenAI and Anthropic (Claude).

Each one knows its address, model, price and how its errors read. What is asked and how the answer is
checked is in ai.py, and is the same for all of them.
"""
from abc import ABC, abstractmethod
from typing import Any

import anthropic
import httpx2
from pydantic import BaseModel, ValidationError

from app.routes import ApiError

MAX_TOKENS = 6000
OVERHEAD_TOKENS = 3000         # instructions and the answer's shape, on the high side
TIMEOUT_SECONDS = 90


class Failed(ApiError):
    """A request that gave no answer, in our own words. unsure: it may still have been billed."""

    def __init__(self, status: int, code: str, message: str, unsure: bool = False) -> None:
        super().__init__(status, code, message)
        self.unsure = unsure


def dollars(tokens_in: int, tokens_out: int, price: tuple[float, float]) -> float:
    return (tokens_in * price[0] + tokens_out * price[1]) / 1_000_000


class Provider(ABC):
    id: str
    name: str      # what people call it, as in "Couldn't reach Gemini"
    company: str   # who receives the text
    console: str   # where its keys and bills are
    url: str       # set here, so an environment variable can't send the key elsewhere
    model: str
    price: tuple[float, float] | None  # dollars per million tokens in and out, None on a free plan
    key_starts: tuple[str, ...]

    def most(self, text: str) -> float:
        """The most a request can cost: every character a token, and the longest answer."""
        return dollars(OVERHEAD_TOKENS + len(text), MAX_TOKENS, self.price) if self.price else 0.0

    @abstractmethod
    def check(self, key: str) -> None:
        """Try the key with a free request. Raises Failed."""

    @abstractmethod
    def send(self, key: str, prompt: str, text: str, shape: type[BaseModel]) -> tuple[BaseModel | None, float]:
        """One request: (the answer or None, what it cost). Raises Failed."""

    # Our own words for what went wrong. Never the API's text, which could quote the request.

    def refused(self) -> Failed:
        return Failed(400, "ai_key_refused", f"{self.company} didn't accept this key. Check it, or make a new one.")

    def not_allowed(self) -> Failed:
        return Failed(400, "ai_key_refused", f"This key isn't allowed to do that. Check its permissions in {self.console}.")

    def limited(self) -> Failed:
        return Failed(503, "ai_busy", f"Your {self.name} account has reached a limit. Try again later, or check it in {self.console}.")

    def no_credit(self) -> Failed:
        return Failed(402, "ai_no_credit", f"Your {self.name} account has no credit left. Add some in {self.console}.")

    def busy(self) -> Failed:
        return Failed(503, "ai_busy", f"{self.name} is busy right now. Try again in a few minutes.")

    def offline(self, unsure: bool = False) -> Failed:
        return Failed(503, "ai_offline", f"Couldn't reach {self.name}. Check your internet connection and try again.", unsure)

    def no_answer(self) -> Failed:
        return Failed(502, "ai_failed", f"{self.name} couldn't answer that. Try again, or fill it in yourself.")

    def cut_off(self) -> Failed:
        return Failed(502, "ai_failed", f"{self.name}'s answer didn't come through whole. Try again.", unsure=True)


# --- Claude ---

class Claude(Provider):
    id, name, company, console = "claude", "Claude", "Anthropic", "the Claude Console"
    url = "https://api.anthropic.com"
    model = "claude-opus-5-6"
    price = (4.0, 20.0)
    fallback_price = (5.0, 25.0)  # the dearest model that can step in when the model declines
    fallback_beta = "server-side-fallback-2026-07-01"
    key_starts = ("sk-ant-",)

    def client(self, key: str) -> anthropic.Anthropic:
        return anthropic.Anthropic(api_key=key, base_url=self.url, timeout=TIMEOUT_SECONDS, max_retries=1)

    def most(self, text: str) -> float:
        """Both models billed."""
        return super().most(text) + dollars(OVERHEAD_TOKENS + len(text), MAX_TOKENS, self.fallback_price)

    def check(self, key: str) -> None:
        try:
            self.client(key).models.list(limit=1)
        except anthropic.APIError as e:
            raise self._explain(e) from None

    def send(self, key: str, prompt: str, text: str, shape: type[BaseModel]) -> tuple[BaseModel | None, float]:
        try:
            reply = self.client(key).beta.messages.parse(
                model=self.model, max_tokens=MAX_TOKENS, system=prompt, output_format=shape,
                output_config={"effort": "low"}, messages=[{"role": "user", "content": text}],
                betas=[self.fallback_beta], fallbacks="default",
            )
        except anthropic.APIError as e:
            raise self._explain(e) from None
        except ValueError:  # cut-off or badly shaped JSON
            raise self.cut_off() from None
        cost = dollars(reply.usage.input_tokens, reply.usage.output_tokens, self.price) \
            if reply.model == self.model else self.most(text)
        return reply.parsed_output if reply.stop_reason == "end_turn" else None, cost

    def _explain(self, e: anthropic.APIError) -> Failed:
        if isinstance(e, anthropic.AuthenticationError):
            return self.refused()
        if isinstance(e, anthropic.PermissionDeniedError):
            return self.not_allowed()
        if isinstance(e, anthropic.RateLimitError):
            return self.limited()
        if isinstance(e, anthropic.APIConnectionError):
            return self.offline(unsure=isinstance(e, anthropic.APITimeoutError))
        if isinstance(e, anthropic.APIStatusError):
            if e.status_code == 402 or "credit balance" in str(e).lower():
                return self.no_credit()
            if e.status_code >= 500:
                return self.busy()
        return self.no_answer()


# --- OpenAI, and Google through its OpenAI-style address ---

def flat_schema(shape: type[BaseModel]) -> dict:
    """The answer's shape as strict JSON Schema: no references, and nothing beyond the listed fields."""
    schema = shape.model_json_schema()
    parts = schema.pop("$defs", {})

    def walk(node: Any) -> Any:
        if isinstance(node, list):
            return [walk(item) for item in node]
        if not isinstance(node, dict):
            return node
        if "$ref" in node:
            return walk(parts[node["$ref"].rsplit("/", 1)[-1]])
        # A field can itself be called "title" or "description", so properties are walked by name.
        flat = {k: {name: walk(field) for name, field in v.items()} if k == "properties" else walk(v)
                for k, v in node.items() if k not in ("title", "description")}
        if flat.get("type") == "object":
            flat["additionalProperties"] = False
        return flat

    return walk(schema)


class ChatProvider(Provider):
    """A company with OpenAI's chat completions address."""
    extra: dict = {}  # more fields for the request

    def client(self, key: str) -> httpx2.Client:
        return httpx2.Client(base_url=self.url, timeout=TIMEOUT_SECONDS, headers={"Authorization": f"Bearer {key}"})

    def check(self, key: str) -> None:
        self._request(key, "GET", "models")

    def send(self, key: str, prompt: str, text: str, shape: type[BaseModel]) -> tuple[BaseModel | None, float]:
        reply = self._request(key, "POST", "chat/completions", {
            "model": self.model, "max_completion_tokens": MAX_TOKENS, "reasoning_effort": "low", **self.extra,
            "messages": [{"role": "system", "content": prompt}, {"role": "user", "content": text}],
            "response_format": {"type": "json_schema", "json_schema": {
                "name": shape.__name__, "strict": True, "schema": flat_schema(shape)}},
        })
        try:
            body = reply.json()
            cost = dollars(body["usage"]["prompt_tokens"], body["usage"]["completion_tokens"], self.price) \
                if self.price else 0.0
            choice = body["choices"][0]
            whole = choice["finish_reason"] == "stop" and choice["message"].get("content")
        except (ValueError, KeyError, IndexError, TypeError, AttributeError):
            raise self.cut_off() from None
        if not whole:
            return None, cost
        try:
            return shape.model_validate_json(whole), cost
        except ValidationError:
            return None, cost

    def _request(self, key: str, method: str, path: str, body: dict | None = None) -> httpx2.Response:
        try:
            with self.client(key) as client:
                reply = client.request(method, path, json=body)
        except (httpx2.ConnectError, httpx2.ConnectTimeout):
            raise self.offline() from None
        except httpx2.HTTPError:  # sent, but no whole reply came back
            raise self.offline(unsure=True) from None
        if reply.status_code != 200:
            raise self._explain(reply.status_code, reply.text.lower())
        return reply

    def _explain(self, status: int, said: str) -> Failed:
        if status == 401:
            return self.refused()
        if status == 403:
            return self.not_allowed()
        if status == 402 or "insufficient_quota" in said:
            return self.no_credit()
        if status == 429:
            return self.limited()
        return self.busy() if status >= 500 else self.no_answer()


class OpenAI(ChatProvider):
    id, name, company, console = "openai", "OpenAI", "OpenAI", "the OpenAI platform"
    url = "https://api.openai.com/v1/"
    model = "gpt-6.1-terra"
    price = (1.0, 5.0)
    key_starts = ("sk-",)
    extra = {"store": False}


class Gemini(ChatProvider):
    """The free plan. If the person has turned on billing for their key, Google charges them and Compass can't see it."""
    id, name, company, console = "gemini", "Gemini", "Google", "Google AI Studio"
    url = "https://generativelanguage.googleapis.com/v1beta/openai/"
    model = "gemini-4-hydrogen"
    price = None
    key_starts = ("AIza", "AQ.")

    def limited(self) -> Failed:
        return Failed(503, "ai_busy", "You've reached the limit of Gemini's free plan. Try again later, or tomorrow.")

    def _explain(self, status: int, said: str) -> Failed:
        if status == 400 and "api key" in said:
            return self.refused()
        if status == 400 and "user location is not supported" in said:
            return Failed(400, "ai_region", "Google doesn't offer Gemini's free plan where you are. Pick another company.")
        return super()._explain(status, said)


PROVIDERS: dict[str, Provider] = {p.id: p for p in (Gemini(), OpenAI(), Claude())}


def belongs_elsewhere(key: str, provider: Provider) -> Provider | None:
    """The other company this key looks like it is from, so it is never sent to the wrong one."""
    fits = [(len(start), p) for p in PROVIDERS.values() for start in p.key_starts if key.startswith(start)]
    owner = max(fits, key=lambda fit: fit[0])[1] if fits else provider
    return None if owner is provider else owner
