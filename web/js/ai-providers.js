// The companies whose AI can be connected, in the page's words. Their addresses, models and prices are on the server
// (ai_providers.py). Everything a person must know before saying yes to a company is here, so it can't differ by screen.

export const PROVIDERS = [
  {
    id: "gemini", name: "Gemini", company: "Google", line: "Free, up to a daily limit Google sets",
    keysPage: "https://aistudio.google.com/apikey", console: "Google AI Studio", looksLike: "AIza...",
    steps: ["with your Google account.", "Create an API key and copy it. Leave billing off."],
    cost: "Free, up to a daily limit Google sets. If you turn on billing for this key, Google charges you and Compass can't count or stop it.",
    warning: ["Google uses what you send on the free plan to improve its products, and people there may read it. It asks you not to send personal, sensitive or confidential information.",
      "Keep your description general: no names, places, health or anything private.",
      "You must be 18 or over. Don't use it in the EEA, Switzerland or the UK, where Google allows only its paid plan in apps."],
    keeps: "Google may keep and use it as described above.",
    agree: "I'm 18 or over, and I agree that what I type into an AI feature, with today's date, is sent to Google, which may use it to improve its products and let people there read it.",
    reminder: "Google may use and read what you send. Keep it general: no names, places, health or anything private.",
  },
  {
    id: "openai", name: "OpenAI", company: "OpenAI", line: "Your own key. OpenAI bills you.",
    keysPage: "https://platform.openai.com/api-keys", console: "the OpenAI platform", looksLike: "sk-...",
    steps: ["and add a little credit. A ChatGPT plan doesn't include this.", "Create a secret key and copy it."],
    cost: "OpenAI charges you for what you use. Compass stops at a monthly limit you set.",
    keeps: "OpenAI keeps requests for up to 30 days, longer if the law requires it, and doesn't train on them unless you opt in.",
    agree: "I agree that what I type into an AI feature, with today's date, is sent to OpenAI. OpenAI keeps requests for up to 30 days.",
  },
  {
    id: "claude", name: "Claude", company: "Anthropic", line: "Your own key. Anthropic bills you.",
    keysPage: "https://platform.claude.com/settings/keys", console: "the Claude Console", looksLike: "sk-ant-...",
    steps: ["and add a little credit.", "Choose Create key and copy it."],
    cost: "Anthropic charges you for what you use. Compass stops at a monthly limit you set.",
    keeps: "Anthropic keeps requests for 30 days.",
    agree: "I agree that what I type into an AI feature, with today's date, is sent to Anthropic. Anthropic keeps requests for 30 days.",
  },
];

export const providerOf = (id) => PROVIDERS.find((one) => one.id === id) ?? null;
