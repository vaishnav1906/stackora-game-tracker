import { useCallback, useEffect, useRef, useState } from "react";
import { getTable, subscribeToRoom, tick } from "@/services/gameService";
import type { Snapshot } from "@/types/table";

export type TableStatus = "idle" | "loading" | "ready" | "gone" | "error";

const POLL_MS = 4000;

/** True when a timer on the server may need to do something (auto-approve, out of time). */
export const hasTimers = (t: Snapshot | null) =>
  Boolean(
    t &&
      t.room.status === "playing" &&
      (t.room.shot_clock > 0 || (t.room.require_approval && t.room.approval_timeout > 0)),
  );

/**
 * Keeps one room's snapshot fresh. The server pushes a "changed" ping on every move (Realtime), and a slow
 * poll plus refetch-on-focus covers dropped connections, so a phone that slept catches up on its own.
 * When the table uses timers, the poll also asks the server to apply them, and a check is made right when
 * the current player's time runs out.
 */
export function useTable(roomId: string | null) {
  const [table, setTable] = useState<Snapshot | null>(null);
  const [status, setStatus] = useState<TableStatus>(roomId ? "loading" : "idle");
  const [error, setError] = useState<Error | null>(null);
  /** server clock minus this phone's clock, in ms */
  const [clockOffset, setClockOffset] = useState(0);
  const run = useRef(0);
  const inflight = useRef(false);
  const again = useRef(false);
  const latest = useRef<Snapshot | null>(null);

  const refresh = useCallback(async () => {
    if (!roomId) return;
    if (inflight.current) {
      again.current = true; // something changed while loading: load once more afterwards
      return;
    }
    inflight.current = true;
    const mine = run.current;
    const sentAt = Date.now();
    try {
      const next = await getTable(roomId);
      if (mine !== run.current) return;
      latest.current = next;
      setTable(next);
      setStatus(next ? "ready" : "gone");
      setError(null);
      if (next?.server_time) {
        const midpoint = (sentAt + Date.now()) / 2;
        setClockOffset(new Date(next.server_time).getTime() - midpoint);
      }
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

  const runTimers = useCallback(async () => {
    if (!roomId || !hasTimers(latest.current)) return;
    try {
      if (await tick(roomId)) await refresh();
    } catch {
      // the next poll tries again
    }
  }, [roomId, refresh]);

  useEffect(() => {
    run.current += 1;
    inflight.current = false;
    again.current = false;
    latest.current = null;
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
      if (document.visibilityState !== "visible") return;
      void refresh();
      void runTimers();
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
  }, [roomId, refresh, runTimers]);

  // check right when the player on the clock runs out of time (plus a moment for clocks that disagree)
  const deadline = table?.turn?.deadline ?? null;
  useEffect(() => {
    if (!deadline) return;
    const wait = new Date(deadline).getTime() - (Date.now() + clockOffset) + 800;
    if (wait > 10 * 60 * 1000) return;
    const id = window.setTimeout(() => void runTimers(), Math.max(0, wait));
    return () => window.clearTimeout(id);
  }, [deadline, clockOffset, runTimers]);

  return { table, status, error, refresh, clockOffset };
}
