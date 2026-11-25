// @vitest-environment jsdom
// Spoken announcements: what each move sounds like, and that only new moves are said.
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAnnouncements } from "@/hooks/useAnnouncements";
import { toSpeech } from "@/lib/announce";
import type { LogEntry } from "@/types/table";

describe("what is said", () => {
  it.each([
    ["Ann folds", "Ann folds"],
    ["Ann checks", "Ann checks"],
    ["Ann calls 20", "Ann calls 20"],
    ["Ann calls 130 (all-in)", "Ann calls 130, all in"],
    ["Ann bets 40", "Ann bets 40"],
    ["Ann raises to 120", "Ann raises to 120"],
    ["Ann raises to 500 (all-in)", "Ann is all in for 500"],
    ["Ann bets 75 (all-in)", "Ann is all in for 75"],
    ["Flop", "The flop"],
    ["River", "The river"],
    ["Showdown", "Showdown"],
    ["Bob wins 120", "Bob wins 120"],
    ["Bob wins 30 (everyone else folded)", "Bob wins 30"],
    ["Ann & Bob win 60", "Ann and Bob win 60"],
    ["Host wins 90 (side pot 1)", "Host wins 90, side pot 1"],
    ["Ann wins 38 (run 1)", "Ann wins 38, run 1"],
    ["Cat ran out of time", "Cat ran out of time"],
    ["Everyone is all-in", "Everyone is all in"],
    ["Host undid Ann's raise", "Undo: Ann's raise"],
    ["Dan is out in place 3", "Dan is out in place 3"],
    ["Blinds go up to 20/40, ante 5", "Blinds go up to 20 and 40, ante 5"],
    ["Hand 4: Ann deals a bomb pot. Everyone puts in 50. Deal the flop", "Bomb pot"],
  ])("%s -> %s", (line, spoken) => expect(toSpeech(line)).toBe(spoken));

  it("stays quiet for housekeeping lines", () => {
    for (const line of ["Zed joined", "Host set Ann's chips to 900", "Hand 2: Ann deals. Blinds 10/20", "Clock paused"]) {
      expect(toSpeech(line)).toBeNull();
    }
  });
});

describe("when it speaks", () => {
  const spoken: string[] = [];
  beforeEach(() => {
    spoken.length = 0;
    vi.stubGlobal("SpeechSynthesisUtterance", function (this: { text: string }, text: string) {
      this.text = text;
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: { speak: (u: { text: string }) => spoken.push(u.text) },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const log = (...messages: string[]): LogEntry[] => messages.map((message, i) => ({ id: i + 1, hand_no: 1, message }));

  it("says only moves that arrive after the table opened", () => {
    const { rerender } = renderHook(({ entries, on }) => useAnnouncements(entries, on), {
      initialProps: { entries: log("Ann calls 20", "Bob checks"), on: true },
    });
    expect(spoken).toEqual([]); // history isn't read out
    rerender({ entries: log("Ann calls 20", "Bob checks", "Flop", "Zed joined", "Ann bets 40"), on: true });
    expect(spoken).toEqual(["The flop", "Ann bets 40"]);
  });

  it("stays silent when switched off, and after a long sleep says only the last few", () => {
    const { rerender } = renderHook(({ entries, on }) => useAnnouncements(entries, on), {
      initialProps: { entries: log("Ann folds"), on: false },
    });
    rerender({ entries: log("Ann folds", "Bob checks"), on: false });
    expect(spoken).toEqual([]);
    rerender({ entries: log("Ann folds", "Bob checks", "Cat checks", "Turn", "Ann checks", "Bob bets 60", "Cat folds"), on: true });
    expect(spoken).toEqual(["Ann checks", "Bob bets 60", "Cat folds"]);
  });
});
