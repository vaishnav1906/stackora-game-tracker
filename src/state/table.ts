import { createContext, useContext } from "react";
import type { TableStatus } from "@/hooks/useTable";
import type { PendingAction, Session, Snapshot, TablePlayer } from "@/types/table";

export type TableContextValue = {
  /** This device's seat, if it has one. */
  session: Session | null;
  table: Snapshot | null;
  status: TableStatus;
  error: Error | null;
  me: TablePlayer | null;
  /** The host or a co-host: can run the table. */
  isHost: boolean;
  /** The host themself (only they can appoint co-hosts). */
  isOwner: boolean;
  /** Server clock minus this phone's clock, in ms (for countdowns). */
  clockOffset: number;
  /** One device runs the whole table (offline mode). */
  offline: boolean;
  /** Who this device acts as right now: its own seat online; offline, whoever's turn it is. */
  actingSession: Session | null;
  actingPlayer: TablePlayer | null;
  isMyTurn: boolean;
  myPending: PendingAction | null;
  refresh: () => Promise<void>;
  /** Remember a seat (after creating or joining a room). */
  sit: (session: Session) => void;
  /** Forget the seat on this device (does not tell the server). */
  stand: () => void;
};

export const TableCtx = createContext<TableContextValue | null>(null);

export function useTableContext() {
  const ctx = useContext(TableCtx);
  if (!ctx) throw new Error("useTableContext must be used inside <TableProvider>");
  return ctx;
}
