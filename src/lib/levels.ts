// Tournament blind levels: a ready-made structure and the wording for the clock.
import type { BlindLevel } from "@/types/table";

// big blind as a multiple of the starting big blind, level by level (a common home-game structure)
const STEPS = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100];

/** Round a blind to a number people can count in chips: 1, 2, 5, 10, 25, 50, 100 ... */
function niceChips(n: number) {
  if (n < 10) return Math.max(1, Math.round(n));
  const unit = n < 100 ? 5 : n < 1000 ? 25 : 100;
  return Math.round(n / unit) * unit;
}

export function buildLevels(opts: {
  startBigBlind: number;
  minutes: number;
  levels: number;
  /** A break after every N levels (0: no breaks). */
  breakEvery?: number;
  breakMinutes?: number;
  /** Antes start from this level number (0: no antes). */
  antesFrom?: number;
}): BlindLevel[] {
  const { startBigBlind, minutes, levels, breakEvery = 0, breakMinutes = 10, antesFrom = 0 } = opts;
  const out: BlindLevel[] = [];
  for (let i = 0; i < Math.min(levels, STEPS.length); i++) {
    const bb = niceChips(startBigBlind * STEPS[i]);
    // the small blind is half the big blind, rounded down to countable chips (125 -> 60, not 65)
    const half = bb / 2;
    const unit = half < 10 ? 1 : half < 100 ? 5 : half < 1000 ? 25 : 100;
    const sb = Math.max(1, Math.floor(half / unit) * unit);
    const ante = antesFrom > 0 && i + 1 >= antesFrom ? Math.max(1, niceChips(bb / 10)) : 0;
    out.push({ sb: Math.min(sb, bb), bb, ante, minutes });
    if (breakEvery > 0 && (i + 1) % breakEvery === 0 && i + 1 < levels) out.push({ break: true, minutes: breakMinutes });
  }
  return out;
}

export function levelText(level: BlindLevel | null | undefined) {
  if (!level) return "";
  if (level.break) return `Break · ${level.minutes} min`;
  return `${level.sb}/${level.bb}${level.ante ? ` · ante ${level.ante}` : ""}`;
}

/** 754 -> "12:34", 4000 -> "1:06:40". */
export function clockText(seconds: number | null | undefined) {
  if (seconds == null || !Number.isFinite(seconds)) return "--:--";
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Validate payouts typed as "50, 30, 20". Returns the numbers or null. */
export function parsePayouts(text: string): number[] | null {
  const parts = text
    .split(/[,\s/]+/)
    .map((x) => x.replace("%", ""))
    .filter(Boolean)
    .map(Number);
  if (!parts.length || parts.some((n) => !Number.isFinite(n) || n <= 0)) return null;
  const total = parts.reduce((a, b) => a + b, 0);
  return Math.abs(total - 100) < 0.01 ? parts : null;
}
