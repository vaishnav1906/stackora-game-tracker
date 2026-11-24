import { Logo } from "@/components/stackora/Logo";
import { toast } from "@/hooks/use-toast";
import { signedMoney } from "@/lib/settle";
import { friendlyError } from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import { createClub, getClub } from "@/services/gameService";
import type { ClubBoard } from "@/types/table";
import { ArrowLeft, Crown, Trophy } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";

const signed = (n: number) => (n > 0 ? `+${n.toLocaleString()}` : n.toLocaleString());

/** A regular group's leaderboard across game nights, and a way to start a club. */
export default function Club() {
  const { code = "" } = useParams();
  const nav = useNavigate();
  const [board, setBoard] = useState<ClubBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lookup, setLookup] = useState(code);
  const [name, setName] = useState("");

  useEffect(() => {
    setBoard(null);
    setError(null);
    if (!code) return;
    getClub(code)
      .then(setBoard)
      .catch((err) => setError(friendlyError(err)));
  }, [code]);

  const open = (e: FormEvent) => {
    e.preventDefault();
    nav(`/club/${lookup.trim().toUpperCase()}`);
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const club = await createClub(name);
      toast({ title: `${club.name} is ready`, description: `Club code ${club.code}. Add it in the table settings when you host.` });
      nav(`/club/${club.code}`);
    } catch (err) {
      toast({ title: "Could not create the club", description: friendlyError(err) });
    }
  };

  const money = (board?.leaderboard ?? []).some((r) => Number(r.net_money) !== 0);
  const currency = board?.club.currency ?? "₹";

  return (
    <main className="min-h-screen felt-bg px-5 py-6">
      <div className="mx-auto flex max-w-xl flex-col gap-6">
        <header className="flex items-center justify-between">
          <button
            onClick={() => nav("/")}
            aria-label="Home"
            className="grid h-10 w-10 place-items-center rounded-full border border-border bg-surface hover:bg-surface-2"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <Logo size={32} />
          <span className="w-10" />
        </header>

        {!code && (
          <div className="flex flex-col gap-4">
            <h1 className="flex items-center gap-2 font-display text-3xl">
              <Trophy className="h-6 w-6 text-gold" /> Clubs
            </h1>
            <p className="text-sm text-muted-foreground">
              A club keeps the results of every game night for your regular group: who's up, who's down, wins and
              biggest pots. Link it in the table settings when you host.
            </p>
            <form onSubmit={open} className="flex gap-2">
              <input
                value={lookup}
                onChange={(e) => setLookup(e.target.value.toUpperCase().slice(0, 8))}
                placeholder="CLUB CODE"
                aria-label="Club code"
                className="h-12 min-w-0 flex-1 rounded-2xl border border-border bg-surface px-4 font-mono-tabular tracking-[0.2em] outline-none focus:border-gold/60"
              />
              <button type="submit" disabled={lookup.trim().length < 4} className="h-12 rounded-2xl border border-border-strong bg-surface-3 px-5 text-sm font-semibold uppercase disabled:opacity-40">
                Open
              </button>
            </form>
            <form onSubmit={create} className="flex gap-2">
              <input
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 40))}
                placeholder="New club name"
                aria-label="New club name"
                className="h-12 min-w-0 flex-1 rounded-2xl border border-border bg-surface px-4 outline-none focus:border-gold/60"
              />
              <button type="submit" disabled={!name.trim()} className="h-12 rounded-2xl bg-gradient-raise px-5 text-sm font-bold uppercase text-gold-foreground disabled:opacity-40">
                Create
              </button>
            </form>
          </div>
        )}

        {code && error && <p className="rounded-2xl border border-destructive/40 bg-surface p-4 text-sm text-destructive">{error}</p>}
        {code && !board && !error && <p className="text-sm text-muted-foreground">Loading the leaderboard…</p>}

        {board && (
          <>
            <div className="text-center">
              <p className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">Club {board.club.code}</p>
              <h1 className="mt-1 font-display text-4xl gold-text">{board.club.name}</h1>
            </div>

            <section>
              <h2 className="mb-2 text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-semibold">Leaderboard</h2>
              {board.leaderboard.length === 0 ? (
                <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
                  No games yet. Results appear here when a linked game ends.
                </p>
              ) : (
                <ol className="flex flex-col gap-2" data-testid="leaderboard">
                  {board.leaderboard.map((r, i) => {
                    const net = money ? Number(r.net_money) : Number(r.net_chips);
                    return (
                      <li key={r.name} className={cn("rounded-2xl border bg-surface px-4 py-3", i === 0 ? "border-gold/60" : "border-border/70")}>
                        <div className="flex items-center gap-3">
                          <span className="w-5 font-mono-tabular text-muted-foreground">{i + 1}</span>
                          {i === 0 && <Crown className="h-4 w-4 text-gold" />}
                          <span className="min-w-0 flex-1 truncate font-semibold">{r.name}</span>
                          <span className={cn("font-mono-tabular font-bold", net > 0 ? "text-success" : net < 0 ? "text-destructive" : "text-muted-foreground")}>
                            {money ? signedMoney(net, currency) : signed(net)}
                          </span>
                        </div>
                        <p className="mt-1 pl-8 text-[11px] text-muted-foreground">
                          {r.games} games · {r.wins} wins · {r.hands_won}/{r.hands_played} hands won · biggest pot{" "}
                          {Number(r.biggest_pot).toLocaleString()}
                        </p>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            {board.games.length > 0 && (
              <section>
                <h2 className="mb-2 text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-semibold">Recent games</h2>
                <ul className="flex flex-col gap-1.5">
                  {board.games.map((g) => (
                    <li key={`${g.room_code}-${g.ended_at}`} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2 text-sm">
                      <span className="text-muted-foreground">{new Date(g.ended_at).toLocaleDateString()}</span>
                      <span className="min-w-0 flex-1 truncate">
                        {g.mode === "tournament" ? "Tournament" : "Cash game"} · {g.players} players
                      </span>
                      <span className="font-semibold text-gold">{g.winner}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
