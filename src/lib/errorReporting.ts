// Sends crashes and unexpected errors from players' phones to the database (table client_errors), so problems
// mid-game show up even when nobody reports them. Read them in the Supabase SQL editor:
//   select at, message, url, agent from client_errors order by at desc limit 50;
import { reportError } from "@/services/gameService";

const sent = new Set<string>();
let currentRoom: string | undefined;

export function setErrorRoom(roomId: string | undefined) {
  currentRoom = roomId;
}

export function report(error: unknown, extra = "") {
  const err = error instanceof Error ? error : new Error(typeof error === "string" ? error : JSON.stringify(error));
  const message = `${err.name}: ${err.message}${extra ? ` (${extra})` : ""}`.slice(0, 1000);
  if (sent.has(message) || sent.size > 20) return; // once per message, and a cap per page load
  sent.add(message);
  void reportError({
    message,
    stack: err.stack,
    url: window.location.pathname,
    roomId: currentRoom,
    agent: navigator.userAgent,
  });
}

let installed = false;

export function installErrorReporting() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (event) => {
    // a failed script or image load has no error object and isn't ours to fix
    if (event.error) report(event.error);
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    // game errors (not your turn, wrong PIN ...) are expected and already shown to the player
    if (reason && typeof reason === "object" && "name" in reason && reason.name === "BackendError") return;
    report(reason, "unhandled promise");
  });
}
