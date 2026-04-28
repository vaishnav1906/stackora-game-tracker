import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useGame } from "@/state/game";
import { Crown, Check, X, Minus, Plus, Trophy, RotateCcw, Inbox } from "lucide-react";
import { ChipPill } from "./ChipPill";
import { cn } from "@/lib/utils";

export function HostPanelTrigger() {
  const { state } = useGame();
  const pendingCount = state.pending.length;

  return (
    <Sheet>
      <SheetTrigger asChild>
        <button
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-gradient-gold pl-3 pr-4 py-2.5 text-gold-foreground shadow-gold-glow transition-transform duration-200 ease-premium hover:scale-105 active:scale-95"
          aria-label="Host controls"
        >
          <Crown className="h-4 w-4" />
          <span className="text-sm font-semibold tracking-wide">Host</span>
          {pendingCount > 0 && (
            <span className="ml-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-bold text-destructive-foreground">
              {pendingCount}
            </span>
          )}
        </button>
      </SheetTrigger>
      <SheetContent
        side="right"
        className="w-full sm:max-w-md bg-surface border-l border-border-strong overflow-y-auto"
      >
        <SheetHeader className="text-left">
          <SheetTitle className="font-display text-2xl">
            <span className="gold-text">Host</span> Controls
          </SheetTitle>
          <p className="text-sm text-muted-foreground">You control the table.</p>
        </SheetHeader>

        <HostPanelBody />
      </SheetContent>
    </Sheet>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-7 mb-3 flex items-center gap-3">
      <span className="text-[10px] tracking-[0.3em] uppercase text-muted-foreground font-semibold">
        {children}
      </span>
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

function HostPanelBody() {
  const { state, actions } = useGame();
  const playerName = (id: string) => state.players.find((p) => p.id === id)?.name ?? "—";

  return (
    <div className="pb-10">
      <SectionLabel>Pending</SectionLabel>

      {state.pending.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-surface-2/40 py-8 text-muted-foreground">
          <Inbox className="h-5 w-5" />
          <p className="text-sm">All caught up</p>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {state.pending.map((a) => (
            <li
              key={a.id}
              className="animate-slide-up rounded-2xl border border-gold/30 bg-surface-2 p-3 shadow-elevated"
            >
              <div className="flex items-center gap-3">
                <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-pot ring-1 ring-border-strong text-gold font-display">
                  {playerName(a.playerId).charAt(0)}
                </div>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="text-foreground">
                    <span className="font-semibold">{playerName(a.playerId)}</span> wants to{" "}
                    <span className="font-semibold capitalize">{a.kind}</span>
                  </p>
                  {a.kind !== "fold" && (
                    <p className="text-[11px] text-muted-foreground tabular font-mono-tabular">
                      Amount {a.amount.toLocaleString()}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => actions.resolvePending(a.id, false)}
                    className="grid h-9 w-9 place-items-center rounded-xl border border-destructive/50 text-destructive transition-colors hover:bg-destructive hover:text-destructive-foreground"
                    aria-label="Reject"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  <button
                    onClick={() => actions.resolvePending(a.id, true)}
                    className="grid h-9 w-9 place-items-center rounded-xl bg-success text-success-foreground transition-transform hover:scale-105"
                    aria-label="Approve"
                  >
                    <Check className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <SectionLabel>Chips</SectionLabel>
      <ul className="flex flex-col gap-2">
        {state.players.map((p) => (
          <li
            key={p.id}
            className="flex items-center gap-3 rounded-2xl bg-surface-2 border border-border/70 p-3"
          >
            <div className="grid h-9 w-9 place-items-center rounded-full bg-gradient-pot ring-1 ring-border-strong text-gold font-display">
              {p.name.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground truncate">{p.name}</p>
              <p className="text-[11px] text-muted-foreground font-mono-tabular tabular">
                {p.chips.toLocaleString()} chips
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <ChipStepper onClick={() => actions.setChips(p.id, p.chips - 100)} icon={<Minus className="h-3.5 w-3.5" />} variant="black" />
              <ChipStepper onClick={() => actions.setChips(p.id, p.chips - 10)} icon={<Minus className="h-3.5 w-3.5" />} variant="black" small />
              <ChipStepper onClick={() => actions.setChips(p.id, p.chips + 10)} icon={<Plus className="h-3.5 w-3.5" />} variant="white" small />
              <ChipStepper onClick={() => actions.setChips(p.id, p.chips + 100)} icon={<Plus className="h-3.5 w-3.5" />} variant="gold" />
            </div>
          </li>
        ))}
      </ul>

      <SectionLabel>Round</SectionLabel>
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={actions.endRound}
          className="inline-flex items-center justify-center gap-2 rounded-2xl border border-destructive/50 bg-transparent px-4 py-3 text-sm font-semibold text-destructive transition-colors hover:bg-destructive hover:text-destructive-foreground"
        >
          <RotateCcw className="h-4 w-4" /> End Round
        </button>
        <details className="rounded-2xl bg-surface-2 border border-border/70 px-4 py-3 group">
          <summary className="flex items-center justify-between cursor-pointer text-sm font-semibold text-foreground list-none">
            <span className="inline-flex items-center gap-2"><Trophy className="h-4 w-4 text-gold" /> Award Pot</span>
            <span className="text-xs text-muted-foreground group-open:rotate-180 transition-transform">▾</span>
          </summary>
          <ul className="mt-3 flex flex-col gap-1.5">
            {state.players.filter((p) => p.status !== "folded").map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => actions.awardPot(p.id)}
                  className="w-full rounded-xl bg-surface-3 px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-gold/15 hover:text-gold"
                >
                  {p.name}
                </button>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  );
}

function ChipStepper({
  onClick,
  icon,
  variant,
  small,
}: {
  onClick: () => void;
  icon: React.ReactNode;
  variant: "white" | "black" | "gold";
  small?: boolean;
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
