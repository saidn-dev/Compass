"""The companies whose AI a person can connect with their own key.

Each one knows its address, model, price and how its errors read. What is asked and how the answer is
checked is in ai.py, and is the same for all of them. The work is reading a short text into a fixed shape,
so each has its small, cheap model that keeps to a shape, on low effort. Models and prices were read from
the companies' own pages on 2026-12-26.
"""
import json
import re
import time
from abc import ABC, abstractmethod
from typing import Any

import anthropic
import httpx2
from pydantic import BaseModel, ValidationError

from app.routes import ApiError

MAX_TOKENS = 6000
OVERHEAD_TOKENS = 3000         # instructions and the answer's shape, on the high side
TIMEOUT_SECONDS = 90
RETRY_WAIT = 1                 # seconds before the one more try when a company is busy


class Failed(ApiError):
    """A request that gave no answer, in our own words. unsure: it may still have been billed.
    again: the same request may work in a moment."""

    def __init__(self, status: int, code: str, message: str, unsure: bool = False, again: bool = False) -> None:
        super().__init__(status, code, message)
        self.unsure = unsure
        self.again = again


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
    backups: tuple[str, ...] = ()  # models that step in when the first is busy or at its limit
    key_starts: tuple[str, ...] = ()

    def models(self) -> str:
        """Every model that may answer, for the person to read."""
        return ", or ".join((self.model, *self.backups))

    def fits(self, key: str) -> int:
        """How surely this key is one of theirs, 0 for no sign of it."""
        return max((len(start) for start in self.key_starts if key.startswith(start)), default=0)

    def instructions(self, prompt: str, shape: type[BaseModel]) -> str:
        """The instructions as they are sent."""
        return prompt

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
        return Failed(503, "ai_busy", f"{self.name} is busy right now. Try again in a few minutes.", again=True)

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
    model = "claude-haiku-5-5"
    price = (0.1, 0.5)  # for up to 100,000 tokens in; Compass never sends that many
    key_starts = ("sk-ant-",)

    def client(self, key: str) -> anthropic.Anthropic:
        return anthropic.Anthropic(api_key=key, base_url=self.url, timeout=TIMEOUT_SECONDS, max_retries=1)

    def check(self, key: str) -> None:
        try:
            self.client(key).models.list(limit=1)
        except anthropic.APIError as e:
            raise self._explain(e) from None

    def send(self, key: str, prompt: str, text: str, shape: type[BaseModel]) -> tuple[BaseModel | None, float]:
        try:
            reply = self.client(key).messages.parse(
                model=self.model, max_tokens=MAX_TOKENS, system=prompt, output_format=shape,
                output_config={"effort": "low"}, messages=[{"role": "user", "content": text}],
            )
        except anthropic.APIError as e:
            raise self._explain(e) from None
        except ValueError:  # cut-off or badly shaped JSON
            raise self.cut_off() from None
        cost = dollars(reply.usage.input_tokens, reply.usage.output_tokens, self.price)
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


# --- OpenAI, and everyone with an OpenAI-style address ---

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
    check_path = "models"  # a free page that only opens with a good key
    limit_field = "max_completion_tokens"
    extra: dict = {"reasoning_effort": "low"}  # more fields for the request

    def client(self, key: str) -> httpx2.Client:
        return httpx2.Client(base_url=self.url, timeout=TIMEOUT_SECONDS, headers={"Authorization": f"Bearer {key}"})

    def check(self, key: str) -> None:
        self._request(key, "GET", self.check_path)

    def which(self, model: str) -> dict:
        return {"model": model}

    def answer_format(self, shape: type[BaseModel]) -> dict:
        return {"type": "json_schema", "json_schema": {"name": shape.__name__, "strict": True, "schema": flat_schema(shape)}}

    def tries(self) -> tuple[str, ...]:
        """The models to ask, in order. Without a backup the same one gets a second try, if it was only busy."""
        return (self.model, *(self.backups or (self.model,)))

    def cost(self, usage: dict) -> float:
        return dollars(usage["prompt_tokens"], usage["completion_tokens"], self.price) if self.price else 0.0

    def send(self, key: str, prompt: str, text: str, shape: type[BaseModel]) -> tuple[BaseModel | None, float]:
        rest = {self.limit_field: MAX_TOKENS, **self.extra, "response_format": self.answer_format(shape),
                "messages": [{"role": "system", "content": self.instructions(prompt, shape)},
                             {"role": "user", "content": text}]}
        models = self.tries()
        for n, model in enumerate(models):
            try:
                reply = self._request(key, "POST", "chat/completions", {**self.which(model), **rest})
                break
            except Failed as e:
                # A limit is worth another try only on another model.
                if n + 1 == len(models) or not (e.again or (e.code == "ai_busy" and models[n + 1] != model)):
                    raise
                time.sleep(RETRY_WAIT)
        try:
            body = reply.json()
            cost = self.cost(body["usage"])
            choice = body["choices"][0]
            whole = choice["finish_reason"] == "stop" and choice["message"].get("content")
            if isinstance(whole, list):  # thinking and answer in separate parts
                whole = "".join(part["text"] for part in whole if part.get("type") == "text")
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
    model = "gpt-6-luna"
    price = (0.1, 0.5)
    key_starts = ("sk-proj-", "sk-svcacct-", "sk-")
    extra = {"reasoning_effort": "low", "store": False}


class Gemini(ChatProvider):
    """The free plan. If the person has turned on billing for their key, Google charges them and Compass can't see it."""
    id, name, company, console = "gemini", "Gemini", "Google", "Google AI Studio"
    url = "https://generativelanguage.googleapis.com/v1beta/openai/"
    model = "gemini-4-hydrogen"
    backups = ("gemini-3.5-flash-lite",)  # the free plan's limits are counted for each model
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


