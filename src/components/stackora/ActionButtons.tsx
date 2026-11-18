import { describeAction, raiseWording } from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import type { ActionType, PendingAction, TurnInfo } from "@/types/table";
import { Loader2, X } from "lucide-react";

export function ActionButtons({
  turn,
  currentBet,
  raiseTo,
  pending,
  busy,
  onAction,
  onCancel,
  layout = "horizontal",
}: {
  turn: TurnInfo;
  currentBet: number;
  raiseTo: number;
  pending: PendingAction | null;
  busy: boolean;
  onAction: (type: ActionType, amount: number) => void;
  onCancel: () => void;
  layout?: "horizontal" | "vertical";
}) {
  if (pending) {
    return (
      <div
        className="shimmer flex items-center justify-between gap-3 rounded-2xl border border-gold/30 bg-surface-2 min-h-14 px-4 py-2"
        role="status"
        aria-live="polite"
        data-testid="pending-action"
      >
        <div className="flex items-center gap-3 min-w-0">
          <Loader2 className="h-4 w-4 animate-spin text-gold shrink-0" />
          <span className="text-sm font-medium tracking-wide text-foreground/90">
            Waiting for the host to approve: <b className="text-gold">{describeAction(pending, turn)}</b>
          </span>
        </div>
        <button
          onClick={onCancel}
          className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface-3 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide hover:border-gold/40"
        >
          <X className="h-3 w-3" /> Cancel
        </button>
      </div>
    );
  }

  if (busy) {
    return (
      <div
        className="shimmer flex items-center justify-center gap-3 rounded-2xl border border-gold/30 bg-surface-2 h-14 px-6"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="h-4 w-4 animate-spin text-gold" />
        <span className="text-sm font-medium tracking-wide text-foreground/90">Updating table...</span>
      </div>
    );
  }

  const wording = raiseWording(currentBet, raiseTo, turn.max_raise_to);

  return (
    <div className={cn("grid gap-3", layout === "horizontal" ? "grid-cols-[1fr_1fr_1.4fr]" : "grid-cols-1")}>
      <button
        onClick={() => onAction("fold", 0)}
        className={cn(
          "group relative h-14 rounded-2xl border-2 border-destructive/60 bg-transparent",
          "text-destructive font-semibold tracking-wide text-sm uppercase",
          "transition-all duration-200 ease-premium",
          "hover:bg-destructive hover:text-destructive-foreground hover:border-destructive",
          "active:scale-[0.98]",
        )}
      >
        Fold
      </button>

      {turn.can_check ? (
        <button
          onClick={() => onAction("check", 0)}
          className={cn(
            "group relative h-14 rounded-2xl bg-surface-3 border border-border-strong",
            "text-foreground font-semibold tracking-wide text-sm uppercase",
            "transition-all duration-200 ease-premium hover:bg-surface-2 hover:border-gold/40 active:scale-[0.98]",
          )}
        >
          Check
        </button>
      ) : (
        <button
          onClick={() => onAction("call", 0)}
          className={cn(
            "group relative h-14 rounded-2xl bg-surface-3 border border-border-strong",
            "text-foreground font-semibold tracking-wide text-sm uppercase",
            "transition-all duration-200 ease-premium hover:bg-surface-2 hover:border-gold/40 active:scale-[0.98]",
          )}
        >
          <span className="flex flex-col items-center gap-0.5 leading-none">
            <span>Call</span>
            <span className="text-[11px] font-mono-tabular text-gold">{turn.to_call.toLocaleString()}</span>
          </span>
        </button>
      )}

      <button
        onClick={() => onAction("raise", raiseTo)}
        disabled={!turn.can_raise}
        className={cn(
          "group relative h-14 rounded-2xl bg-gradient-raise",
          "text-gold-foreground font-bold tracking-wide text-sm uppercase",
          "shadow-gold-glow transition-all duration-200 ease-premium",
          "hover:brightness-110 hover:-translate-y-0.5 active:scale-[0.98]",
          "disabled:opacity-40 disabled:shadow-none disabled:hover:translate-y-0 disabled:hover:brightness-100",
        )}
      >
        <span className="flex flex-col items-center gap-0.5 leading-none">
          <span>{wording.verb}</span>
          {turn.can_raise && <span className="text-[11px] font-mono-tabular opacity-90">{raiseTo.toLocaleString()}</span>}
        </span>
      </button>
    </div>
  );
}
