import { Logo } from "@/components/stackora/Logo";
import { netResult } from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import { useTableContext } from "@/state/table";
import { Crown } from "lucide-react";
import { useNavigate } from "react-router-dom";

const signed = (n: number) => (n > 0 ? `+${n.toLocaleString()}` : n.toLocaleString());

export function GameOver() {
  const { table, me, stand } = useTableContext();
  const nav = useNavigate();
  if (!table) return null;

  const standings = [...table.players].sort((a, b) => b.balance - a.balance);
  const leader = standings[0];

  return (
    <main className="min-h-screen felt-bg px-5 py-8">
      <div className="mx-auto flex max-w-md flex-col items-center gap-6" data-testid="game-over">
        <Logo size={40} />
        <div className="text-center">
          <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-semibold">Game over</p>
          <h1 className="mt-2 font-display text-4xl">
            <span className="gold-text">{leader?.name ?? "Nobody"}</span> wins the night
          </h1>
        </div>

        <ol className="flex w-full flex-col gap-2">
          {standings.map((p, i) => {
            const net = netResult(p, table.room.base_balance);
            return (
              <li
                key={p.id}
                className={cn(
                  "flex items-center gap-3 rounded-2xl border bg-surface px-4 py-3",
                  i === 0 ? "border-gold/60" : "border-border/70",
                )}
              >
                <span className="w-5 font-mono-tabular text-muted-foreground">{i + 1}</span>
                {i === 0 && <Crown className="h-4 w-4 text-gold" />}
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {p.name}
                  {p.id === me?.id && <span className="ml-1 text-xs font-normal text-muted-foreground">(you)</span>}
                </span>
                <span className="font-mono-tabular text-lg font-bold text-gold">{p.balance.toLocaleString()}</span>
                <span
                  className={cn(
                    "w-20 text-right font-mono-tabular text-sm",
                    net > 0 ? "text-success" : net < 0 ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {signed(net)}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="text-xs text-muted-foreground">Results compare each stack with the {table.room.base_balance.toLocaleString()} buy-in.</p>

        <button
          onClick={() => {
            stand();
            nav("/");
          }}
          className="h-14 w-full rounded-2xl bg-gradient-raise text-gold-foreground font-bold tracking-wide uppercase text-sm shadow-gold-glow transition-all hover:brightness-110 active:scale-[0.98]"
        >
          Back to home
        </button>
      </div>
    </main>
  );
}
