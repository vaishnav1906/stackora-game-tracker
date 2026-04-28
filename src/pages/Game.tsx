import { Logo } from "@/components/stackora/Logo";
import { PotDisplay } from "@/components/stackora/PotDisplay";
import { PlayerCard } from "@/components/stackora/PlayerCard";
import { BetControls } from "@/components/stackora/BetControls";
import { ActionButtons } from "@/components/stackora/ActionButtons";
import { HostPanelTrigger } from "@/components/stackora/HostPanel";
import { useGame } from "@/state/game";
import { useOrientation } from "@/hooks/use-orientation";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { toast } from "@/hooks/use-toast";

export default function Game() {
  const { state, actions } = useGame();
  const orientation = useOrientation();
  const nav = useNavigate();
  const you = state.players.find((p) => p.isYou)!;
  const [bet, setBet] = useState(state.callAmount * 2);
  const [waiting, setWaiting] = useState(false);

  const submit = (kind: "fold" | "call" | "raise", amount: number) => {
    setWaiting(true);
    actions.addPending({ playerId: you.id, kind, amount });
    toast({
      title: kind === "fold" ? "Fold submitted" : `${kind === "call" ? "Call" : "Raise"} ${amount.toLocaleString()} submitted`,
      description: "Waiting for host approval.",
    });
    // Auto-resolve after a moment for demo polish
    setTimeout(() => setWaiting(false), 1800);
  };

  const Header = (
    <header className="flex items-center justify-between">
      <button
        onClick={() => nav("/lobby")}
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
                Players · {state.players.length}
              </h2>
              <ul className="flex-1 overflow-y-auto pr-1 flex flex-col gap-2 scrollbar-thin">
                {state.players.map((p) => (
                  <li key={p.id}>
                    <PlayerCard player={p} compact />
                  </li>
                ))}
              </ul>
            </section>

            {/* Pot center */}
            <section className="grid place-items-center min-h-0">
              <PotDisplay size="xl" />
            </section>

            {/* Controls column */}
            <section className="min-h-0 flex flex-col justify-center gap-5">
              <BetControls value={bet} onChange={setBet} max={you.chips} />
              <ActionButtons
                layout="vertical"
                callAmount={state.callAmount}
                raiseAmount={bet}
                waiting={waiting}
                onFold={() => submit("fold", 0)}
                onCall={() => submit("call", state.callAmount)}
                onRaise={() => submit("raise", bet)}
              />
            </section>
          </div>
        </div>

        <HostPanelTrigger />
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
            Players · {state.players.length}
          </h2>
          <ul className="flex flex-col gap-2">
            {state.players.map((p) => (
              <li key={p.id}>
                <PlayerCard player={p} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      {/* Sticky controls dock */}
      <div className="fixed inset-x-0 bottom-0 z-30">
        <div className="mx-auto max-w-xl px-4 pb-4">
          <div className="rounded-3xl glass-surface shadow-elevated p-4 sm:p-5 flex flex-col gap-4">
            <BetControls value={bet} onChange={setBet} max={you.chips} />
            <ActionButtons
              layout="horizontal"
              callAmount={state.callAmount}
              raiseAmount={bet}
              waiting={waiting}
              onFold={() => submit("fold", 0)}
              onCall={() => submit("call", state.callAmount)}
              onRaise={() => submit("raise", bet)}
            />
          </div>
        </div>
      </div>

      <HostPanelTrigger />
    </main>
  );
}
