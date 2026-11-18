import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { describeAction, friendlyError, isBettingStage, nextStepLabel } from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import * as api from "@/services/gameService";
import { useTableContext } from "@/state/table";
import type { Session, Snapshot, TablePlayer } from "@/types/table";
import { Check, Crown, Minus, Plus, UserMinus, X } from "lucide-react";
import { ReactNode, useEffect, useState } from "react";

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
  const waiting = table?.pending.length ?? 0;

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
  const { game, room, players, pending, turn } = table;
  const byId = new Map(players.map((p) => [p.id, p]));
  const betting = isBettingStage(game.stage);
  const turnPlayer = game.turn_id ? byId.get(game.turn_id) : undefined;

  return (
    <div className="pb-10">
      {/* approvals */}
      <SectionLabel>Approvals</SectionLabel>
      {pending.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border bg-surface-2/40 p-4 text-center text-sm text-muted-foreground">
          {room.require_approval ? "Nothing waiting for you." : "Auto-approve is on: player actions apply straight away."}
        </p>
      ) : (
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
                <button
                  aria-label={`Reject ${who?.name}`}
                  onClick={() => run("Could not reject", (s) => api.resolveAction(s, action.id, false))}
                  className="grid h-10 w-10 place-items-center rounded-full border-2 border-destructive/60 text-destructive hover:bg-destructive hover:text-destructive-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
                <button
                  aria-label={`Approve ${who?.name}`}
                  onClick={() => run("Could not approve", (s) => api.resolveAction(s, action.id, true))}
                  className="grid h-10 w-10 place-items-center rounded-full bg-gradient-gold text-gold-foreground shadow-gold-glow"
                >
                  <Check className="h-4 w-4" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {/* table flow */}
      <SectionLabel>Table</SectionLabel>
      <div className="flex flex-col gap-2">
        {betting && game.street_done && (
          <PanelButton
            primary
            onClick={() => run("Could not continue", (s) => api.advanceStage(s, game.betting_closed))}
          >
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
            <PanelButton onClick={() => run("Could not end the game", (s) => api.endGame(s))}>End the game</PanelButton>
          </>
        )}
        {game.stage === "showdown" && (
          <p className="rounded-2xl border border-border bg-surface-2/60 p-3 text-xs text-muted-foreground">
            Pick the winners on the table screen.
          </p>
        )}
      </div>

      {/* settings */}
      <SectionLabel>Settings</SectionLabel>
      <Settings table={table} />

      {/* chips */}
      <SectionLabel>Chips</SectionLabel>
      <ul className="flex flex-col gap-2">
        {players.map((p) => (
          <ChipRow key={p.id} player={p} table={table} />
        ))}
      </ul>
    </div>
  );
}

function Settings({ table }: { table: Snapshot }) {
  const run = useHostAction();
  const { room } = table;
  const [small, setSmall] = useState(String(room.small_blind));
  const [big, setBig] = useState(String(room.big_blind));

  useEffect(() => {
    setSmall(String(room.small_blind));
    setBig(String(room.big_blind));
  }, [room.small_blind, room.big_blind]);

  const dirty = Number(small) !== room.small_blind || Number(big) !== room.big_blind;

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-surface-2/60 p-3">
      <label className="flex items-center justify-between gap-3">
        <span>
          <span className="block text-sm font-semibold">Approve player actions</span>
          <span className="block text-xs text-muted-foreground">Off: actions apply as soon as players tap them.</span>
        </span>
        <Switch
          checked={room.require_approval}
          aria-label="Approve player actions"
          onCheckedChange={(on) => run("Could not change the setting", (s) => api.updateSettings(s, { requireApproval: on }))}
        />
      </label>

      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        <NumberField label="Small blind" value={small} onChange={setSmall} />
        <NumberField label="Big blind" value={big} onChange={setBig} />
        <button
          disabled={!dirty}
          onClick={() =>
            run("Could not save the blinds", (s) => api.updateSettings(s, { smallBlind: Number(small), bigBlind: Number(big) }))
          }
          className="h-11 rounded-xl bg-surface-3 px-4 text-sm font-semibold uppercase tracking-wide transition-colors hover:bg-gold/15 hover:text-gold disabled:opacity-40"
        >
          Save
        </button>
      </div>
      <p className="text-[11px] text-muted-foreground">New blinds apply from the next hand.</p>
    </div>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{label}</span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
        inputMode="numeric"
        aria-label={label}
        className="h-11 w-full rounded-xl border border-border-strong bg-surface-2 px-3 font-mono-tabular text-sm outline-none focus:border-gold/60"
      />
    </label>
  );
}

function ChipRow({ player, table }: { player: TablePlayer; table: Snapshot }) {
  const run = useHostAction();
  const { session } = useTableContext();
  const inHand =
    ["preflop", "flop", "turn", "river", "showdown"].includes(table.game.stage) &&
    (player.status === "active" || player.status === "all_in");
  const adjust = (delta: number) => run("Could not update chips", (s) => api.adjustBalance(s, player.id, delta));

  return (
    <li className="flex flex-col gap-2 rounded-2xl bg-surface-2 border border-border/70 p-3">
      <div className="flex items-center gap-3">
        <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-pot ring-1 ring-border-strong text-gold font-display">
          {player.name.charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{player.name}</p>
          <p className="text-[11px] text-muted-foreground font-mono-tabular tabular">
            {player.balance.toLocaleString()} chips{inHand ? " · in the hand" : ""}
          </p>
        </div>
        {!player.is_host && player.id !== session?.playerId && (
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
        <ChipStepper disabled={inHand} label={`Remove 100 from ${player.name}`} onClick={() => adjust(-100)} icon={<Minus className="h-3.5 w-3.5" />} variant="black" />
        <ChipStepper disabled={inHand} label={`Remove 10 from ${player.name}`} onClick={() => adjust(-10)} icon={<Minus className="h-3.5 w-3.5" />} variant="black" small />
        <ChipStepper disabled={inHand} label={`Add 10 to ${player.name}`} onClick={() => adjust(10)} icon={<Plus className="h-3.5 w-3.5" />} variant="white" small />
        <ChipStepper disabled={inHand} label={`Add 100 to ${player.name}`} onClick={() => adjust(100)} icon={<Plus className="h-3.5 w-3.5" />} variant="gold" />
      </div>
    </li>
  );
}

function PanelButton({ children, onClick, primary }: { children: ReactNode; onClick: () => void; primary?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "h-12 rounded-2xl text-sm font-bold uppercase tracking-wide transition-all active:scale-[0.98]",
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
      className="rounded-full border border-border-strong bg-surface-3 px-4 py-2 text-xs font-semibold uppercase tracking-wide hover:border-gold/40"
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
