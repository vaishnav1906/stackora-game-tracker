import { ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { useTable } from "@/hooks/useTable";
import { setErrorRoom } from "@/lib/errorReporting";
import { clearSession, loadSession, saveSession } from "@/lib/session";
import type { Session } from "@/types/table";
import { TableCtx, TableContextValue } from "./table";

export function TableProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadSession());
  const { table, status, error, refresh, clockOffset } = useTable(session?.roomId ?? null);

  useEffect(() => setErrorRoom(session?.roomId), [session?.roomId]);

  const sit = useCallback((next: Session) => {
    saveSession(next);
    setSession(next);
  }, []);

  const stand = useCallback(() => {
    clearSession();
    setSession(null);
  }, []);

  // The room was deleted (or never existed): forget the stale seat.
  useEffect(() => {
    if (session && status === "gone") stand();
  }, [session, status, stand]);

  const value = useMemo<TableContextValue>(() => {
    const me = table?.players.find((p) => p.id === session?.playerId) ?? null;
    return {
      session,
      table,
      status,
      error,
      me,
      isHost: Boolean(me?.is_host || me?.is_cohost),
      isOwner: Boolean(me?.is_host),
      clockOffset,
      isMyTurn: Boolean(me && table?.game.turn_id === me.id),
      myPending: table?.pending.find((a) => a.player_id === session?.playerId) ?? null,
      refresh,
      sit,
      stand,
    };
  }, [session, table, status, error, refresh, sit, stand, clockOffset]);

  // Removed from the table by the host (or left): the seat is no longer valid.
  useEffect(() => {
    if (session && status === "ready" && table && !value.me) stand();
  }, [session, status, table, value.me, stand]);

  return <TableCtx.Provider value={value}>{children}</TableCtx.Provider>;
}
