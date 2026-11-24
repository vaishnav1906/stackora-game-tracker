// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  awardsReady,
  betShortcuts,
  describeAction,
  friendlyError,
  isBettingStage,
  needsWinner,
  nextStepLabel,
  potTitle,
  raiseWording,
  seatBadges,
  stageLabel,
  statusLabel,
} from "@/lib/tableRules";
import { BackendError, resolveLocalUrl, toBackendError } from "@/lib/backend";
import type { Snapshot, TablePlayer, TurnInfo } from "@/types/table";

describe("friendlyError", () => {
  it("has plain-language text for every error the SQL engine can raise", () => {
    const sql = readFileSync("supabase/002_game_engine.sql", "utf8");
    const codes = new Set([...sql.matchAll(/raise exception '([a-z_]+)'/g)].map((m) => m[1]));
    expect(codes.size).toBeGreaterThan(25);
    const missing = [...codes].filter((code) => friendlyError(new BackendError(code)) === friendlyError(new BackendError("???")));
    expect(missing).toEqual([]);
  });

  it("falls back sensibly for unknown or non-error values", () => {
    expect(friendlyError(new BackendError("not_your_turn"))).toBe("It isn't your turn.");
    expect(friendlyError(new Error("not_your_turn"))).toBe("It isn't your turn.");
    expect(friendlyError(undefined)).toBe("Something went wrong. Please try again.");
    expect(friendlyError(new Error("x".repeat(500)))).toBe("Something went wrong. Please try again.");
    expect(friendlyError(new Error("Short custom message"))).toBe("Short custom message");
  });

  it("turns server messages into error codes", () => {
    expect(toBackendError("name_taken").code).toBe("name_taken");
    expect(toBackendError("some Postgres: error text").code).toBe("request_failed");
    expect(toBackendError(undefined).code).toBe("request_failed");
  });
});

describe("labels", () => {
  it("names each street and the host's next button", () => {
    expect(stageLabel("preflop")).toBe("Pre-flop");
    expect(nextStepLabel("preflop", false)).toBe("Deal the flop");
    expect(nextStepLabel("flop", false)).toBe("Deal the turn");
    expect(nextStepLabel("turn", false)).toBe("Deal the river");
    expect(nextStepLabel("river", false)).toBe("Go to showdown");
    expect(nextStepLabel("flop", true)).toBe("Go to showdown"); // nobody can bet any more
    expect(statusLabel("all_in")).toBe("All in");
    expect(isBettingStage("river")).toBe(true);
    expect(isBettingStage("showdown")).toBe(false);
  });

  it("describes pending actions for the host", () => {
    const turn: TurnInfo = {
      player_id: "p", to_call: 40, can_check: false, can_raise: true, raise_locked: false, min_raise_to: 80,
      max_raise_to: 500, started_at: null, clock_at: null, deadline: null, time_bank: 0,
    };
    expect(describeAction({ type: "fold", amount: 0 }, turn)).toBe("fold");
    expect(describeAction({ type: "call", amount: 0 }, turn)).toBe("call 40");
    expect(describeAction({ type: "raise", amount: 1200 }, turn)).toBe("raise to 1,200");
    expect(describeAction({ type: "check", amount: 0 }, null)).toBe("check");
  });

  it("words the main button by what it will do", () => {
    expect(raiseWording(0, 40, 1000).verb).toBe("Bet");
    expect(raiseWording(20, 60, 1000).verb).toBe("Raise");
    expect(raiseWording(20, 1000, 1000).verb).toBe("All In");
  });

  it("titles pots", () => {
    const pot = (idx: number) => ({ idx, amount: 10, eligible: ["a", "b"] });
    expect(potTitle(pot(0), 1)).toBe("Pot");
    expect(potTitle(pot(0), 3)).toBe("Main pot");
    expect(potTitle(pot(2), 3)).toBe("Side pot 2");
  });
});

describe("bet shortcuts", () => {
  it("stay inside the allowed range", () => {
    const s = betShortcuts({ min: 40, max: 500, pot: 60, currentBet: 20 });
    expect(s.map((x) => x.label)).toEqual(["Min", "½ Pot", "Pot", "All In"]);
    expect(s.every((x) => x.value >= 40 && x.value <= 500)).toBe(true);
    expect(s[0].value).toBe(40);
    expect(s[3].value).toBe(500);
  });

  it("size pot raises from the pot after calling", () => {
    // pot 100, bet to call 20: pot-sized raise = 20 + (100 + 20) = 140; half pot = 20 + 60 = 80
    const s = betShortcuts({ min: 40, max: 1000, pot: 100, currentBet: 20 });
    expect(s[1].value).toBe(80);
    expect(s[2].value).toBe(140);
  });

  it("clamp to the stack and to the minimum", () => {
    expect(betShortcuts({ min: 40, max: 90, pot: 400, currentBet: 20 })[2].value).toBe(90);
    expect(betShortcuts({ min: 40, max: 1000, pot: 0, currentBet: 0 })[1].value).toBe(40);
    const forced = betShortcuts({ min: 300, max: 300, pot: 50, currentBet: 100 });
    expect(forced.every((x) => x.value === 300)).toBe(true);
  });
});

describe("showdown helpers", () => {
  const pots = [
    { idx: 0, amount: 300, eligible: ["a", "b", "c"] },
    { idx: 1, amount: 90, eligible: ["a"] },
  ];

  it("only contested pots need a winner", () => {
    expect(needsWinner(pots[0])).toBe(true);
    expect(needsWinner(pots[1])).toBe(false);
  });

  it("are ready once every contested pot has a winner", () => {
    expect(awardsReady(pots, {})).toBe(false);
    expect(awardsReady(pots, { 0: [] })).toBe(false);
    expect(awardsReady(pots, { 0: ["b"] })).toBe(true);
    expect(awardsReady([pots[1]], {})).toBe(true);
  });
});

describe("seat badges", () => {
  const player = (id: string): TablePlayer => ({
    id, name: id, balance: 100, is_host: false, status: "active", bet: 0, committed: 0, acted: false, seat: 1,
    is_cohost: false, time_bank: 0, hands_played: 0, eliminated: false, total_in: 100, buy_ins: 1,
  });
  const snap = (stage: Snapshot["game"]["stage"]) =>
    ({ game: { dealer_id: "a", sb_id: "a", bb_id: "b", straddle_id: null, stage } }) as Snapshot;

  it("marks the dealer and blinds during a hand", () => {
    expect(seatBadges(snap("preflop"), player("a"))).toEqual(["D", "SB"]);
    expect(seatBadges(snap("preflop"), player("b"))).toEqual(["BB"]);
    expect(seatBadges(snap("preflop"), player("c"))).toEqual([]);
  });

  it("shows nothing in the lobby", () => {
    expect(seatBadges(snap("lobby"), player("b"))).toEqual([]);
  });
});

describe("local server address", () => {
  it('"auto" follows the page so phones on the same Wi-Fi work', () => {
    const where = { protocol: "http:", hostname: "192.168.1.20" };
    expect(resolveLocalUrl("auto", where as Location)).toBe("http://192.168.1.20:8787");
    expect(resolveLocalUrl("http://localhost:9000", where as Location)).toBe("http://localhost:9000");
  });
});
