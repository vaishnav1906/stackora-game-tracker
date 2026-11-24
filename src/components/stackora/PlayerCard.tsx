import { useCountUp } from "@/hooks/use-count-up";
import { statusLabel } from "@/lib/tableRules";
import { cn } from "@/lib/utils";
import type { TablePlayer } from "@/types/table";
import { Crown, Shield } from "lucide-react";

function Badges({ badges }: { badges: string[] }) {
  return (
    <>
      {badges.map((badge) => (
        <span
          key={badge}
          title={{ D: "Dealer", SB: "Small blind", BB: "Big blind", STR: "Straddle" }[badge] ?? badge}
          className={cn(
            "grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1 text-[9px] font-bold tracking-wide",
            badge === "D" ? "bg-[hsl(45_30%_94%)] text-[hsl(150_30%_10%)]" : "bg-surface-3 text-gold ring-1 ring-gold/30",
          )}
        >
          {badge}
        </span>
      ))}
    </>
  );
}

export function PlayerCard({
  player,
  compact = false,
  isYou = false,
  isTurn = false,
  badges = [],
  lobby = false,
}: {
  player: TablePlayer;
  compact?: boolean;
  isYou?: boolean;
  isTurn?: boolean;
  /** Table positions: "D" (dealer), "SB", "BB", "STR" (straddle). */
  badges?: string[];
  /** In the lobby everyone is simply "Ready" rather than "Next hand". */
  lobby?: boolean;
}) {
  const chips = useCountUp(player.balance, 600);
  const bet = useCountUp(player.bet, 400);

  const isFolded = player.status === "folded";
  const isAllIn = player.status === "all_in";
  const isSidelined = player.status === "out" || player.status === "waiting" || player.status === "pending";

  return (
    <div
      data-testid={`player-${player.name}`}
      className={cn(
        "group relative flex items-center gap-3 sm:gap-4 rounded-2xl px-3 sm:px-4 py-3 transition-all duration-300 ease-premium",
        "bg-surface border border-border/70",
        isTurn && "border-gold/60 bg-surface-2 animate-turn-glow scale-[1.015]",
        isAllIn && "border-gold/40",
        isFolded && "opacity-40 grayscale",
        isSidelined && "opacity-60",
        compact && "py-2 px-3",
      )}
    >
      {/* Avatar */}
      <div
        className={cn(
          "relative grid place-items-center rounded-full font-display font-bold bg-gradient-pot ring-1 ring-border-strong text-gold",
          compact ? "h-9 w-9 text-sm" : "h-11 w-11 sm:h-12 sm:w-12 text-lg",
        )}
      >
        {player.name.charAt(0).toUpperCase()}
        {player.is_host && (
          <span
            className="absolute -top-1 -right-1 grid place-items-center h-5 w-5 rounded-full bg-gradient-gold text-gold-foreground shadow-chip"
            title="Host"
            aria-label="Host"
          >
            <Crown className="h-3 w-3" />
          </span>
        )}
        {player.is_cohost && (
          <span
            className="absolute -top-1 -right-1 grid place-items-center h-5 w-5 rounded-full bg-surface-3 text-gold ring-1 ring-gold/40"
            title="Co-host"
            aria-label="Co-host"
          >
            <Shield className="h-3 w-3" />
          </span>
        )}
      </div>

      {/* Name + status */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-semibold text-foreground">
            {player.name}
            {isYou && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}
          </span>
          {!compact && <Badges badges={badges} />}
        </div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
          {compact && <Badges badges={badges} />}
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
            {isTurn
              ? isYou
                ? "Your turn"
                : "Their turn"
              : lobby
                ? "Ready"
                : player.eliminated && player.status === "out"
                  ? "Knocked out"
                  : statusLabel(player.status)}
          </span>
          {player.bet > 0 && !isFolded && (
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">
              Bet <span className="font-mono-tabular text-foreground">{bet.toLocaleString()}</span>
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
            isFolded || isSidelined ? "text-muted-foreground" : "text-gold",
          )}
        >
          {chips.toLocaleString()}
        </div>
        <div className="mt-1 text-[10px] tracking-[0.2em] uppercase text-muted-foreground font-medium">chips</div>
      </div>
    </div>
  );
}
