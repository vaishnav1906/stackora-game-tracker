import { useEffect, useRef, useState } from "react";
import { loadPrefs, Prefs, savePrefs } from "@/lib/prefs";
import type { TurnInfo } from "@/types/table";

export function usePrefs(): [Prefs, (next: Partial<Prefs>) => void] {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs());
  useEffect(() => {
    const sync = () => setPrefs(loadPrefs());
    window.addEventListener("stackora-prefs", sync);
    return () => window.removeEventListener("stackora-prefs", sync);
  }, []);
  return [prefs, (next) => savePrefs({ ...prefs, ...next })];
}

let audio: AudioContext | null = null;

/** A short two-note chime, made on the fly (no sound file to download). */
export function chime(kind: "turn" | "hurry" = "turn") {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio = audio ?? new Ctx();
    if (audio.state === "suspended") void audio.resume();
    const notes = kind === "turn" ? [660, 880] : [880, 880];
    notes.forEach((freq, i) => {
      const osc = audio!.createOscillator();
      const gain = audio!.createGain();
      const start = audio!.currentTime + i * 0.16;
      osc.frequency.value = freq;
      osc.type = "sine";
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.14);
      osc.connect(gain).connect(audio!.destination);
      osc.start(start);
      osc.stop(start + 0.15);
    });
  } catch {
    // no sound available: vibration and the screen still show it
  }
}

function buzz(pattern: number[]) {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // not supported (iPhone): fine
  }
}

/** Chime and vibrate when it becomes this player's turn, and again when their clock is nearly out. */
export function useTurnAlerts(isMyTurn: boolean, secondsLeft: number | null) {
  const [prefs] = usePrefs();
  const was = useRef(false);
  const warned = useRef(false);

  useEffect(() => {
    if (isMyTurn && !was.current) {
      if (prefs.sound) chime("turn");
      if (prefs.vibrate) buzz([180, 90, 180]);
      warned.current = false;
    }
    was.current = isMyTurn;
  }, [isMyTurn, prefs.sound, prefs.vibrate]);

  useEffect(() => {
    if (!isMyTurn || secondsLeft == null || warned.current) return;
    if (secondsLeft <= 10 && secondsLeft > 0) {
      warned.current = true;
      if (prefs.sound) chime("hurry");
      if (prefs.vibrate) buzz([400]);
    }
  }, [isMyTurn, secondsLeft, prefs.sound, prefs.vibrate]);
}

type WakeLockSentinelLike = { release: () => Promise<void> };

/** Keep the screen on while a game is open (where the browser allows it). */
export function useKeepAwake(active: boolean) {
  const [prefs] = usePrefs();
  useEffect(() => {
    const wakeLock = (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinelLike> } })
      .wakeLock;
    if (!active || !prefs.keepAwake || !wakeLock) return;
    let lock: WakeLockSentinelLike | null = null;
    let cancelled = false;
    const take = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await wakeLock.request("screen");
        if (cancelled) void next.release();
        else lock = next;
      } catch {
        // battery saver or no permission: the phone may sleep, and the game catches up when it wakes
      }
    };
    void take();
    document.addEventListener("visibilitychange", take); // the lock is dropped whenever the page is hidden
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", take);
      void lock?.release().catch(() => undefined);
    };
  }, [active, prefs.keepAwake]);
}

/** Seconds until a server time, ticking every second (uses the server clock offset). */
export function useCountdown(target: string | null | undefined, clockOffset: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [target]);
  if (!target) return null;
  return Math.max(0, (new Date(target).getTime() - (now + clockOffset)) / 1000);
}

/** Seconds left for the player on the clock: the shot clock first, then their time bank. */
export function useShotClock(turn: TurnInfo | null, clockOffset: number) {
  const base = useCountdown(turn?.clock_at, clockOffset);
  const total = useCountdown(turn?.deadline, clockOffset);
  if (!turn?.deadline || total == null) return null;
  const inBank = base != null && base <= 0;
  return { seconds: total, inBank, base: base ?? 0 };
}
