import { Slider } from "@/components/ui/slider";
import { ChipPill } from "./ChipPill";
import { useGame } from "@/state/game";
import { useEffect, useMemo, useState } from "react";
import { useCountUp } from "@/hooks/use-count-up";

export function BetControls({
  value,
  onChange,
  max,
}: {
  value: number;
  onChange: (n: number) => void;
  max: number;
}) {
  const { state } = useGame();
  const display = useCountUp(value, 250);

  const min = state.callAmount;

  // Clamp on max change
  useEffect(() => {
    if (value > max) onChange(max);
    if (value < min) onChange(min);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [max, min]);

  const shortcuts = useMemo(
    () => [
      { label: "Min", value: min },
      { label: "½ Pot", value: Math.min(max, Math.max(min, Math.round(state.pot / 2))) },
      { label: "Pot", value: Math.min(max, Math.max(min, state.pot)) },
      { label: "All In", value: max },
    ],
    [min, max, state.pot],
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Live value */}
      <div className="flex items-end justify-between">
        <div>
          <div className="text-[10px] tracking-[0.28em] uppercase text-muted-foreground font-medium">
            Your Bet
          </div>
          <div className="font-display gold-text text-4xl sm:text-5xl font-extrabold tabular leading-none mt-1">
            {display.toLocaleString()}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] tracking-[0.28em] uppercase text-muted-foreground font-medium">
            Max
          </div>
          <div className="font-mono-tabular text-foreground text-base mt-1">{max.toLocaleString()}</div>
        </div>
      </div>

      {/* Slider */}
      <div>
        <Slider
          value={[value]}
          min={min}
          max={max}
          step={5}
          onValueChange={(v) => onChange(v[0])}
        />
        <div className="flex justify-between mt-1 text-[10px] uppercase tracking-wider text-muted-foreground font-mono-tabular">
          <span>{min.toLocaleString()}</span>
          <span>{max.toLocaleString()}</span>
        </div>
      </div>

      {/* Quick increments — chips */}
      <div className="flex items-center gap-2 flex-wrap">
        <ChipPill variant="white" label="+10" onClick={() => onChange(Math.min(max, value + 10))} />
        <ChipPill variant="red" label="+50" onClick={() => onChange(Math.min(max, value + 50))} />
        <ChipPill variant="blue" label="+100" onClick={() => onChange(Math.min(max, value + 100))} />
      </div>

      {/* Shortcut row */}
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
