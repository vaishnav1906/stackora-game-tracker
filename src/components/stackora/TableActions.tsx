import { ActionButtons } from "@/components/stackora/ActionButtons";
import { BetControls } from "@/components/stackora/BetControls";
import { Showdown } from "@/components/stackora/Showdown";
import { toast } from "@/hooks/use-toast";
import { friendlyError, isBettingStage, nextStepLabel } from "@/lib/tableRules";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import type { ActionType } from "@/types/table";
import { ReactNode, useEffect, useState } from "react";

function Note({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-surface/70 p-4 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

/** Centres short messages in the landscape side column; transparent in the portrait dock. */
function Shell({ side, children }: { side: boolean; children: ReactNode }) {
  return side ? <div className="my-auto flex max-h-full min-h-0 flex-col gap-3">{children}</div> : <>{children}</>;
}

function BigButton({ children, onClick, busy }: { children: ReactNode; onClick: () => void; busy?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={busy}
      className="h-14 w-full rounded-2xl bg-gradient-raise text-gold-foreground font-bold tracking-wide uppercase text-sm shadow-gold-glow transition-all duration-200 ease-premium hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
    >
      {children}
    </button>
  );
}

/** Whatever this player can do right now: bet, wait, or (for the host) move the table along. */
export function TableActions({ layout }: { layout: "horizontal" | "vertical" }) {
  const { session, table, me, isHost, isMyTurn, myPending, refresh } = useTableContext();
  const [raiseTo, setRaiseTo] = useState(0);
  const [busy, setBusy] = useState(false);

  const turn = table?.turn ?? null;
  const minRaise = turn?.min_raise_to ?? 0;
  const maxRaise = turn?.max_raise_to ?? 0;
  const stage = table?.game.stage;

  // start each turn at the smallest legal raise
  useEffect(() => {
    if (isMyTurn) setRaiseTo(minRaise);
  }, [isMyTurn, minRaise, stage, table?.game.current_bet]);

  if (!table || !session || !me) return null;
  const { game, room, players } = table;

  // In the side column (landscape) the bet controls scroll while the action buttons stay pinned in view.
  const side = layout === "vertical";

  const guard = async (title: string, run: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await run();
    } catch (err) {
      toast({ title, description: friendlyError(err) });
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  const act = (type: ActionType, amount: number) =>
    guard("Could not send your action", async () => {
      const res = await api.submitAction(session, type, amount);
      if (res.status === "pending") toast({ title: "Sent to the host", description: "Waiting for approval." });
    });

  if (game.stage === "showdown") {
    return (
      <Showdown
        pots={table.pots}
        players={players}
        isHost={isHost}
        onAward={async (awards) => {
          await api.awardPots(session, awards);
          await refresh();
        }}
      />
    );
  }

  if (game.stage === "between") {
    const last = table.log.at(-1)?.message;
    return (
      <Shell side={side}>
        {last && (
          <div className="rounded-2xl border border-gold/30 bg-surface-2 p-4 text-center text-sm" data-testid="hand-result">
            <span className="text-gold font-semibold">{last}</span>
          </div>
        )}
        {isHost ? (
          <BigButton busy={busy} onClick={() => guard("Could not deal", () => api.nextHand(session))}>
            Deal the next hand
          </BigButton>
        ) : (
          <Note>Waiting for the host to deal the next hand.</Note>
        )}
      </Shell>
    );
  }

  if (!isBettingStage(game.stage)) return null;

  if (game.street_done) {
    return (
      <Shell side={side}>
        {isHost ? (
          <BigButton busy={busy} onClick={() => guard("Could not continue", () => api.advanceStage(session, game.betting_closed))}>
            {nextStepLabel(game.stage, game.betting_closed)}
          </BigButton>
        ) : (
          <Note>Betting is done. Waiting for the host to {nextStepLabel(game.stage, game.betting_closed).toLowerCase()}.</Note>
        )}
      </Shell>
    );
  }

  if (isMyTurn && turn && me.status === "active") {
    return (
      <div className={side ? "flex max-h-full min-h-0 flex-1 flex-col gap-3" : "contents"}>
        {!myPending && (
          <div className={side ? "min-h-0 flex-1 overflow-y-auto pr-1" : "contents"}>
            <BetControls
              value={raiseTo}
              onChange={setRaiseTo}
              min={minRaise}
              max={maxRaise}
              pot={game.pot}
              currentBet={game.current_bet}
              bigBlind={room.big_blind}
            />
          </div>
        )}
        <ActionButtons
          layout="horizontal" // three across even in the narrow side column: saves height on a phone held sideways
          turn={turn}
          currentBet={game.current_bet}
          raiseTo={raiseTo}
          pending={myPending}
          busy={busy}
          onAction={act}
          onCancel={() => guard("Could not cancel", () => api.cancelAction(session))}
        />
      </div>
    );
  }

  const turnName = players.find((p) => p.id === game.turn_id)?.name;
  const message = (() => {
    switch (me.status) {
      case "folded":
        return "You folded. Sit tight until the next hand.";
      case "all_in":
        return "You're all in. Good luck!";
      case "out":
        return "You're out of chips. Ask the host for a rebuy.";
      case "waiting":
        return "You'll be dealt in at the next hand.";
      default:
        return turnName ? (
          <>
            Waiting for <b className="text-foreground">{turnName}</b>…
          </>
        ) : (
          "Waiting…"
        );
    }
  })();
  return (
    <Shell side={side}>
      <Note>{message}</Note>
    </Shell>
  );
}
