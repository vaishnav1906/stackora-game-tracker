import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";

export function ActionButtons({
  onFold,
  onCall,
  onRaise,
  callAmount,
  raiseAmount,
  waiting,
  layout = "horizontal",
}: {
  onFold: () => void;
  onCall: () => void;
  onRaise: () => void;
  callAmount: number;
  raiseAmount: number;
  waiting: boolean;
  layout?: "horizontal" | "vertical";
}) {
  if (waiting) {
    return (
      <div
        className={cn(
          "shimmer flex items-center justify-center gap-3 rounded-2xl border border-gold/30 bg-surface-2 h-14 px-6",
        )}
        role="status"
        aria-live="polite"
      >
        <Loader2 className="h-4 w-4 animate-spin text-gold" />
        <span className="text-sm font-medium tracking-wide text-foreground/90">
          Waiting for host…
        </span>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "grid gap-3",
        layout === "horizontal" ? "grid-cols-[1fr_1fr_1.4fr]" : "grid-cols-1",
      )}
    >
      {/* Fold — outlined red */}
      <button
        onClick={onFold}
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

      {/* Call — neutral, gold text */}
      <button
        onClick={onCall}
        className={cn(
          "group relative h-14 rounded-2xl bg-surface-3 border border-border-strong",
          "text-foreground font-semibold tracking-wide text-sm uppercase",
          "transition-all duration-200 ease-premium",
          "hover:bg-surface-2 hover:border-gold/40",
          "active:scale-[0.98]",
        )}
      >
        <span className="flex flex-col items-center gap-0.5 leading-none">
          <span>Call</span>
          <span className="text-[11px] font-mono-tabular text-gold">{callAmount.toLocaleString()}</span>
        </span>
      </button>

      {/* Raise — primary gold */}
      <button
        onClick={onRaise}
        className={cn(
          "group relative h-14 rounded-2xl bg-gradient-raise",
          "text-gold-foreground font-bold tracking-wide text-sm uppercase",
          "shadow-gold-glow",
          "transition-all duration-200 ease-premium",
          "hover:brightness-110 hover:-translate-y-0.5",
          "active:scale-[0.98]",
        )}
      >
        <span className="flex flex-col items-center gap-0.5 leading-none">
          <span>Raise</span>
          <span className="text-[11px] font-mono-tabular opacity-90">
            {raiseAmount.toLocaleString()}
          </span>
        </span>
      </button>
    </div>
  );
}
