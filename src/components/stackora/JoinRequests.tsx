import { toast } from "@/hooks/use-toast";
import { friendlyError } from "@/lib/tableRules";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import type { Snapshot } from "@/types/table";
import { Check, UserPlus, X } from "lucide-react";

/** Players asking to join a table where the host lets people in. Host and co-hosts only. */
export function JoinRequests({ table, compact = false }: { table: Snapshot; compact?: boolean }) {
  const { session, refresh } = useTableContext();
  const waiting = table.players.filter((p) => p.status === "pending");
  if (!waiting.length || !session) return null;

  const respond = async (id: string, accept: boolean) => {
    try {
      await api.respondJoin(session, id, accept);
    } catch (err) {
      toast({ title: "Could not answer", description: friendlyError(err) });
    }
    await refresh();
  };

  return (
    <section className={compact ? "" : "mt-6"} data-testid="join-requests">
      {!compact && (
        <h2 className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
          <UserPlus className="h-3.5 w-3.5" /> Asking to join
        </h2>
      )}
      <ul className="flex flex-col gap-2">
        {waiting.map((p) => (
          <li key={p.id} className="flex items-center gap-3 rounded-2xl border border-gold/30 bg-surface-2 p-3">
            <span className="min-w-0 flex-1 truncate text-sm">
              <b>{p.name}</b> <span className="text-muted-foreground">wants to join</span>
            </span>
            <button
              aria-label={`Turn away ${p.name}`}
              onClick={() => void respond(p.id, false)}
              className="grid h-10 w-10 place-items-center rounded-full border-2 border-destructive/60 text-destructive hover:bg-destructive hover:text-destructive-foreground"
            >
              <X className="h-4 w-4" />
            </button>
            <button
              aria-label={`Let ${p.name} in`}
              onClick={() => void respond(p.id, true)}
              className="grid h-10 w-10 place-items-center rounded-full bg-gradient-gold text-gold-foreground shadow-gold-glow"
            >
              <Check className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
