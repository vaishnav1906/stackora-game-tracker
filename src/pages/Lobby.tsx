import { Logo } from "@/components/stackora/Logo";
import { RoomCode } from "@/components/stackora/RoomCode";
import { PlayerCard } from "@/components/stackora/PlayerCard";
import { useGame } from "@/state/game";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Play } from "lucide-react";

export default function Lobby() {
  const { state } = useGame();
  const nav = useNavigate();
  const youAreHost = state.players.find((p) => p.isYou)?.isHost ?? state.players.some((p) => p.isHost && p.isYou);
  // Treat "You" as the host viewer for demo purposes so Start Game shows
  const showStart = true;

  return (
    <main className="min-h-screen flex flex-col px-5 sm:px-6 py-6 max-w-xl mx-auto">
      <header className="flex items-center justify-between">
        <button
          onClick={() => nav("/")}
          className="grid h-10 w-10 place-items-center rounded-full bg-surface border border-border hover:bg-surface-2 transition-colors"
          aria-label="Back"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <Logo size={32} />
        <span className="w-10" />
      </header>

      <section className="mt-10 flex flex-col items-center">
        <RoomCode code={state.roomCode} />
        <p className="mt-4 text-sm text-muted-foreground">
          Waiting for players<span className="inline-block animate-pulse">…</span>
        </p>
      </section>

      <section className="mt-10 flex-1">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[11px] uppercase tracking-[0.28em] text-muted-foreground font-semibold">
            Players · {state.players.length}
          </h2>
          <span className="text-[11px] text-muted-foreground font-mono-tabular">Buy-in 2,000</span>
        </div>
        <ul className="flex flex-col gap-2">
          {state.players.map((p) => (
            <li key={p.id}>
              <PlayerCard player={{ ...p, status: "active", currentBet: 0 }} compact />
            </li>
          ))}
        </ul>
      </section>

      {showStart && (
        <button
          onClick={() => nav("/game")}
          className="mt-8 h-14 rounded-2xl bg-gradient-raise text-gold-foreground font-bold tracking-wide uppercase text-sm shadow-gold-glow transition-all duration-200 ease-premium hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.98] inline-flex items-center justify-center gap-2"
        >
          <Play className="h-4 w-4" />
          Start Game
        </button>
      )}
    </main>
  );
}
