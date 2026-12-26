// Talks to the server. The only file that calls fetch().
// Every function returns the JSON the server sent back, or throws an ApiError.

// An error from the server, e.g. { code: "invalid", message: "Choose up to 3 modules." }
export class ApiError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// The one helper everything else uses.
// Sends JSON when there is a body (the server refuses writes without that header).
async function request(method, path, body, extraHeaders = {}) {
  const options = { method, headers: { ...extraHeaders } };
  if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(path, options);
  } catch {
    throw new ApiError("network", "Can't reach the Compass server. Is it still running?");
  }

  const data = await response.json().catch(() => null);
  // A phone whose sign-in ran out (or whose passcode was changed) goes back to sign in.
  if (response.status === 401 && data?.error?.code === "signed_out") {
    location.replace("/login.html");
  }
  if (!response.ok) {
    const error = data && data.error;
    throw new ApiError(
      error ? error.code : "http_" + response.status,
      error ? error.message : `The server answered with error ${response.status}.`,
    );
  }
  if (method !== "GET") told();
  return data;
}

// Told after anything is saved, so the menu can ask for today's marks again.
let told = () => {};
export const onSaved = (fn) => { told = fn; };

export const getAreas = () => request("GET", "/api/areas");
export const getNav = (date) => request("GET", `/api/nav?date=${date}`);
export const getPlan = (date) => request("GET", `/api/plan?date=${date}`);
export const getSettings = () => request("GET", "/api/settings");
// Only the settings that changed, so a page left open elsewhere can't undo the rest.
export const patchSettings = (changes) => request("PATCH", "/api/settings", changes);
export const postOnboarding = (ids) => request("POST", "/api/onboarding", { modules: ids });
export const getSleepSuggestion = (answers) => request("POST", "/api/sleep/suggestion", answers);
export const getDashboard = (date) => request("GET", `/api/dashboard?date=${date}`);
export const getInsights = (date) => request("GET", `/api/insights?date=${date}`);
export const getFocus = (date) => request("GET", `/api/focus?date=${date}`);
export const getDay = (date) => request("GET", `/api/days/${date}`);
// Only the fields that changed; habits are merged one by one.
export const patchDay = (date, changes) => request("PATCH", `/api/days/${date}`, changes);
// session: { area, task, minutes, ended_at }; both answer with the whole day.
export const postSession = (date, session) => request("POST", `/api/days/${date}/sessions`, session);
export const changeSession = (date, id, changes) => request("PATCH", `/api/days/${date}/sessions/${encodeURIComponent(id)}`, changes);
export const deleteSession = (date, id) => request("DELETE", `/api/days/${date}/sessions/${encodeURIComponent(id)}`);
// The optional AI. Setup and topics answer with a draft and save nothing; preview: true shows what would be sent and sends nothing.
// The key and the cap can only be changed on the computer Compass runs on.
export const getAi = () => request("GET", "/api/ai");
// agreed: true only once the person said yes to what is sent and to whom; the server refuses the key without it.
// provider: "gemini", "openai" or "claude". The key is only ever sent to that company.
export const putAiKey = (provider, key, agreed) => request("PUT", "/api/ai/key", { provider, key, agreed });
export const deleteAiKey = () => request("DELETE", "/api/ai/key");
export const putAiCap = (dollars) => request("PUT", "/api/ai/cap", { monthly_cap: dollars });
export const postAiSetup = (text, today, preview = false) => request("POST", "/api/ai/setup", { text, today, preview });
export const postAiTopics = (text, today, preview = false) => request("POST", "/api/ai/topics", { text, today, preview });
// answer: { goal, topic, rating, date }; replies with the settings.
export const rateTopic = (answer) => request("POST", "/api/study/review", answer);
export const exportData = () => request("GET", "/api/export");
export const importData = (backup) => request("POST", "/api/import", backup);
export const deleteAll = () => request("DELETE", "/api/data", undefined, { "X-Confirm": "delete-all" });
