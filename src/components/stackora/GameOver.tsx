import { ExportButtons } from "@/components/stackora/ExportButton";
import { Logo } from "@/components/stackora/Logo";
import { SettleUp } from "@/components/stackora/SettleUp";
import { finalNets, formatMoney, signedMoney } from "@/lib/settle";
import { cn } from "@/lib/utils";
import { useTableContext } from "@/state/table";
import { Crown, Users } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";

const signed = (n: number) => (n > 0 ? `+${n.toLocaleString()}` : n.toLocaleString());

export function GameOver() {
  const { table, me, stand } = useTableContext();
  const nav = useNavigate();
  if (!table) return null;

  const { room, results } = table;
  const money = Number(room.buy_in_price) > 0;
  const tournament = room.mode === "tournament";
  const leader = results[0];

  return (
    <main className="min-h-screen felt-bg px-5 py-8">
      <div className="mx-auto flex max-w-md flex-col items-center gap-6" data-testid="game-over">
        <Logo size={40} />
        <div className="text-center">
          <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-semibold">
            {tournament ? "Tournament over" : "Game over"} · Room {room.code}
          </p>
          <h1 className="mt-2 font-display text-4xl">
            <span className="gold-text">{leader?.name ?? "Nobody"}</span> wins the night
          </h1>
          {tournament && table.prize_pool.entries > 0 && (
            <p className="mt-1 text-sm text-muted-foreground">
              {table.prize_pool.entries} entries
              {money && <> · prize pool {formatMoney(table.prize_pool.money, room.currency)}</>}
            </p>
          )}
        </div>

        <ol className="flex w-full flex-col gap-2" data-testid="results">
          {results.map((r, i) => {
            const net = money ? Number(r.net_money) : r.net_chips;
            return (
              <li
                key={r.player_id ?? r.name}
                className={cn(
                  "flex items-center gap-3 rounded-2xl border bg-surface px-4 py-3",
                  i === 0 ? "border-gold/60" : "border-border/70",
                )}
              >
                <span className="w-5 font-mono-tabular text-muted-foreground">{r.place}</span>
                {r.place === 1 && <Crown className="h-4 w-4 text-gold" />}
                <span className="min-w-0 flex-1 truncate font-semibold">
                  {r.name}
                  {r.player_id === me?.id && <span className="ml-1 text-xs font-normal text-muted-foreground">(you)</span>}
                  <span className="block text-[11px] font-normal text-muted-foreground">
                    {r.entries > 1 ? `${r.entries} buy-ins` : "1 buy-in"}
                    {tournament
                      ? money && Number(r.prize) > 0 && ` · wins ${formatMoney(r.prize, room.currency)}`
                      : ` · ${r.final_chips.toLocaleString()} chips`}
                  </span>
                </span>
                <span
                  className={cn(
                    "w-24 text-right font-mono-tabular text-base font-bold",
                    net > 0 ? "text-success" : net < 0 ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {money ? signedMoney(net, room.currency) : signed(net)}
                </span>
              </li>
            );
          })}
        </ol>

        <section className="w-full">
          <h2 className="mb-2 text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-semibold">Settle up</h2>
          <SettleUp
            nets={finalNets(results, room)}
            currency={room.currency}
            money={money}
            note={money ? undefined : "No buy-in price was set, so this is in chips."}
          />
        </section>

        <div className="flex w-full flex-col items-center gap-3">
          <ExportButtons />
          {room.club && (
            <Link
              to={`/club/${room.club.code}`}
              className="inline-flex items-center gap-1.5 text-sm text-gold underline-offset-4 hover:underline print:hidden"
            >
              <Users className="h-4 w-4" /> {room.club.name} leaderboard
            </Link>
          )}
        </div>

        <button
          onClick={() => {
            stand();
            nav("/");
          }}
          className="h-14 w-full rounded-2xl bg-gradient-raise text-gold-foreground font-bold tracking-wide uppercase text-sm shadow-gold-glow transition-all hover:brightness-110 active:scale-[0.98] print:hidden"
        >
          Back to home
        </button>
      </div>
    </main>
  );
}
