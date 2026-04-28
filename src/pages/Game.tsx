import { Logo } from "@/components/stackora/Logo";
import { PotDisplay } from "@/components/stackora/PotDisplay";
import { PlayerCard } from "@/components/stackora/PlayerCard";
import { BetControls } from "@/components/stackora/BetControls";
import { ActionButtons } from "@/components/stackora/ActionButtons";
import { HostPanelTrigger } from "@/components/stackora/HostPanel";
import { useGame } from "@/state/game";
import { useOrientation } from "@/hooks/use-orientation";
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { useRoom } from "@/hooks/useRoom";
import { usePlayers } from "@/hooks/usePlayers";
import { toGamePlayer } from "@/lib/playerAdapter";
import { updatePlayerActive, updatePlayerBalance } from "@/services/roomService";

export default function Game() {
  const { state } = useGame();
  const orientation = useOrientation();
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const { currentRoom, currentPlayer } = useRoom();
  const activeRoomId = searchParams.get("roomId") ?? currentRoom?.id ?? null;
  const { players: livePlayers, loading, error } = usePlayers(activeRoomId);
  const players = livePlayers.map(toGamePlayer);
  const activePlayer = players.find((player) => player.id === currentPlayer?.id) ?? null;
  const [bet, setBet] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const isHost = Boolean(currentPlayer?.is_host);

  useEffect(() => {
    if (error) toast({ title: "Could not load players", description: error.message });
  }, [error]);

  useEffect(() => {
    if (activePlayer && bet > activePlayer.chips) setBet(activePlayer.chips);
  }, [activePlayer, bet]);

  const submit = async (kind: "fold" | "call" | "raise", amount: number) => {
    if (!activePlayer) return;

    try {
      setSubmitting(true);

      if (kind === "fold") {
        await updatePlayerActive(activePlayer.id, false);
        toast({ title: "Folded", description: "Your table status was updated." });
        return;
      }

      const cost = Math.min(amount, activePlayer.chips);
      await updatePlayerBalance(activePlayer.id, activePlayer.chips - cost);
      toast({ title: kind === "call" ? "Call placed" : "Raise placed", description: `${cost.toLocaleString()} chips committed.` });
    } catch (err) {
      toast({ title: "Could not update action", description: err instanceof Error ? err.message : "Please try again." });
    } finally {
      setSubmitting(false);
    }
  };

  const PlayersList = ({ compact = false }: { compact?: boolean }) => (
    <ul className="flex flex-col gap-2">
      {players.length === 0 ? (
        <li className="rounded-2xl border border-dashed border-border bg-surface p-4 text-center text-sm text-muted-foreground">
          {loading ? "Loading players..." : "Waiting for players..."}
        </li>
      ) : (
        players.map((p) => (
          <li key={p.id}>
            <PlayerCard player={p} compact={compact} />
          </li>
        ))
      )}
    </ul>
  );

  const Controls = ({ layout }: { layout: "horizontal" | "vertical" }) => {
    if (!activePlayer) return null;

    return (
      <>
        <BetControls value={bet} onChange={setBet} max={activePlayer.chips} />
        <ActionButtons
          layout={layout}
          callAmount={state.callAmount}
          raiseAmount={bet}
          waiting={submitting}
          onFold={() => submit("fold", 0)}
          onCall={() => submit("call", state.callAmount)}
          onRaise={() => submit("raise", bet)}
        />
      </>
    );
  };

  const Header = (
    <header className="flex items-center justify-between">
      <button
        onClick={() => nav(activeRoomId ? `/lobby?roomId=${activeRoomId}` : "/lobby")}
        className="grid h-10 w-10 place-items-center rounded-full bg-surface border border-border hover:bg-surface-2 transition-colors"
        aria-label="Back to lobby"
      >
        <ArrowLeft className="h-4 w-4" />
      </button>
      <div className="text-center">
        <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground font-semibold">
          Round {state.round}
        </div>
        <div className="text-xs font-mono-tabular text-foreground/80 mt-0.5">
          Blinds {state.blinds.small}/{state.blinds.big}
        </div>
      </div>
      <Logo size={28} />
    </header>
  );

  if (orientation === "landscape") {
    return (
      <main className="min-h-screen felt-bg">
        <div className="mx-auto max-w-7xl h-screen flex flex-col px-5 py-4 gap-4">
          {Header}

          <div className="grid grid-cols-[minmax(220px,1fr)_minmax(0,1.6fr)_minmax(260px,1fr)] gap-5 flex-1 min-h-0">
            {/* Players column */}
            <section className="min-h-0 flex flex-col">
              <h2 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground font-semibold mb-2">
                Players · {players.length}
              </h2>
              <div className="flex-1 overflow-y-auto pr-1 scrollbar-thin">
                <PlayersList compact />
              </div>
            </section>

            {/* Pot center */}
            <section className="grid place-items-center min-h-0">
              <PotDisplay size="xl" />
            </section>

            {/* Controls column */}
            <section className="min-h-0 flex flex-col justify-center gap-5">
              <Controls layout="vertical" />
            </section>
          </div>
        </div>

        {isHost && <HostPanelTrigger players={players} />}
      </main>
    );
  }

  // Portrait
  return (
    <main className="min-h-screen felt-bg">
      <div className="mx-auto max-w-xl flex flex-col gap-6 px-5 py-5 pb-32">
        {Header}

        <section className="mt-2 grid place-items-center">
          <PotDisplay />
        </section>

        <section>
          <h2 className="text-[10px] uppercase tracking-[0.28em] text-muted-foreground font-semibold mb-2">
            Players · {players.length}
          </h2>
          <PlayersList />
        </section>
      </div>

      {/* Sticky controls dock */}
      <div className="fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto max-w-xl px-4 pb-4">
          <div className="rounded-3xl glass-surface shadow-elevated p-4 sm:p-5 flex flex-col gap-4">
            <Controls layout="horizontal" />
          </div>
        </div>
      </div>

      {isHost && <HostPanelTrigger players={players} />}
    </main>
  );
}
