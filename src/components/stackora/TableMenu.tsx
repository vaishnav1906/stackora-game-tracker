import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { friendlyError, netResult } from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import { leaveRoom } from "@/services/gameService";
import { useTableContext } from "@/state/table";
import { ListOrdered } from "lucide-react";
import { useNavigate } from "react-router-dom";

const signed = (n: number) => (n > 0 ? `+${n.toLocaleString()}` : n.toLocaleString());

/** Standings, the table log, and a way to leave. Available to every player. */
export function TableMenu() {
  const { table, session, me, isHost, stand } = useTableContext();
  const nav = useNavigate();
  if (!table) return null;

  const standings = [...table.players].sort((a, b) => b.balance - a.balance);
  const log = [...table.log].reverse();

  const leave = async () => {
    if (!session) return;
    if (!window.confirm("Leave the table? Any chips you've put in the pot stay there.")) return;
    try {
      await leaveRoom(session);
      stand();
      nav("/");
    } catch (err) {
      toast({ title: "Could not leave", description: friendlyError(err) });
    }
  };

  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          aria-label="Table menu"
          className="grid h-10 w-10 place-items-center rounded-full bg-surface border border-border hover:bg-surface-2 transition-colors"
        >
          <ListOrdered className="h-4 w-4" />
        </button>
      </SheetTrigger>
      <SheetContent side="left" className="w-full sm:max-w-sm bg-surface border-r border-border-strong overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display text-2xl">
            The <span className="gold-text">Table</span>
          </SheetTitle>
          <SheetDescription>Room {table.room.code}</SheetDescription>
        </SheetHeader>

        <h3 className="mt-6 mb-2 text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-semibold">Standings</h3>
        <ol className="flex flex-col gap-1.5">
          {standings.map((p, i) => {
            const net = netResult(p, table.room.base_balance);
            return (
              <li key={p.id} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                <span className="w-5 text-muted-foreground font-mono-tabular">{i + 1}</span>
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {p.name}
                  {p.id === me?.id && <span className="ml-1 text-xs font-normal text-muted-foreground">(you)</span>}
                </span>
                <span className="font-mono-tabular">{p.balance.toLocaleString()}</span>
                <span
                  className={cn(
                    "w-16 text-right font-mono-tabular text-xs",
                    net > 0 ? "text-success" : net < 0 ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {signed(net)}
                </span>
              </li>
            );
          })}
        </ol>

        <h3 className="mt-6 mb-2 text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-semibold">Log</h3>
        <ul className="flex flex-col gap-1 text-sm" data-testid="table-log">
          {log.map((entry) => (
            <li key={entry.id} className="flex gap-2 text-foreground/85">
              <span className="w-7 shrink-0 text-right font-mono-tabular text-[11px] text-muted-foreground">
                {entry.hand_no > 0 ? `#${entry.hand_no}` : ""}
              </span>
              <span>{entry.message}</span>
            </li>
          ))}
        </ul>

        {!isHost && (
          <button
            onClick={leave}
            className="mt-8 h-12 w-full rounded-2xl border-2 border-destructive/60 text-sm font-semibold uppercase tracking-wide text-destructive hover:bg-destructive hover:text-destructive-foreground"
          >
            Leave the table
          </button>
        )}
      </SheetContent>
    </Sheet>
  );
}