class GeminiPaid(Gemini):
    """The same address with billing on. A key doesn't say which plan it is on, so the page tells the person to check."""
    id = "gemini_paid"
    model = "gemini-3.5-flash-lite"
    backups = ()
    price = (0.3, 2.5)

    def cost(self, usage: dict) -> float:
        """Thinking is billed as output. Whatever isn't in completion_tokens is still in the total."""
        out = max(usage["completion_tokens"], usage.get("total_tokens", 0) - usage["prompt_tokens"])
        return dollars(usage["prompt_tokens"], out, self.price)

    def limited(self) -> Failed:
        return ChatProvider.limited(self)

    def _explain(self, status: int, said: str) -> Failed:
        if status == 400 and "user location is not supported" in said:
            return Failed(400, "ai_region", "Google doesn't offer Gemini where you are. Pick another company.")
        return super()._explain(status, said)


class Grok(ChatProvider):
    id, name, company, console = "grok", "Grok", "xAI", "the xAI console"
    url = "https://api.grok.com/v1/"
    model = "grok-4.3"
    price = (1.25, 2.5)
    key_starts = ("xai-",)


class Mistral(ChatProvider):
    id, name, company, console = "mistral", "Mistral", "Mistral", "the Mistral console"
    url = "https://api.mistral.ai/v1/"
    model = "mistral-5-flash"
    price = (0.21, 0.6)
    limit_field = "max_tokens"

    def fits(self, key: str) -> int:
        return 5 if re.fullmatch(r"[A-Za-z0-9]{32}", key) else 0


class DeepSeek(ChatProvider):
    """It promises JSON but no fixed shape, so the shape goes in the instructions and is checked here."""
    id, name, company, console = "deepseek", "DeepSeek", "DeepSeek", "the DeepSeek platform"
    url = "https://api.deepseek.com/"
    model = "deepseek-flash"
    price = (0.3, 1.2)  # its busy hours; the rest of the day is half that
    limit_field = "max_tokens"
    extra = {"thinking": {"type": "disabled"}}

    def fits(self, key: str) -> int:
        return 10 if re.fullmatch(r"sk-[0-9a-f]{32}", key) else 0

    def instructions(self, prompt: str, shape: type[BaseModel]) -> str:
        return f"{prompt}\n\nAnswer with one JSON object in exactly this JSON Schema, every field present:\n" \
               + json.dumps(flat_schema(shape), separators=(",", ":"))

    def answer_format(self, shape: type[BaseModel]) -> dict:
        return {"type": "json_object"}


class OpenRouter(ChatProvider):
    """One key for many companies' models. It moves to the backups by itself, and reports what a reply cost."""
    id, name, company, console = "openrouter", "OpenRouter", "OpenRouter", "OpenRouter"
    url = "https://openrouter.ai/api/v1/"
    model = "openai/gpt-6-luna"
    backups = ("anthropic/claude-haiku-5.5",)
    price = (0.2, 1.0)  # the dearest a request can be: twice the models' usual price
    key_starts = ("sk-or-",)
    check_path = "key"
    limit_field = "max_tokens"
    # Only companies that keep to the shape, and that don't collect the text.
    extra = {"reasoning": {"effort": "low"}, "provider": {"require_parameters": True, "data_collection": "deny",
                                                          "max_price": {"prompt": 0.2, "completion": 1.0}}}

    def which(self, model: str) -> dict:
        return {"models": [self.model, *self.backups]}

    def tries(self) -> tuple[str, ...]:
        return (self.model, self.model)

    def cost(self, usage: dict) -> float:
        return float(usage["cost"])

    def _request(self, key: str, method: str, path: str, body: dict | None = None) -> httpx2.Response:
        """It can answer 200 with an error inside, when a model fails after it was picked."""
        reply = super()._request(key, method, path, body)
        try:
            error = reply.json().get("error")
        except (ValueError, AttributeError):
            return reply
        if error:
            status = error.get("code") if isinstance(error, dict) else None
            raise self._explain(status if isinstance(status, int) else 502, str(error).lower())
        return reply

    def _explain(self, status: int, said: str) -> Failed:
        if status == 404:
            return Failed(400, "ai_failed", "OpenRouter has no model available for this right now. Try again later, and check "
                                            "that Privacy in your OpenRouter settings allows the models.")
        return super()._explain(status, said)


class OpenRouterFree(OpenRouter):
    id, name = "openrouter_free", "OpenRouter free models"
    model = "z-ai/glm-5.3:free"
    backups = ("prime-intellect/intellect-4:free", "particle-ai/particle-1:free")
    price = None
    extra = {"reasoning": {"effort": "low"}, "provider": {"require_parameters": True}}

    def cost(self, usage: dict) -> float:
        return 0.0

    def limited(self) -> Failed:
        return Failed(503, "ai_busy", "OpenRouter's free models are at their limit. Try again later, or tomorrow.")


PROVIDERS: dict[str, Provider] = {p.id: p for p in (
    Gemini(), GeminiPaid(), OpenRouterFree(), OpenRouter(), OpenAI(), Claude(), Mistral(), DeepSeek(), Grok())}


def belongs_elsewhere(key: str, provider: Provider) -> Provider | None:
    """The other company this key looks like it is from, so it is never sent to the wrong one."""
    owner = max(PROVIDERS.values(), key=lambda p: p.fits(key))
    return None if owner.fits(key) == provider.fits(key) else owner
