import { primeSpeechOnFirstTap, say, toSpeech } from "@/lib/announce";
import type { LogEntry } from "@/types/table";
import { useEffect, useRef } from "react";

/**
 * Says each new move out loud as it reaches this phone. Only new lines: opening the table doesn't read the history,
 * and if many piled up (the phone was asleep) only the last few are said.
 */
export function useAnnouncements(log: LogEntry[] | undefined, enabled: boolean) {
  const last = useRef<number | null>(null);

  useEffect(() => {
    if (enabled) primeSpeechOnFirstTap();
  }, [enabled]);

  useEffect(() => {
    if (!log) return;
    const newest = log.reduce((max, e) => Math.max(max, e.id), 0);
    if (last.current === null) {
      last.current = newest;
      return;
    }
    const seen = last.current;
    last.current = Math.max(seen, newest);
    if (!enabled) return;
    const lines = log
      .filter((e) => e.id > seen)
      .sort((a, b) => a.id - b.id)
      .map((e) => toSpeech(e.message))
      .filter((line): line is string => Boolean(line));
    lines.slice(-3).forEach(say);
  }, [log, enabled]);
}
