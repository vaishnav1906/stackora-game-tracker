import { Slider } from "@/components/ui/slider";
import { useCountUp } from "@/hooks/use-count-up";
import { betShortcuts } from "@/lib/tableRules";
import { useEffect, useMemo } from "react";
import { ChipPill } from "./ChipPill";

/** Choose how much to raise TO (the total bet for this street). */
export function BetControls({
  value,
  onChange,
  min,
  max,
  pot,
  currentBet,
  bigBlind,
}: {
  value: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
  pot: number;
  currentBet: number;
  bigBlind: number;
}) {
  const display = useCountUp(value, 250);
  const fixed = min >= max; // only one amount is possible (all-in)

  // keep the amount inside the allowed range as the table moves on
  useEffect(() => {
    if (value > max) onChange(max);
    else if (value < min) onChange(min);
  }, [value, min, max, onChange]);

  const shortcuts = useMemo(() => betShortcuts({ min, max, pot, currentBet }), [min, max, pot, currentBet]);
  const step = Math.max(1, Math.floor(bigBlind / 4));
  const bump = (by: number) => onChange(Math.min(max, Math.max(min, value + by)));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end justify-between">
        <div>
          <div className="text-[10px] tracking-[0.28em] uppercase text-muted-foreground font-medium">
            {currentBet > 0 ? "Raise to" : "Your Bet"}
          </div>
          <div
            data-testid="bet-amount"
            className="font-display gold-text text-4xl sm:text-5xl font-extrabold tabular leading-none mt-1"
          >
            {display.toLocaleString()}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] tracking-[0.28em] uppercase text-muted-foreground font-medium">Max</div>
          <div className="font-mono-tabular text-foreground text-base mt-1">{max.toLocaleString()}</div>
        </div>
      </div>

      <div>
        <Slider
          value={[Math.min(max, Math.max(min, value))]}
          min={min}
          max={Math.max(min, max)}
          step={step}
          disabled={fixed}
          onValueChange={(v) => onChange(v[0])}
          aria-label="Bet amount"
        />
        <div className="flex justify-between mt-1 text-[10px] uppercase tracking-wider text-muted-foreground font-mono-tabular">
          <span>{min.toLocaleString()}</span>
          <span>{max.toLocaleString()}</span>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <ChipPill variant="white" label={`+${bigBlind}`} onClick={() => bump(bigBlind)} disabled={fixed} />
        <ChipPill variant="red" label={`+${bigBlind * 5}`} onClick={() => bump(bigBlind * 5)} disabled={fixed} />
        <ChipPill variant="blue" label={`+${bigBlind * 10}`} onClick={() => bump(bigBlind * 10)} disabled={fixed} />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {shortcuts.map((s) => (
          <ChipPill
            key={s.label}
            variant="black"
            label={s.value.toLocaleString()}
            sublabel={s.label}
            onClick={() => onChange(s.value)}
          />
        ))}
      </div>
    </div>
  );
}
