// Offline table mode: one device runs the whole game. The players' seats (and their private tokens) are kept on
// this device, so it can act for whoever's turn it is ("pass the phone").
import type { Session } from "@/types/table";

const MODE_KEY = "stackora.offline";
const SEATS_KEY = "stackora.offline.seats";

function storage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function isOfflineMode() {
  return storage()?.getItem(MODE_KEY) === "1";
}

export function saveOfflineMode(on: boolean) {
  try {
    if (on) storage()?.setItem(MODE_KEY, "1");
    else storage()?.removeItem(MODE_KEY);
  } catch {
    // private mode: offline mode lasts until the page closes
  }
}

type Seats = Record<string, Session>;

function loadSeats(): Seats {
  try {
    const parsed = JSON.parse(storage()?.getItem(SEATS_KEY) ?? "{}") as Seats;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveSeat(seat: Session) {
  const seats = loadSeats();
  seats[seat.playerId] = seat;
  try {
    storage()?.setItem(SEATS_KEY, JSON.stringify(seats));
  } catch {
    // nothing else to do
  }
}

/** The seat of a player at the offline table, if this device holds it. */
export function seatFor(playerId: string | null | undefined): Session | null {
  if (!playerId) return null;
  return loadSeats()[playerId] ?? null;
}

/** Forget the seats of other tables (keeps storage small). */
export function keepSeatsOf(roomId: string) {
  const seats = Object.fromEntries(Object.entries(loadSeats()).filter(([, s]) => s.roomId === roomId));
  try {
    storage()?.setItem(SEATS_KEY, JSON.stringify(seats));
  } catch {
    // nothing else to do
  }
}

/**
 * Make sure the offline engine is downloaded and saved by the app (so it works later with no network): loads it
 * once, and asks the service worker to keep the files this page uses.
 */
export async function warmOfflineCache() {
  const urls = new Set<string>(["/"]);
  document.querySelectorAll<HTMLScriptElement>("script[src]").forEach((s) => urls.add(s.src));
  document.querySelectorAll<HTMLLinkElement>("link[rel=stylesheet],link[rel=modulepreload]").forEach((l) => urls.add(l.href));
  performance
    .getEntriesByType("resource")
    .map((e) => e.name)
    .filter((u) => u.startsWith(window.location.origin) && u.includes("/assets/"))
    .forEach((u) => urls.add(u));
  await Promise.all([...urls].map((u) => fetch(u, { cache: "reload" }).catch(() => undefined)));
}
