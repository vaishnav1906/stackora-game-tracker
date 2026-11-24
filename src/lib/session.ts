import type { Session } from "@/types/table";

const SESSION_KEY = "stackora.session.v2";
const NAME_KEY = "stackora.name";
// older versions kept an unauthenticated copy of the room and player here
const LEGACY_KEYS = ["stackora.currentRoom", "stackora.currentPlayer"];

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isSession(value: unknown): value is Session {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return ["roomId", "playerId", "token", "code", "name"].every((k) => typeof v[k] === "string" && v[k] !== "");
}

export function loadSession(): Session | null {
  const s = storage();
  if (!s) return null;
  try {
    LEGACY_KEYS.forEach((key) => s.removeItem(key));
    const parsed: unknown = JSON.parse(s.getItem(SESSION_KEY) ?? "null");
    return isSession(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session) {
  try {
    storage()?.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // storage can be unavailable (private mode); the game still works until the page is closed
  }
}

export function clearSession() {
  try {
    storage()?.removeItem(SESSION_KEY);
  } catch {
    // nothing to clear
  }
}

export function loadName(): string {
  try {
    return storage()?.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveName(name: string) {
  try {
    storage()?.setItem(NAME_KEY, name);
  } catch {
    // not important
  }
}
