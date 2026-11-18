import { awardsReady, friendlyError, needsWinner, potTitle } from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import type { TablePlayer, Pot } from "@/types/table";
import { Check, Trophy } from "lucide-react";
import { useMemo, useState } from "react";

type Awards = Record<number, string[]>;

export function Showdown({
  pots,
  players,
  isHost,
  onAward,
}: {
  pots: Pot[];
  players: TablePlayer[];
  isHost: boolean;
  onAward: (awards: { pot: number; winners: string[] }[]) => Promise<unknown>;
}) {
  const [awards, setAwards] = useState<Awards>({});
  const [busy, setBusy] = useState(false);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const ready = awardsReady(pots, awards);

  const toggle = (pot: number, id: string) =>
    setAwards((current) => {
      const chosen = current[pot] ?? [];
      return { ...current, [pot]: chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id] };
    });

  const submit = async () => {
    setBusy(true);
    try {
      await onAward(pots.map((pot) => ({ pot: pot.idx, winners: awards[pot.idx] ?? [] })));
      setAwards({});
    } catch (err) {
      toast({ title: "Could not award the pot", description: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="showdown">
      <div className="flex items-center gap-2">
        <Trophy className="h-4 w-4 text-gold" />
        <h2 className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground font-semibold">
          {isHost ? "Who won?" : "Host is awarding the pot"}
        </h2>
      </div>

      {pots.map((pot) => {
        const chosen = awards[pot.idx] ?? [];
        return (
          <div key={pot.idx} className="rounded-2xl border border-border bg-surface-2/60 p-3" data-testid={`pot-${pot.idx}`}>
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold">{potTitle(pot, pots.length)}</span>
              <span className="font-mono-tabular gold-text text-lg font-bold">{pot.amount.toLocaleString()}</span>
            </div>
            {needsWinner(pot) ? (
              <>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {isHost ? "Tap the winner. Tap two or more to split the pot." : "Players in this pot:"}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {pot.eligible.map((id) => {
                    const player = byId.get(id);
                    if (!player) return null;
                    const on = chosen.includes(id);
                    return (
                      <button
                        key={id}
                        disabled={!isHost || busy}
                        onClick={() => toggle(pot.idx, id)}
                        aria-pressed={on}
                        className={cn(
                          "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-sm font-semibold transition-colors",
                          on ? "border-gold bg-gold/20 text-gold" : "border-border-strong bg-surface-3 text-foreground",
                          !isHost && "cursor-default",
                        )}
                      >
                        {on && <Check className="h-3.5 w-3.5" />}
                        {player.name}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="mt-1 text-[11px] text-muted-foreground">
                Returned to {byId.get(pot.eligible[0])?.name ?? "the only player left"} (nobody matched this bet).
              </p>
            )}
          </div>
        );
      })}

      {isHost && (
        <button
          onClick={submit}
          disabled={!ready || busy}
          className="h-14 rounded-2xl bg-gradient-raise text-gold-foreground font-bold tracking-wide uppercase text-sm shadow-gold-glow transition-all hover:brightness-110 active:scale-[0.98] disabled:opacity-40 disabled:shadow-none"
        >
          {busy ? "Awarding..." : "Award the pot"}
        </button>
      )}
    </div>
  );
}
