import { createClient } from "@supabase/supabase-js";
import { createLocalBackend } from "@/lib/localBackend";
import { isOfflineMode } from "@/lib/offline";

/**
 * The app talks to one of two backends through this small interface:
 *  - Supabase (production): RPC calls plus a Realtime broadcast channel per room.
 *  - A local HTTP server (`npm run dev:local`): the same SQL engine running in-process, for development and
 *    for playing on a home network without a Supabase project.
 *  - The offline table: the same SQL engine inside this device's browser (see localBackend.ts).
 */
export type Backend = {
  kind: "supabase" | "http" | "local";
  rpc: <T = unknown>(name: string, args?: Record<string, unknown>) => Promise<T>;
  /** Calls `onChange` whenever the room changes. Returns an unsubscribe function. */
  subscribe: (roomId: string, onChange: () => void) => () => void;
};

/** A server-side rule violation. `code` is the engine's short error name, e.g. "not_your_turn". */
export class BackendError extends Error {
  constructor(
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "BackendError";
  }
}

const CODE_PATTERN = /^[a-z][a-z0-9_]*$/;

// what browsers say when the request never reached the server (Chrome, Firefox, Safari)
const NETWORK_PATTERN = /failed to fetch|networkerror|load failed|network request failed|fetch failed/i;

export function toBackendError(message: string | undefined): BackendError {
  const text = (message ?? "").trim() || "request_failed";
  if (NETWORK_PATTERN.test(text)) return new BackendError("network_error", text);
  return new BackendError(CODE_PATTERN.test(text) ? text : "request_failed", text);
}

function supabaseBackend(url: string, anonKey: string): Backend {
  const client = createClient(url, anonKey, { auth: { persistSession: false } });
  return {
    kind: "supabase",
    async rpc<T>(name: string, args: Record<string, unknown> = {}) {
      const { data, error } = await client.rpc(name, args);
      if (error) throw toBackendError(error.message);
      return data as T;
    },
    subscribe(roomId, onChange) {
      const channel = client
        .channel(`room:${roomId}`)
        .on("broadcast", { event: "changed" }, () => onChange())
        .subscribe();
      return () => {
        void client.removeChannel(channel);
      };
    },
  };
}

function httpBackend(baseUrl: string): Backend {
  const base = baseUrl.replace(/\/$/, "");
  return {
    kind: "http",
    async rpc<T>(name: string, args: Record<string, unknown> = {}) {
      let res: Response;
      try {
        res = await fetch(`${base}/rpc/${name}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(args),
        });
      } catch {
        throw new BackendError("network_error", "Could not reach the table server.");
      }
      const body = (await res.json().catch(() => null)) as { result?: T; error?: string } | null;
      if (!res.ok || body?.error) throw toBackendError(body?.error);
      return (body?.result ?? null) as T;
    },
    subscribe(roomId, onChange) {
      const source = new EventSource(`${base}/events/${roomId}`);
      source.onmessage = () => onChange();
      return () => source.close();
    },
  };
}

/** "auto" means: the same machine that served this page, on the local server's port (works from phones too). */
export function resolveLocalUrl(value: string, location: Pick<Location, "protocol" | "hostname"> = window.location) {
  if (value !== "auto") return value;
  const port = (import.meta.env.VITE_BACKEND_PORT as string | undefined) ?? "8787";
  return `${location.protocol}//${location.hostname}:${port}`;
}

let backend: Backend | null | undefined;

/** The configured backend, or null when neither Supabase nor a local server is configured. */
export function getBackend(): Backend | null {
  if (backend !== undefined) return backend;
  if (isOfflineMode()) {
    backend = createLocalBackend({ dataDir: "idb://stackora-offline" });
    return backend;
  }
  const localUrl = import.meta.env.VITE_BACKEND_URL as string | undefined;
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  // "publishable key" is Supabase's newer name for the anon key; Lovable and the dashboard use either spelling
  const supabaseKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as
    | string
    | undefined;

  if (localUrl) backend = httpBackend(resolveLocalUrl(localUrl));
  else if (supabaseUrl && supabaseKey) backend = supabaseBackend(supabaseUrl, supabaseKey);
  else backend = null;
  return backend;
}

/** Pick the backend again on next use (after switching offline mode on or off). */
export function resetBackend() {
  backend = undefined;
}

/** For tests: swap in a fake backend (or null to simulate a missing configuration). */
export function setBackendForTests(next: Backend | null | undefined) {
  backend = next;
}
