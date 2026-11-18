import { useCountUp } from "@/hooks/use-count-up";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export function PotDisplay({ pot, size = "lg" }: { pot: number; size?: "lg" | "xl" }) {
  const display = useCountUp(pot, 600);
  const [pulse, setPulse] = useState(false);
  const previous = useRef(pot);

  useEffect(() => {
    if (previous.current === pot) return;
    previous.current = pot;
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 600);
    return () => clearTimeout(t);
  }, [pot]);

  const short = "[@media(max-height:500px)]";
  const dim =
    size === "xl"
      ? `h-56 w-56 sm:h-64 sm:w-64 ${short}:h-40 ${short}:w-40`
      : "h-44 w-44 sm:h-52 sm:w-52";
  const num = size === "xl" ? `text-6xl sm:text-7xl ${short}:text-5xl` : "text-5xl sm:text-6xl";

  return (
    <div className="flex flex-col items-center gap-3">
      <span className="text-[10px] tracking-[0.28em] uppercase text-muted-foreground font-medium">Total Pot</span>
      <div
        data-testid="pot"
        data-pot={pot}
        className={cn("pot-plate rounded-full grid place-items-center select-none", dim, pulse && "animate-pot-pulse")}
      >
        <div className="flex flex-col items-center gap-1">
          <span className={cn("font-display gold-text font-extrabold tabular leading-none", num)}>
            {display.toLocaleString()}
          </span>
          <span className="text-[10px] tracking-[0.3em] uppercase text-gold/70 font-semibold">chips</span>
        </div>
      </div>
    </div>
  );
}
