import { toast } from "@/hooks/use-toast";
import { saveSeat } from "@/lib/offline";
import { friendlyError, seated } from "@/lib/tableRules";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import type { Snapshot } from "@/types/table";
import { UserPlus, X } from "lucide-react";
import { FormEvent, useState } from "react";

/** Offline table: the host adds each player by name (their seat lives on this device). */
export function AddPlayers({ table }: { table: Snapshot }) {
  const { session, refresh } = useTableContext();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  if (!session) return null;

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const seat = await api.joinRoom(table.room.code, name.trim());
      saveSeat(seat);
      setName("");
      await refresh();
    } catch (err) {
      toast({ title: "Could not add the player", description: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api.removePlayer(session, id);
      await refresh();
    } catch (err) {
      toast({ title: "Could not remove the player", description: friendlyError(err) });
    }
  };

  const others = seated(table).filter((p) => !p.is_host);

  return (
    <section className="mt-6 flex flex-col gap-2" data-testid="add-players">
      <form onSubmit={(e) => void add(e)} className="flex gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value.slice(0, 20))}
          placeholder="Player name"
          aria-label="Player name"
          className="h-12 min-w-0 flex-1 rounded-2xl border border-border bg-surface px-4 outline-none focus:border-gold/60"
        />
        <button
          type="submit"
          disabled={!name.trim() || busy}
          className="inline-flex h-12 items-center gap-1.5 rounded-2xl bg-gradient-gold px-4 text-sm font-bold uppercase tracking-wide text-gold-foreground disabled:opacity-40"
        >
          <UserPlus className="h-4 w-4" /> Add
        </button>
      </form>
      {others.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {others.map((p) => (
            <span key={p.id} className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface-3 py-1 pl-3 pr-1 text-sm">
              {p.name}
              <button
                aria-label={`Remove ${p.name}`}
                onClick={() => void remove(p.id)}
                className="grid h-6 w-6 place-items-center rounded-full text-muted-foreground hover:bg-destructive/20 hover:text-destructive"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
