import { useGame } from "@/state/game";
import { useCountUp } from "@/hooks/use-count-up";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

export function PotDisplay({ size = "lg" }: { size?: "lg" | "xl" }) {
  const { state } = useGame();
  const display = useCountUp(state.pot, 600);
  const [pulse, setPulse] = useState(false);

  useEffect(() => {
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 600);
    return () => clearTimeout(t);
  }, [state.potBumpKey]);

  const dim = size === "xl" ? "h-56 w-56 sm:h-64 sm:w-64" : "h-44 w-44 sm:h-52 sm:w-52";
  const num = size === "xl" ? "text-6xl sm:text-7xl" : "text-5xl sm:text-6xl";

  return (
    <div className="flex flex-col items-center gap-3">
      <span className="text-[10px] tracking-[0.28em] uppercase text-muted-foreground font-medium">
        Total Pot
      </span>
      <div
        className={cn(
          "pot-plate rounded-full grid place-items-center select-none",
          dim,
          pulse && "animate-pot-pulse",
        )}
      >
        <div className="flex flex-col items-center gap-1">
          <span className={cn("font-display gold-text font-extrabold tabular leading-none", num)}>
            {display.toLocaleString()}
          </span>
          <span className="text-[10px] tracking-[0.3em] uppercase text-gold/70 font-semibold">
            chips
          </span>
        </div>
      </div>
    </div>
  );
}
