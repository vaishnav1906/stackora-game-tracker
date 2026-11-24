import { Switch } from "@/components/ui/switch";
import { friendlyError, needsWinner, potTitle } from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import type { TablePlayer, Pot } from "@/types/table";
import { Check, Trophy } from "lucide-react";
import { useMemo, useState } from "react";

type Award = { pot: number; winners: string[]; run?: number };
const key = (pot: number, run: number) => `${pot}:${run}`;

export function Showdown({
  pots,
  players,
  isHost,
  onAward,
}: {
  pots: Pot[];
  players: TablePlayer[];
  isHost: boolean;
  onAward: (awards: Award[], runTwice: boolean) => Promise<unknown>;
}) {
  const [picks, setPicks] = useState<Record<string, string[]>>({});
  const [twice, setTwice] = useState(false);
  const [busy, setBusy] = useState(false);
  const byId = useMemo(() => new Map(players.map((p) => [p.id, p])), [players]);
  const runs = twice ? [1, 2] : [1];
  const ready = pots.every((pot) => !needsWinner(pot) || runs.every((r) => (picks[key(pot.idx, r)]?.length ?? 0) > 0));

  const toggle = (pot: number, run: number, id: string) =>
    setPicks((current) => {
      const chosen = current[key(pot, run)] ?? [];
      return { ...current, [key(pot, run)]: chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id] };
    });

  const submit = async () => {
    setBusy(true);
    try {
      await onAward(
        pots.flatMap((pot) => runs.map((run) => ({ pot: pot.idx, run, winners: picks[key(pot.idx, run)] ?? [] }))),
        twice,
      );
      setPicks({});
      setTwice(false);
    } catch (err) {
      toast({ title: "Could not award the pot", description: friendlyError(err) });
    } finally {
      setBusy(false);
    }
  };

  const anyContest = pots.some(needsWinner);

  return (
    <div className="flex flex-col gap-4" data-testid="showdown">
      <div className="flex items-center gap-2">
        <Trophy className="h-4 w-4 text-gold" />
        <h2 className="flex-1 text-[11px] uppercase tracking-[0.28em] text-muted-foreground font-semibold">
          {isHost ? "Who won?" : "Host is awarding the pot"}
        </h2>
        {isHost && anyContest && (
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            Run it twice
            <Switch checked={twice} onCheckedChange={setTwice} aria-label="Run it twice" />
          </label>
        )}
      </div>

      {pots.map((pot) => (
        <div key={pot.idx} className="rounded-2xl border border-border bg-surface-2/60 p-3" data-testid={`pot-${pot.idx}`}>
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-semibold">{potTitle(pot, pots.length)}</span>
            <span className="font-mono-tabular gold-text text-lg font-bold">{pot.amount.toLocaleString()}</span>
          </div>
          {needsWinner(pot) ? (
            runs.map((run) => {
              const chosen = picks[key(pot.idx, run)] ?? [];
              const share = twice ? (run === 1 ? pot.amount - Math.floor(pot.amount / 2) : Math.floor(pot.amount / 2)) : pot.amount;
              return (
                <div key={run} data-testid={`pot-${pot.idx}-run-${run}`}>
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {twice && <b className="text-foreground">Run {run} ({share.toLocaleString()}): </b>}
                    {isHost ? "Tap the winner. Tap two or more to split." : "Players in this pot:"}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {pot.eligible.map((id) => {
                      const player = byId.get(id);
                      if (!player) return null;
                      const on = chosen.includes(id);
                      return (
                        <button
                          key={id}
                          disabled={!isHost || busy}
                          onClick={() => toggle(pot.idx, run, id)}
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
                </div>
              );
            })
          ) : (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Returned to {byId.get(pot.eligible[0])?.name ?? "the only player left"} (nobody matched this bet).
            </p>
          )}
        </div>
      ))}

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
