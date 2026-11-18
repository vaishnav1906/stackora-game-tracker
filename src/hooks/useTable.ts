import { useCallback, useEffect, useRef, useState } from "react";
import { getTable, subscribeToRoom } from "@/services/gameService";
import type { Snapshot } from "@/types/table";

export type TableStatus = "idle" | "loading" | "ready" | "gone" | "error";

const POLL_MS = 4000;

/**
 * Keeps one room's snapshot fresh. The server pushes a "changed" ping on every move (Realtime), and a slow
 * poll plus refetch-on-focus covers dropped connections, so a phone that slept catches up on its own.
 */
export function useTable(roomId: string | null) {
  const [table, setTable] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<TableStatus>(roomId ? "loading" : "idle");
  const [error, setError] = useState<Error | null>(null);
  const run = useRef(0);
  const inflight = useRef(false);
  const again = useRef(false);

  const refresh = useCallback(async () => {
    if (!roomId) return;
    if (inflight.current) {
      again.current = true; // something changed while loading: load once more afterwards
      return;
    }
    inflight.current = true;
    const mine = run.current;
    try {
      const next = await getTable(roomId);
      if (mine !== run.current) return;
      setTable(next);
      setStatus(next ? "ready" : "gone");
      setError(null);
    } catch (err) {
      if (mine !== run.current) return;
      setError(err instanceof Error ? err : new Error("Unable to load the table."));
      setStatus((s) => (s === "ready" ? s : "error")); // keep showing the last good table
    } finally {
      inflight.current = false;
      if (again.current && mine === run.current) {
        again.current = false;
        void refresh();
      }
    }
  }, [roomId]);

  useEffect(() => {
    run.current += 1;
    inflight.current = false;
    again.current = false;
    setTable(null);
    setError(null);
    if (!roomId) {
      setStatus("idle");
      return;
    }
    setStatus("loading");
    void refresh();

    let unsubscribe = () => {};
    try {
      unsubscribe = subscribeToRoom(roomId, () => void refresh());
    } catch {
      // polling alone still works
    }
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const wake = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    window.addEventListener("online", wake);

    return () => {
      run.current += 1;
      unsubscribe();
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
      window.removeEventListener("online", wake);
    };
  }, [roomId, refresh]);

  return { table, status, error, refresh };
}
