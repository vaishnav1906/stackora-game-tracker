// This phone's own preferences (not shared with the table).
/** voice: say moves out loud (only the host's phone, the table display and an offline table ever speak). null = on. */
export type Prefs = { sound: boolean; vibrate: boolean; keepAwake: boolean; voice: boolean | null };

const KEY = "stackora.prefs";
const DEFAULTS: Prefs = { sound: true, vibrate: true, keepAwake: true, voice: null };

export function loadPrefs(): Prefs {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as Partial<Prefs> | null;
    return { ...DEFAULTS, ...(parsed && typeof parsed === "object" ? parsed : {}) };
  } catch {
    return DEFAULTS;
  }
}

export function savePrefs(prefs: Prefs) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // private mode: the choice lasts until the page closes
  }
  window.dispatchEvent(new Event("stackora-prefs"));
}
