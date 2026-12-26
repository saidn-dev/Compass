// The companies whose AI can be connected, in the page's words. Their addresses, models and prices are on the server
// (ai_providers.py). Everything a person must know before saying yes to a company is here, so it can't differ by screen.
// What each one keeps was read on its own pages on 2026-12-26.

const PAID = (company) => `${company} charges you for what you use, usually well under a cent each time. Compass stops at a monthly limit you set.`;
const SENT = "I agree that what I type into an AI feature, with today's date, is sent to";

// One entry for each plan. Entries with the same brand are one choice, which opens into its plans.
export const PROVIDERS = [
  {
    id: "gemini", logo: "gemini.png", brand: "Gemini", plan: "Free", company: "Google", line: "Up to a daily limit", free: true,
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
    id: "gemini_paid", logo: "gemini.png", brand: "Gemini", plan: "Paid", company: "Google", line: "Pay as you go",
    keysPage: "https://aistudio.google.com/apikey", console: "Google AI Studio", looksLike: "AIza...",
    steps: ["with your Google account.", "Create an API key, choose Set up billing for its project, then copy the key."],
    cost: `${PAID("Google")} Google usually asks for at least $5 up front.`,
    warning: ["Billing must be on for this key. Without it Google's free plan applies: Google may use what you send, and people there may read it.",
      "With billing on, Google doesn't use what you send to improve its products. It keeps it for a limited time to catch misuse.",
      "You must be 18 or over."],
    keeps: "With billing on, Google keeps it for a limited time to catch misuse and doesn't use it to improve its products.",
    agree: "I'm 18 or over, and I agree that what I type into an AI feature, with today's date, is sent to Google. Billing is on for my key.",
    reminder: "Keep billing on for this key in Google AI Studio. Without it, Google may use and read what you send.",
  },
  {
    id: "openrouter_free", logo: "openrouter.svg", brand: "OpenRouter", plan: "Free", company: "OpenRouter", line: "Up to a daily limit", free: true,
    keysPage: "https://openrouter.ai/settings/keys", console: "OpenRouter", looksLike: "sk-or-...",
    steps: ["and allow free models under Privacy in its settings.", "Create an API key and copy it."],
    cost: "Free, up to a daily limit OpenRouter sets. Compass asks only models that cost nothing.",
    warning: ["OpenRouter passes what you send to the company running the free model. That company may keep it and train its AI on it.",
      "Keep your description general: no names, places, health or anything private."],
    keeps: "OpenRouter doesn't store it unless you opt in, but the company running the free model may.",
    agree: `${SENT} OpenRouter and passed to the company running the free model, which may keep it and train on it.`,
    reminder: "The company running the free model may keep what you send and train on it. Keep it general: no names, places, health or anything private.",
  },
  {
    id: "openrouter", logo: "openrouter.svg", brand: "OpenRouter", plan: "Paid", company: "OpenRouter", line: "Pay as you go",
    keysPage: "https://openrouter.ai/settings/keys", console: "OpenRouter", looksLike: "sk-or-...",
    steps: ["and add a little credit.", "Create an API key and copy it."],
    cost: PAID("OpenRouter"),
    keeps: "OpenRouter doesn't store it unless you opt in. It passes it to a company running the model, and Compass allows only ones OpenRouter lists as not collecting it.",
    agree: `${SENT} OpenRouter and passed to a company running the model. Compass allows only ones OpenRouter lists as not collecting it.`,
  },
  {
    id: "openai", logo: "openai.svg", brand: "OpenAI", company: "OpenAI", line: "Pay as you go",
    keysPage: "https://platform.openai.com/api-keys", console: "the OpenAI platform", looksLike: "sk-...",
    steps: ["and add a little credit. A ChatGPT plan doesn't include this.", "Create a secret key and copy it."],
    cost: PAID("OpenAI"),
    keeps: "OpenAI keeps requests for up to 30 days, longer if the law requires it, and doesn't train on them unless you opt in.",
    agree: `${SENT} OpenAI. OpenAI keeps requests for up to 30 days.`,
  },
  {
    id: "claude", logo: "claude.svg", brand: "Claude", company: "Anthropic", line: "Pay as you go",
    keysPage: "https://platform.claude.com/settings/keys", console: "the Claude Console", looksLike: "sk-ant-...",
    steps: ["and add a little credit.", "Choose Create key and copy it."],
    cost: PAID("Anthropic"),
    keeps: "Anthropic keeps requests for 30 days.",
    agree: `${SENT} Anthropic. Anthropic keeps requests for 30 days.`,
  },
  {
    id: "mistral", logo: "mistral.svg", brand: "Mistral", company: "Mistral", line: "Pay as you go",
    keysPage: "https://console.mistral.ai/api-keys", console: "the Mistral console", looksLike: "32 letters and digits",
    steps: ["and choose a plan.", "Create a key and copy it."],
    cost: PAID("Mistral"),
    keeps: "Mistral may train its AI on what you send, on its free plan by default. You can opt out in its console.",
    agree: `${SENT} Mistral, which may train its AI on it unless I opt out in its console.`,
  },
  {
    id: "deepseek", logo: "deepseek.svg", brand: "DeepSeek", company: "DeepSeek", line: "Pay as you go",
    keysPage: "https://platform.deepseek.com/api_keys", console: "the DeepSeek platform", looksLike: "sk-...",
    steps: ["and add a little credit.", "Create an API key and copy it."],
    cost: PAID("DeepSeek"),
    warning: ["DeepSeek stores what you send in China, and its policy lets it train its AI on it.",
      "Keep your description general: no names, places, health or anything private."],
    keeps: "DeepSeek may keep and use it as described above. Its policy gives you a right to opt out of training.",
    agree: `${SENT} DeepSeek, which stores it in China and may train its AI on it.`,
    reminder: "DeepSeek may keep what you send and train on it. Keep it general: no names, places, health or anything private.",
  },
  {
    id: "grok", logo: "grok.svg", brand: "Grok", company: "xAI", line: "Pay as you go",
    keysPage: "https://console.x.ai", console: "the xAI console", looksLike: "xai-...",
    steps: ["and add a little credit.", "Create an API key and copy it."],
    cost: PAID("xAI"),
    keeps: "xAI keeps requests for 30 days and doesn't train on them without your permission.",
    agree: `${SENT} xAI. xAI keeps requests for 30 days.`,
  },
];

