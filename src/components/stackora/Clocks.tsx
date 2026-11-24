import { useShotClock } from "@/hooks/useAlerts";
import { clockText, levelText } from "@/lib/levels";
import { cn } from "@/lib/utils";
import type { LevelState, TurnInfo } from "@/types/table";
import { Coffee, Pause, Timer } from "lucide-react";
import { useEffect, useState } from "react";

export function ShotClockBar({
  turn,
  clockOffset,
  shotClock,
  you,
}: {
  turn: TurnInfo | null;
  clockOffset: number;
  shotClock: number;
  you: boolean;
}) {
  const clock = useShotClock(turn, clockOffset);
  if (!clock || !turn) return null;
  const left = clock.inBank ? clock.seconds : clock.base;
  const span = clock.inBank ? Math.max(1, turn.time_bank) : shotClock;
  const pct = Math.max(0, Math.min(100, (left / span) * 100));
  const urgent = clock.seconds <= 10;
  return (
    <div className="flex flex-col gap-1" data-testid="shot-clock" role="timer" aria-live="off">
      <div className="flex items-center justify-between text-[11px]">
        <span className={cn("inline-flex items-center gap-1 font-semibold", urgent ? "text-destructive" : "text-muted-foreground")}>
          <Timer className="h-3.5 w-3.5" />
          {clock.inBank ? "Time bank" : you ? "Your time" : "Time"}
        </span>
        <span className={cn("font-mono-tabular", urgent ? "text-destructive font-bold" : "text-foreground/80")}>
          {Math.ceil(left)}s{!clock.inBank && turn.time_bank > 0 ? ` + ${turn.time_bank}s bank` : ""}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div
          className={cn("h-full rounded-full transition-[width] duration-300 ease-linear", urgent ? "bg-destructive" : clock.inBank ? "bg-gold/60" : "bg-gold")}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/** The tournament level and time left, counting down between server updates. */
export function LevelClock({ level, size = "sm" }: { level: LevelState; size?: "sm" | "xl" }) {
  const [shown, setShown] = useState(level.seconds_left);
  useEffect(() => {
    setShown(level.seconds_left);
    if (level.paused || level.seconds_left == null) return;
    const started = Date.now();
    const from = level.seconds_left;
    const id = window.setInterval(() => setShown(Math.max(0, from - (Date.now() - started) / 1000)), 500);
    return () => window.clearInterval(id);
  }, [level.seconds_left, level.paused, level.idx]);

  const isBreak = Boolean(level.level.break);
  if (size === "xl") {
    return (
      <div className="flex flex-col items-center gap-2 text-center" data-testid="level-clock">
        <span className="text-xs uppercase tracking-[0.3em] text-muted-foreground">
          {isBreak ? "Break" : `Level ${level.level_no}`}
          {level.paused && " · paused"}
        </span>
        <span className={cn("font-mono-tabular text-7xl font-bold tabular", level.paused ? "text-muted-foreground" : "gold-text")}>
          {clockText(shown)}
        </span>
        <span className="text-2xl font-semibold">{levelText(level.level)}</span>
        {level.next && <span className="text-sm text-muted-foreground">Next: {levelText(level.next)}</span>}
      </div>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 font-mono-tabular" data-testid="level-clock">
      {isBreak ? <Coffee className="h-3 w-3" /> : level.paused ? <Pause className="h-3 w-3" /> : null}
      {isBreak ? "Break" : `L${level.level_no}`} {clockText(shown)}
    </span>
  );
}
