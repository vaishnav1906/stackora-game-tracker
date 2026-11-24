import { JoinRequests } from "@/components/stackora/JoinRequests";
import { TableSettings } from "@/components/stackora/TableSettings";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { toast } from "@/hooks/use-toast";
import { clockText, levelText } from "@/lib/levels";
import { approvalSummary, describeAction, friendlyError, isBettingStage, nextStepLabel, seated } from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import type { Session, Snapshot, TablePlayer } from "@/types/table";
import { Bomb, Check, Crown, Minus, Pause, Play, Plus, Shield, SkipForward, Undo2, UserMinus, X } from "lucide-react";
import { ReactNode, useState } from "react";

/** Run a host action, refresh the table, and show a friendly message if the server says no. */
function useHostAction() {
  const { session, refresh } = useTableContext();
  return async (label: string, run: (s: Session) => Promise<unknown>) => {
    if (!session) return false;
    try {
      await run(session);
      await refresh();
      return true;
    } catch (err) {
      toast({ title: label, description: friendlyError(err) });
      await refresh();
      return false;
    }
  };
}

export function HostPanelTrigger() {
  const { table } = useTableContext();
  const waiting =
    (table?.pending.length ?? 0) + (table?.requests.length ?? 0) + (table?.players.filter((p) => p.status === "pending").length ?? 0);

  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          className="fixed right-5 z-40 inline-flex items-center gap-2 rounded-full bg-gradient-gold pl-3 pr-4 py-2.5 text-gold-foreground shadow-gold-glow transition-transform duration-200 ease-premium hover:scale-105 active:scale-95"
          style={{ bottom: "calc(var(--dock-h, 0px) + 1.25rem)" }}
          aria-label="Host controls"
        >
          <Crown className="h-4 w-4" />
          <span className="text-sm font-semibold tracking-wide">Host</span>
          {waiting > 0 && (
            <span
              data-testid="pending-count"
              className="grid h-5 min-w-5 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground"
            >
              {waiting}
            </span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full sm:max-w-md bg-surface border-l border-border-strong overflow-y-auto">
        <SheetHeader className="text-left">
          <SheetTitle className="font-display text-2xl">
            <span className="gold-text">Host</span> Controls
          </SheetTitle>
          <SheetDescription>You run the table.</SheetDescription>
        </SheetHeader>
        {table && <HostPanelBody table={table} />}
      </SheetContent>
    </Sheet>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <div className="mt-7 mb-3 flex items-center gap-3">
      <span className="text-[10px] tracking-[0.3em] uppercase text-muted-foreground font-semibold">{children}</span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function HostPanelBody({ table }: { table: Snapshot }) {
  const run = useHostAction();
  const { game, room, pending, requests, turn } = table;
  const players = seated(table);
  const byId = new Map(table.players.map((p) => [p.id, p]));
  const betting = isBettingStage(game.stage);
  const turnPlayer = game.turn_id ? byId.get(game.turn_id) : undefined;
  const nothingWaiting = pending.length === 0 && requests.length === 0 && !table.players.some((p) => p.status === "pending");

  return (
    <div className="pb-10">
      <SectionLabel>Approvals</SectionLabel>
      {nothingWaiting ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-2/40 p-4 text-center text-sm text-muted-foreground">
          {room.require_approval ? `Nothing waiting for you. ${approvalSummary(room)}` : approvalSummary(room)}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <JoinRequests table={table} compact />
          {requests.length > 0 && (
            <ul className="flex flex-col gap-2" data-testid="rebuy-requests">
              {requests.map((q) => {
                const who = byId.get(q.player_id);
                return (
                  <li key={q.id} className="flex items-center gap-3 rounded-2xl border border-gold/30 bg-surface-2 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{who?.name ?? "Player"}</p>
                      <p className="text-xs text-muted-foreground">
                        wants to <b className="text-gold">rebuy for {q.amount.toLocaleString()}</b>
                      </p>
                    </div>
                    <RoundButton danger label={`Decline ${who?.name}'s rebuy`} onClick={() => run("Could not decline", (s) => api.resolveRebuy(s, q.id, false))}>
                      <X className="h-4 w-4" />
                    </RoundButton>
                    <RoundButton label={`Approve ${who?.name}'s rebuy`} onClick={() => run("Could not approve the rebuy", (s) => api.resolveRebuy(s, q.id, true))}>
                      <Check className="h-4 w-4" />
                    </RoundButton>
                  </li>
                );
              })}
            </ul>
          )}
          {pending.length > 0 && (
            <ul className="flex flex-col gap-2" data-testid="approvals">
              {pending.map((action) => {
                const who = byId.get(action.player_id);
                return (
                  <li key={action.id} className="flex items-center gap-3 rounded-2xl border border-gold/30 bg-surface-2 p-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{who?.name ?? "Player"}</p>
                      <p className="text-xs text-muted-foreground">
                        wants to <b className="text-gold">{describeAction(action, turn)}</b>
                      </p>
                    </div>
                    <RoundButton danger label={`Reject ${who?.name}`} onClick={() => run("Could not reject", (s) => api.resolveAction(s, action.id, false))}>
                      <X className="h-4 w-4" />
                    </RoundButton>
                    <RoundButton label={`Approve ${who?.name}`} onClick={() => run("Could not approve", (s) => api.resolveAction(s, action.id, true))}>
                      <Check className="h-4 w-4" />
                    </RoundButton>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      <SectionLabel>Table</SectionLabel>
      <div className="flex flex-col gap-2">
        {game.can_undo && (
          <PanelButton onClick={() => run("Could not undo", (s) => api.undoLast(s))}>
            <Undo2 className="h-4 w-4" /> Undo {game.undo_label}
          </PanelButton>
        )}
        {betting && game.street_done && (
          <PanelButton primary onClick={() => run("Could not continue", (s) => api.advanceStage(s, game.betting_closed))}>
            {nextStepLabel(game.stage, game.betting_closed)}
          </PanelButton>
        )}
        {betting && !game.street_done && turnPlayer && (
          <div className="rounded-2xl border border-border bg-surface-2/60 p-3">
            <p className="text-xs text-muted-foreground">
              Waiting for <b className="text-foreground">{turnPlayer.name}</b>. Act for them if their phone is dead:
            </p>
            <div className="mt-2 flex gap-2">
              <MiniButton onClick={() => run("Could not fold", (s) => api.hostAct(s, turnPlayer.id, "fold"))}>Fold</MiniButton>
              {turn?.can_check ? (
                <MiniButton onClick={() => run("Could not check", (s) => api.hostAct(s, turnPlayer.id, "check"))}>Check</MiniButton>
              ) : (
                <MiniButton onClick={() => run("Could not call", (s) => api.hostAct(s, turnPlayer.id, "call"))}>
                  Call {turn?.to_call.toLocaleString()}
                </MiniButton>
              )}
            </div>
          </div>
        )}
        {game.stage === "between" && room.status === "playing" && (
          <>
            <PanelButton primary onClick={() => run("Could not deal", (s) => api.nextHand(s))}>
              Deal the next hand
            </PanelButton>
            <PanelButton
              onClick={() => {
                if (window.confirm("End the game and show the results?")) void run("Could not end the game", (s) => api.endGame(s));
              }}
            >
              End the game
            </PanelButton>
          </>
        )}
        {game.stage === "showdown" && (
          <p className="rounded-2xl border border-border bg-surface-2/60 p-3 text-xs text-muted-foreground">Pick the winners on the table screen.</p>
        )}
        {room.mode === "tournament" && game.level && <TournamentClock table={table} />}
        {room.status === "playing" && <BombPot table={table} />}
      </div>

      <SectionLabel>Players</SectionLabel>
      <ul className="flex flex-col gap-2">
        {players.map((p) => (
          <ChipRow key={p.id} player={p} table={table} />
        ))}
      </ul>

      <SectionLabel>Settings</SectionLabel>
      <TableSettings table={table} />
    </div>
  );
}

function TournamentClock({ table }: { table: Snapshot }) {
  const run = useHostAction();
  const level = table.game.level!;
  const last = level.idx >= level.count - 1;
  return (
    <div className="rounded-2xl border border-border bg-surface-2/60 p-3" data-testid="tournament-controls">
      <p className="text-sm">
        <b>{level.level.break ? "Break" : `Level ${level.level_no}`}</b>{" "}
        <span className="text-muted-foreground">· {levelText(level.level)} · {clockText(level.seconds_left)} left</span>
      </p>
      {level.next && <p className="text-xs text-muted-foreground">Next: {levelText(level.next)}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <MiniButton onClick={() => run("Could not change the clock", (s) => api.pauseClock(s, !level.paused))}>
          {level.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
          {level.paused ? "Resume clock" : "Pause clock"}
        </MiniButton>
        {!last && (
          <MiniButton onClick={() => run("Could not skip", (s) => api.nextLevel(s))}>
            <SkipForward className="h-3.5 w-3.5" /> {level.level.break ? "End the break" : "Next level"}
          </MiniButton>
        )}
      </div>
    </div>
  );
}

function BombPot({ table }: { table: Snapshot }) {
  const run = useHostAction();
  const [amount, setAmount] = useState(String(table.room.big_blind * 2));
  const queued = table.game.bomb_next;
  return (
    <div className="rounded-2xl border border-border bg-surface-2/60 p-3" data-testid="bomb-pot">
      <p className="flex items-center gap-2 text-sm font-semibold">
        <Bomb className="h-4 w-4 text-gold" /> Bomb pot
      </p>
      {queued > 0 ? (
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">Next hand: everyone puts in {queued.toLocaleString()}, betting starts on the flop.</p>
          <MiniButton onClick={() => run("Could not cancel", (s) => api.setBombPot(s, 0))}>Cancel</MiniButton>
        </div>
      ) : (
        <div className="mt-2 flex items-center gap-2">
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            aria-label="Bomb pot amount"
            className="h-10 w-28 rounded-xl border border-border-strong bg-surface-2 px-3 font-mono-tabular text-sm outline-none focus:border-gold/60"
          />
          <MiniButton onClick={() => run("Could not set the bomb pot", (s) => api.setBombPot(s, Number(amount || 0)))}>
            Next hand is a bomb pot
          </MiniButton>
        </div>
      )}
    </div>
  );
}

function ChipRow({ player, table }: { player: TablePlayer; table: Snapshot }) {
  const run = useHostAction();
  const { session, isOwner } = useTableContext();
  const inHand =
    ["preflop", "flop", "turn", "river", "showdown"].includes(table.game.stage) &&
    (player.status === "active" || player.status === "all_in");
  const playing = table.room.status === "playing";
  const tournament = table.room.mode === "tournament";
  const adjust = (delta: number) => run("Could not update chips", (s) => api.adjustBalance(s, player.id, delta));
  const isMe = player.id === session?.playerId;

  return (
    <li className="flex flex-col gap-2 rounded-2xl bg-surface-2 border border-border/70 p-3" data-testid={`chips-${player.name}`}>
      <div className="flex items-center gap-3">
        <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-pot ring-1 ring-border-strong text-gold font-display">
          {player.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">
            {player.name}
            {player.is_host && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-gold">host</span>}
            {player.is_cohost && <span className="ml-1.5 text-[10px] uppercase tracking-wide text-gold">co-host</span>}
          </p>
          <p className="text-[11px] text-muted-foreground font-mono-tabular tabular">
            {player.balance.toLocaleString()} chips · in {player.total_in.toLocaleString()}
            {inHand ? " · in the hand" : ""}
          </p>
        </div>
        {!player.is_host && isOwner && (
          <button
            aria-label={player.is_cohost ? `Remove ${player.name} as co-host` : `Make ${player.name} a co-host`}
            title={player.is_cohost ? "Remove co-host" : "Make co-host"}
            onClick={() => run("Could not change co-host", (s) => api.setCohost(s, player.id, !player.is_cohost))}
            className={cn(
              "grid h-8 w-8 place-items-center rounded-full hover:bg-gold/15",
              player.is_cohost ? "text-gold" : "text-muted-foreground",
            )}
          >
            <Shield className="h-4 w-4" />
          </button>
        )}
        {!player.is_host && (
          <button
            aria-label={`Make ${player.name} the host`}
            title="Hand the host role over"
            onClick={() => {
              if (window.confirm(`Make ${player.name} the host? ${isMe ? "" : "You'll no longer run the table."}`)) {
                void run("Could not hand over", (s) => api.transferHost(s, player.id));
              }
            }}
            className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-gold/15 hover:text-gold"
          >
            <Crown className="h-4 w-4" />
          </button>
        )}
        {!player.is_host && !isMe && (
          <button
            aria-label={`Remove ${player.name}`}
            onClick={() => {
              if (window.confirm(`Remove ${player.name} from the table? Their chips in the pot stay there.`)) {
                void run("Could not remove the player", (s) => api.removePlayer(s, player.id));
              }
            }}
            className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-destructive/20 hover:text-destructive"
          >
            <UserMinus className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className={cn("flex items-center justify-end gap-1.5", inHand && "opacity-40")}>
        {playing && table.room.allow_rebuys && (!tournament || player.balance === 0) && (
          <button
            disabled={inHand}
            onClick={() =>
              run("Could not add the rebuy", (s) => api.addRebuy(s, player.id, table.room.base_balance))
            }
            className="mr-auto rounded-full border border-gold/40 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-gold hover:bg-gold/15"
          >
            Rebuy {table.room.base_balance.toLocaleString()}
          </button>
        )}
        {!tournament && (
          <>
            <ChipStepper disabled={inHand} label={`Remove 100 from ${player.name}`} onClick={() => adjust(-100)} icon={<Minus className="h-3.5 w-3.5" />} variant="black" />
            <ChipStepper disabled={inHand} label={`Remove 10 from ${player.name}`} onClick={() => adjust(-10)} icon={<Minus className="h-3.5 w-3.5" />} variant="black" small />
            <ChipStepper disabled={inHand} label={`Add 10 to ${player.name}`} onClick={() => adjust(10)} icon={<Plus className="h-3.5 w-3.5" />} variant="white" small />
            <ChipStepper disabled={inHand} label={`Add 100 to ${player.name}`} onClick={() => adjust(100)} icon={<Plus className="h-3.5 w-3.5" />} variant="gold" />
          </>
        )}
      </div>
    </li>
  );
}

function RoundButton({ children, onClick, label, danger }: { children: ReactNode; onClick: () => void; label: string; danger?: boolean }) {
  return (
    <button
      aria-label={label}
      onClick={onClick}
      className={cn(
        "grid h-10 w-10 shrink-0 place-items-center rounded-full",
        danger
          ? "border-2 border-destructive/60 text-destructive hover:bg-destructive hover:text-destructive-foreground"
          : "bg-gradient-gold text-gold-foreground shadow-gold-glow",
      )}
    >
      {children}
    </button>
  );
}

function PanelButton({ children, onClick, primary }: { children: ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex h-12 items-center justify-center gap-2 rounded-2xl px-3 text-sm font-bold uppercase tracking-wide transition-all active:scale-[0.98]",
        primary
          ? "bg-gradient-raise text-gold-foreground shadow-gold-glow hover:brightness-110"
          : "border border-border-strong bg-surface-3 text-foreground hover:border-gold/40",
      )}
    >
      {children}
    </button>
  );
}

function MiniButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-3 px-4 py-2 text-xs font-semibold uppercase tracking-wide hover:border-gold/40"
    >
      {children}
    </button>
  );
}

function ChipStepper({
  onClick,
  icon,
  variant,
  small,
  label,
  disabled,
}: {
  onClick: () => void;
  icon: ReactNode;
  variant: "white" | "black" | "gold";
  small?: boolean;
  label: string;
  disabled?: boolean;
}) {
  const palette =
    variant === "gold"
      ? "bg-gradient-gold text-gold-foreground"
      : variant === "white"
        ? "bg-[hsl(45_30%_92%)] text-[hsl(150_30%_10%)]"
        : "bg-surface-3 text-foreground";
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className={cn(
        "grid place-items-center rounded-full chip-shadow ring-2 ring-inset ring-black/10 transition-transform active:scale-90",
        small ? "h-7 w-7" : "h-8 w-8",
        palette,
      )}
    >
      {icon}
    </button>
  );
}
