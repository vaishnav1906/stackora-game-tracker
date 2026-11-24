// Pure helpers for the game-night features: settling up, money, levels, CSV export, network errors.
import { describe, expect, it } from "vitest";
import { toBackendError } from "@/lib/backend";
import { csvCell, historyCsv } from "@/lib/exportHistory";
import { buildLevels, clockText, levelText, parsePayouts } from "@/lib/levels";
import { chipValue, finalNets, formatMoney, liveNets, settleUp, signedMoney } from "@/lib/settle";
import { approvalSummary } from "@/lib/tableRules";
import type { GameResult, Snapshot, TableRoom } from "@/types/table";

describe("settling up", () => {
  it("uses the fewest payments, biggest loser to biggest winner", () => {
    const { transfers, unsettled } = settleUp([
      { name: "Ann", net: 700 },
      { name: "Bob", net: -500 },
      { name: "Cat", net: -300 },
      { name: "Dan", net: 100 },
    ]);
    expect(transfers).toEqual([
      { from: "Bob", to: "Ann", amount: 500 },
      { from: "Cat", to: "Ann", amount: 200 },
      { from: "Cat", to: "Dan", amount: 100 },
    ]);
    expect(unsettled).toBe(0);
  });

  it("handles paise without drifting, and reports what doesn't balance", () => {
    const { transfers } = settleUp([
      { name: "A", net: 33.33 },
      { name: "B", net: 33.33 },
      { name: "C", net: -66.66 },
    ]);
    expect(transfers.map((t) => t.amount)).toEqual([33.33, 33.33]);
    expect(settleUp([{ name: "A", net: 50 }, { name: "B", net: -40 }]).unsettled).toBe(10);
    expect(settleUp([]).transfers).toEqual([]);
    expect(settleUp([{ name: "A", net: 0 }]).transfers).toEqual([]);
  });

  it("works in whole chips too", () => {
    expect(settleUp([{ name: "A", net: 10 }, { name: "B", net: -10 }], 1).transfers).toEqual([{ from: "B", to: "A", amount: 10 }]);
  });
});

describe("money", () => {
  const room = { buy_in_price: 500, base_balance: 1000, currency: "₹" } as TableRoom;

  it("values chips from the buy-in price", () => {
    expect(chipValue(room)).toBe(0.5);
    expect(chipValue({ buy_in_price: 0, base_balance: 1000 })).toBe(0);
  });

  it("formats amounts", () => {
    expect(formatMoney(1250)).toBe("₹1,250");
    expect(formatMoney(12.5, "$")).toBe("$12.50");
    expect(formatMoney(-40)).toBe("−₹40");
    expect(signedMoney(40)).toBe("+₹40");
    expect(signedMoney(0)).toBe("₹0");
  });

  it("works out live results including chips in the pot", () => {
    const snap = {
      room,
      players: [
        { id: "a", name: "Ann", balance: 900, committed: 300, total_in: 1000, status: "active" },
        { id: "b", name: "Bob", balance: 700, committed: 100, total_in: 1000, status: "active" },
        { id: "c", name: "Zed", balance: 1000, committed: 0, total_in: 0, status: "pending" },
      ],
    } as unknown as Snapshot;
    expect(liveNets(snap)).toEqual([
      { id: "a", name: "Ann", chips: 200, money: 100 },
      { id: "b", name: "Bob", chips: -200, money: -100 },
    ]);
  });

  it("uses money for final results when there was a price, otherwise chips", () => {
    const results = [{ name: "Ann", net_money: 25, net_chips: 50 }] as GameResult[];
    expect(finalNets(results, room)).toEqual([{ name: "Ann", net: 25 }]);
    expect(finalNets(results, { ...room, buy_in_price: 0 })).toEqual([{ name: "Ann", net: 50 }]);
  });
});

describe("tournament levels", () => {
  it("builds a rising structure with breaks and antes", () => {
    const levels = buildLevels({ startBigBlind: 20, minutes: 15, levels: 6, breakEvery: 3, antesFrom: 5 });
    expect(levels.filter((l) => l.break)).toHaveLength(1);
    const real = levels.filter((l) => !l.break);
    expect(real.map((l) => l.bb)).toEqual([20, 30, 40, 60, 80, 100]);
    expect(real.every((l) => l.sb! <= l.bb! && l.sb! >= 1)).toBe(true);
    expect(real.map((l) => l.ante)).toEqual([0, 0, 0, 0, 8, 10]);
    expect(levels[3]).toEqual({ break: true, minutes: 10 }); // after the third level
  });

  it("describes levels and clocks", () => {
    expect(levelText({ sb: 50, bb: 100, ante: 10, minutes: 15 })).toBe("50/100 · ante 10");
    expect(levelText({ break: true, minutes: 10 })).toBe("Break · 10 min");
    expect(clockText(754)).toBe("12:34");
    expect(clockText(4000)).toBe("1:06:40");
    expect(clockText(null)).toBe("--:--");
  });

  it("reads payouts typed by the host", () => {
    expect(parsePayouts("50, 30, 20")).toEqual([50, 30, 20]);
    expect(parsePayouts("65% 35%")).toEqual([65, 35]);
    expect(parsePayouts("50, 30")).toBeNull();
    expect(parsePayouts("100, -0")).toBeNull();
  });
});

describe("export", () => {
  it("quotes CSV cells safely and never lets a spreadsheet run a formula", () => {
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell(-40)).toBe("-40");
    expect(csvCell(null)).toBe("");
  });

  it("writes results, the ledger, pots won and the log", () => {
    const snap = {
      room: { code: "123456", mode: "cash", buy_in_price: 500, base_balance: 1000, currency: "₹" },
      results: [{ place: 1, name: "Ann", entries: 1, total_in: 1000, final_chips: 1200, net_chips: 200, paid: 500, prize: 600, net_money: 100 }],
    } as unknown as Snapshot;
    const csv = historyCsv(snap, {
      log: [{ at: "2026-01-01T20:00:00Z", hand_no: 1, message: "Ann wins 60" }],
      ledger: [{ at: "2026-01-01T19:00:00Z", hand_no: 0, player: "Ann", kind: "buy_in", chips: 1000, money: 500 }],
      wins: [{ hand_no: 1, player: "Ann", amount: 60 }],
    });
    expect(csv).toContain("1,Ann,1,1000,1200,200,500,600,100");
    expect(csv).toContain("Ann,Buy-in,1000,500");
    expect(csv).toContain("1,Ann,60");
    expect(csv).toContain("Ann wins 60");
  });
});

describe("approvals and connection errors", () => {
  it("summarises the approval rules", () => {
    const base = { require_approval: true, approval_threshold: 0, approval_timeout: 0 } as TableRoom;
    expect(approvalSummary(base)).toBe("You approve every bet and raise.");
    expect(approvalSummary({ ...base, approval_threshold: 200, approval_timeout: 15 })).toBe(
      "You approve bets and raises of 200+ chips, approved automatically after 15s.",
    );
    expect(approvalSummary({ ...base, require_approval: false })).toMatch(/^Auto-approve/);
  });

  it("recognises a dropped connection (so the tap is retried)", () => {
    expect(toBackendError("TypeError: Failed to fetch").code).toBe("network_error");
    expect(toBackendError("Load failed").code).toBe("network_error");
    expect(toBackendError("not_your_turn").code).toBe("not_your_turn");
  });
});
