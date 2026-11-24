import { ActionButtons } from "@/components/stackora/ActionButtons";
import { BetControls } from "@/components/stackora/BetControls";
import { ShotClockBar } from "@/components/stackora/Clocks";
import { Showdown } from "@/components/stackora/Showdown";
import { toast } from "@/hooks/use-toast";
import { friendlyError, isBettingStage, nextStepLabel } from "@/lib/tableRules";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import type { ActionType, Snapshot, TablePlayer } from "@/types/table";
import { Lock } from "lucide-react";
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

/** "Ask for a rebuy" for a player who is out (or, in a cash game, between hands), with the request's state. */
export function RebuyAsk({ table, me, allowTopUp = false }: { table: Snapshot; me: TablePlayer; allowTopUp?: boolean }) {
  const { session, refresh } = useTableContext();
  const [busy, setBusy] = useState(false);
  const { room, game } = table;
  if (!session || room.status !== "playing" || !room.allow_rebuys || me.is_host || me.is_cohost) return null;
  const tournament = room.mode === "tournament";
  const between = game.stage === "between" || !(me.status === "active" || me.status === "all_in");
  if (tournament ? me.balance > 0 : !between) return null;
  if (tournament && game.level && game.level.idx >= room.rebuy_levels) return null;

  const mine = table.requests.find((q) => q.player_id === me.id);
  const go = async (fn: () => Promise<unknown>, title: string) => {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      toast({ title, description: friendlyError(err) });
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  if (mine) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-gold/30 bg-surface-2 p-3 text-sm" data-testid="rebuy-pending">
        <span>
          Rebuy for <b className="text-gold">{mine.amount.toLocaleString()}</b> is waiting for the host.
        </span>
        <button
          disabled={busy}
          onClick={() => void go(() => api.cancelRebuy(session), "Could not cancel")}
          className="rounded-full border border-border-strong bg-surface-3 px-3 py-1.5 text-xs font-semibold uppercase"
        >
          Cancel
        </button>
      </div>
    );
  }
  if (me.balance > 0 && !allowTopUp) return null; // topping up a stack is in the table menu
  return (
    <button
      disabled={busy}
      onClick={() => void go(() => api.requestRebuy(session, room.base_balance), "Could not ask for a rebuy")}
      className="h-12 w-full rounded-2xl border border-gold/50 text-sm font-semibold uppercase tracking-wide text-gold hover:bg-gold/10 disabled:opacity-50"
    >
      {me.balance > 0 ? "Top up" : "Ask for a rebuy"} · {room.base_balance.toLocaleString()} chips
    </button>
  );
}

/** Whatever this player can do right now: bet, wait, or (for the host) move the table along. */
export function TableActions({ layout }: { layout: "horizontal" | "vertical" }) {
  const { session, table, me, isHost, isMyTurn, myPending, refresh, clockOffset, offline, actingSession, actingPlayer } =
    useTableContext();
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
      const res = await api.submitAction(actingSession ?? session, type, amount);
      if (res.status === "pending") toast({ title: "Sent to the host", description: "Waiting for approval." });
    });

  if (me.status === "pending") {
    return (
      <Shell side={side}>
        <Note>The host will let you in shortly.</Note>
      </Shell>
    );
  }

  if (game.stage === "showdown") {
    return (
      <Showdown
        pots={table.pots}
        players={players}
        isHost={isHost}
        onAward={async (awards, runTwice) => {
          await api.awardPots(session, awards, runTwice);
          await refresh();
        }}
      />
    );
  }

  const clock =
    room.shot_clock > 0 && isBettingStage(game.stage) && !game.street_done ? (
      <ShotClockBar turn={turn} clockOffset={clockOffset} shotClock={room.shot_clock} you={isMyTurn} />
    ) : null;

  if (game.stage === "between") {
    const last = table.log.at(-1)?.message;
    const breakNow = game.level?.level.break;
    return (
      <Shell side={side}>
        {last && (
          <div className="rounded-2xl border border-gold/30 bg-surface-2 p-4 text-center text-sm" data-testid="hand-result">
            <span className="text-gold font-semibold">{last}</span>
          </div>
        )}
        <RebuyAsk table={table} me={me} />
        {isHost ? (
          breakNow ? (
            <Note>It's a break. End it from the host controls, or wait for the clock.</Note>
          ) : (
            <BigButton busy={busy} onClick={() => guard("Could not deal", () => api.nextHand(session))}>
              {game.bomb_next > 0 ? "Deal the bomb pot" : "Deal the next hand"}
            </BigButton>
          )
        ) : (
          <Note>{breakNow ? "It's a break." : "Waiting for the host to deal the next hand."}</Note>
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

  const actor = actingPlayer ?? me;
  if (isMyTurn && turn && actor.status === "active") {
    return (
      <div className={side ? "flex max-h-full min-h-0 flex-1 flex-col gap-3" : "contents"}>
        {offline && (
          <p className="text-center text-sm" data-testid="offline-turn">
            <b className="gold-text text-base">{actor.name}</b> <span className="text-muted-foreground">to act · pass them the device</span>
          </p>
        )}
        {clock}
        {!myPending && turn.can_raise && (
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
        {!myPending && turn.raise_locked && (
          <p className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted-foreground" data-testid="raise-locked">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            The all-in was smaller than a full raise, so you can only call or fold.
          </p>
        )}
        <ActionButtons
          layout="horizontal" // three across even in the narrow side column: saves height on a phone held sideways
          turn={turn}
          currentBet={game.current_bet}
          raiseTo={raiseTo}
          pending={myPending}
          busy={busy}
          onAction={act}
          onCancel={() => guard("Could not cancel", () => api.cancelAction(actingSession ?? session))}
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
        return room.mode === "tournament" ? "You're out of the tournament." : "You're out of chips. Ask for a rebuy between hands.";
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
      {clock}
      <Note>{message}</Note>
      {(me.status === "out" || me.status === "folded" || me.status === "waiting") && <RebuyAsk table={table} me={me} />}
    </Shell>
  );
}
