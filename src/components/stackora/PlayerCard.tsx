import { Player } from "@/state/game";
import { useCountUp } from "@/hooks/use-count-up";
import { cn } from "@/lib/utils";
import { Crown } from "lucide-react";

const statusLabel: Record<Player["status"], string> = {
  "active": "Active",
  "active-turn": "Their Turn",
  "folded": "Folded",
  "all-in": "All In",
};

export function PlayerCard({ player, compact = false }: { player: Player; compact?: boolean }) {
  const chips = useCountUp(player.chips, 600);
  const bet = useCountUp(player.currentBet, 400);

  const isTurn = player.status === "active-turn";
  const isFolded = player.status === "folded";
  const isAllIn = player.status === "all-in";

  return (
    <div
      className={cn(
        "group relative flex items-center gap-3 sm:gap-4 rounded-2xl px-3 sm:px-4 py-3 transition-all duration-300 ease-premium",
        "bg-surface border border-border/70",
        isTurn && "border-gold/60 bg-surface-2 animate-turn-glow scale-[1.015]",
        isAllIn && "border-gold/40",
        isFolded && "opacity-40 grayscale",
        compact && "py-2 px-3",
      )}
    >
      {/* Avatar */}
      <div
        className={cn(
          "relative shrink-0 grid place-items-center rounded-full font-display text-lg",
          compact ? "h-10 w-10 text-base" : "h-12 w-12",
          "bg-gradient-pot ring-1 ring-border-strong text-gold",
        )}
      >
        {player.name.charAt(0).toUpperCase()}
        {player.isHost && (
          <span
            className="absolute -top-1 -right-1 grid place-items-center h-5 w-5 rounded-full bg-gradient-gold text-gold-foreground shadow-chip"
            title="Host"
            aria-label="Host"
          >
            <Crown className="h-3 w-3" />
          </span>
        )}
      </div>

      {/* Name + status */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-semibold text-foreground">
            {player.name}
            {player.isYou && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}
          </span>
        </div>
        <div className="mt-0.5 flex items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
              isTurn && "bg-gold/15 text-gold",
              !isTurn && !isFolded && !isAllIn && "bg-surface-3 text-muted-foreground",
              isFolded && "bg-destructive/20 text-destructive",
              isAllIn && "bg-gold/20 text-gold",
            )}
          >
            {isTurn && <span className="h-1.5 w-1.5 rounded-full bg-gold animate-pulse" />}
            {statusLabel[player.status]}
          </span>
          {player.currentBet > 0 && !isFolded && (
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
              Bet <span className="font-mono-tabular text-foreground">{bet}</span>
            </span>
          )}
        </div>
      </div>

      {/* Chips */}
      <div className="text-right shrink-0">
        <div
          className={cn(
            "font-mono-tabular font-bold tabular leading-none",
            compact ? "text-lg" : "text-2xl sm:text-[26px]",
            isFolded ? "text-muted-foreground" : "text-gold",
          )}
        >
          {chips.toLocaleString()}
        </div>
        <div className="mt-1 text-[10px] tracking-[0.2em] uppercase text-muted-foreground font-medium">
          chips
        </div>
      </div>
    </div>
  );
}
