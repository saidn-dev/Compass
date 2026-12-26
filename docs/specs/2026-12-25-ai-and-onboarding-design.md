# AI and the five-screen onboarding

Date: 2026-12-25. Approved by Said as a plan. It started with Claude keys only; later the same day he
asked for a free Gemini choice and other tokens too, which are built: see "Which company".

## The idea

Onboarding goes from 14 screens to 5, and every question names the feature it powers. A person
who connects an AI with their own key can describe their life in a few sentences instead; Compass
fills the screens in and they check them. Everything works without a key.

## The five screens

| Screen | Asks | Powers |
|---|---|---|
| 1. Focus | the areas, and the one thing to improve first | what the brief leads with |
| 2. Your day | sleep, work and fixed times, drawn on one 24-hour dial | bedtime, energy forecast, work balance, free hours |
| 3. Goals | one list: name, date, hours needed, topics, projects | study plan, topic reviews, day plan |
| 4. Last night | bed and wake times | Sleep has something to show on day one |
| 5. Your first plan | nothing: check the plan | tomorrow laid out, first session ready |

The AI step sits after Focus, is optional, and is also in Settings. Later, Compass asks at most
one question a day, and only when the answer unlocks something. What it learns from the logs it
asks people to confirm.

## The day plan (Python, no AI)

`server/app/day_plan.py` puts study sessions into the free hours of a day, at the person's best
time, and warns early when a deadline won't fit. Fixed times are `Settings.commitments`. The plan
is worked out on each read and never saved. Version 1 places study only: work hours that vary
have no daily amount to place yet.

## AI: who decides what

Python works out every number and checks everything the AI returns. AI only reads what people
wrote, words things, and suggests. Nothing it suggests is saved until the person confirms. With no
key, no credit, no internet or the monthly cap reached, the rule-based version shows.

| Feature | Model | State |
|---|---|---|
| Setup from a description | the connected company's | built |
| Topics from a pasted course outline | the connected company's | built |
| Replan the day, week's story, questions about your data | Claude Opus 5.6 | later |
| Wording of the daily brief | Claude Haiku 5.5 | later |

## Which company

The person picks one; none is picked for them. Its name appears only then. `server/app/ai_providers.py` has the addresses,
models and prices, `web/js/ai-providers.js` the words a person reads before agreeing.

| Choice | Model | Cost | What the company does with the text |
|---|---|---|---|
| Gemini, free | `gemini-4-hydrogen` | none, up to Google's daily limit | uses it to improve its products; people may read it |
| OpenRouter, free models | `z-ai/glm-5.3:free`, then `prime-intellect/intellect-4:free`, `particle-ai/particle-1:free` | none, up to OpenRouter's daily limit | passes it to the company running the model, which may keep it and train on it |
| OpenRouter, own key | `openai/gpt-6-luna`, then `anthropic/claude-haiku-5.5` | $0.10 in, $0.50 out | passes it only to hosts it lists as not collecting it |
| OpenAI, own key | `gpt-6-luna` | $0.10 in, $0.50 out | keeps it up to 30 days, no training by default |
| Claude, own key | `claude-haiku-5-5` | $0.10 in, $0.50 out | keeps it 30 days |
| Mistral, own key | `mistral-5-flash` | $0.21 in, $0.60 out | may train on it, on the free plan by default; opt out in its console |
| DeepSeek, own key | `deepseek-flash` | $0.30 in, $1.20 out (its busy hours) | stores it in China; its policy lets it train on it |
| Grok, own key | `grok-4.3` | $1.25 in, $2.50 out | keeps it 30 days, no training without permission |

Costs are for a million tokens. Models, prices and policies were read on the companies' own pages on 2026-12-26.

- The work is reading a short text into a fixed shape, so each company has its small, cheap model on low effort (thinking off
  on DeepSeek). The dearer models used before cost 10 to 40 times more for the same job.
- Fewer failed requests: OpenRouter moves to its next model by itself; Gemini moves to `gemini-3.5-flash-lite` at a limit, since
  the free limits are counted for each model; anywhere else a busy company gets one more try. A request that may have been
  billed is never sent twice.
- DeepSeek promises JSON but no fixed shape, so the shape is in its instructions. Every answer is checked here, whoever sent it.
- OpenRouter's key is checked on `/key`: its model list opens without one. Spending is what each reply says it cost.
- One key at a time. Changing company deletes the old key and asks for a new yes, but only once the new key works.
- It can be changed at any point: "Choose a different AI" in the setup, "Change AI" in Settings (`web/js/ai-panel.js`).
- A key that looks like another company's is refused before anything is sent.
- Gemini's warning stays in plain sight, never folded. Google's terms (read 2026-12-25) say not to send personal information
  on the free plan, 18 or over only, and paid plans only for apps offered in the EEA, Switzerland and the UK. They also say the
  API is for developers and professional use, not consumers: settle this before Compass is offered to the public.
- If billing is on for a Gemini key, Google charges for it and Compass can't tell, so its cap doesn't cover it. The screen says so.

## The key

- Added, replaced and removed on the laptop, or online by whoever is signed in. A phone on the home Wi-Fi can't, even signed in.
- Tested with a free request (the model list) before it is saved. That request does not show
  whether the account has credit; the first real request does.
- Kept in the system's password store. Where there is none, in `compass-ai.json`: git-ignored,
  owner-only. On Windows the owner-only part does not apply, but Windows has a password store.
- Never sent to the page, and never in Settings, backups, demo data, logs or error messages.
- "Delete all data" removes the key, the consent and the usage record too.

## Privacy

- Nothing is sent without a key and an explicit yes to what is sent and to whom.
- Every feature can show exactly what it would send, without sending it.
- Setup and topics send only the text typed or pasted, and today's date. No logs, no notes.
- Notes are never sent unless the person turns that on (for the later features).
- Consent text must say what the picked company does with the text. For Claude: Anthropic keeps requests for 30 days.
- When the AI screen ships, the welcome line "Nothing is sent anywhere" becomes: "Your data stays
  on this laptop. Only if you connect an AI are the parts you agree to sent to" and the company picked.

## Cost

The customer pays the company directly; Gemini's free plan and OpenRouter's free models have no bill. Compass keeps a monthly cap (default $2) and counts what
each reply reports. Before a request it sets aside the most that request could cost and refuses it
if that would pass the cap. The count is Compass's own estimate; the company's own site has the bill.

## Order

1. Server: key, consent, cap, setup, topics (Claude); day plan and fixed times (OpenCode).
2. Study, Work and Insights in marble, then Gaia's motion (Da-vinci is back on 30 December).
3. The five screens, with Da-vinci designing the "Your day" dial.
4. The AI screens, then the later features in the table.