// What is picked first. plans: the entries behind it, more than one where there is a free and a paid way.
export const BRANDS = [...new Set(PROVIDERS.map((one) => one.brand))].map((name) => {
  const plans = PROVIDERS.filter((one) => one.brand === name);
  return { name, logo: plans[0].logo, plans, line: plans.length > 1 ? "Free or pay as you go" : plans[0].line };
});
export const brandOf = (id) => BRANDS.find((brand) => brand.plans.some((one) => one.id === id))?.name ?? null;
export const hasPlans = (name) => (BRANDS.find((brand) => brand.name === name)?.plans.length ?? 0) > 1;
// Picking a brand: with one plan that is the answer, otherwise the plan is still open. Another company, another yes.
export const pickBrand = (name) => ({ brand: name, company: hasPlans(name) ? null : BRANDS.find((brand) => brand.name === name).plans[0].id, agreed: false });
export const PICK_PLAN = "Pick free or paid first.";
export const fullName = (one) => (one.plan ? `${one.brand} (${one.plan.toLowerCase()})` : one.brand);

// The company's logo (icons/ai/README.md). The name is always beside it.
export const markOf = ({ logo }) => `<span class="ai-mark" aria-hidden="true"><img src="icons/ai/${logo}" alt="" data-logo="${logo}"></span>`;
// A request can cost a small part of a cent, which $0.00 would hide.
export const spentText = (spent) => (spent > 0 && spent < 0.01 ? "under $0.01" : `$${spent.toFixed(2)}`);
export const providerOf = (id) => PROVIDERS.find((one) => one.id === id) ?? null;

// Online (always https) whoever is here has signed in, so a key can be added there too. Not over home Wi-Fi.
const online = () => location.protocol === "https:";
export const canAddKey = () => online() || ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname);
export const keyPlace = () => (online() ? "your own Compass server" : "this laptop");

export const termsTitle = (one) => (one.free ? `Before you use ${one.brand}'s free plan` : `Before you connect ${one.brand}`);
// What is said in plain sight before the yes, as [icon, words].
export const termsOf = (one) => [
  ...(one.warning ?? []).map((line, i) => [["eye", "message", "alert"][i], line]),
  ["money", one.cost],
  ...(one.warning ? [] : [["clock", one.keeps]]),
];
export const GETS = "The text you type into an AI feature, today's date and Compass's instructions. Not your logs, notes or saved times.";
export const stepsOf = (one) => [
  `Sign in to <a href="${one.keysPage}" target="_blank" rel="noopener noreferrer">${one.console}</a> ${one.steps[0]}`,
  one.steps[1], "Paste it here."];
