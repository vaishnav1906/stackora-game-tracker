// @vitest-environment node
// The game-night features (supabase/003_game_night.sql) against real Postgres.
import { beforeAll, describe, expect, it } from "vitest";
import { Engine, expectError, startEngine, Table } from "./engineHarness";

let engine: Engine;
beforeAll(async () => {
  engine = await startEngine();
}, 60_000);

const LEVELS = [
  { sb: 10, bb: 20, minutes: 10 },
  { break: true, minutes: 5 },
  { sb: 20, bb: 40, ante: 5, minutes: 10 },
];

async function tournament(names: string[], opts: { stacks?: number[]; payouts?: number[]; rebuyLevels?: number } = {}) {
  const t = await Table.create(engine, names, { stacks: opts.stacks, start: false });
  await t.settings({
    p_mode: "tournament",
    p_blind_levels: LEVELS,
    p_buy_in_price: 500,
    p_payouts: opts.payouts ?? [70, 30],
    p_rebuy_levels: opts.rebuyLevels ?? 0,
  });
  await t.host("start_game");
  return t;
}

describe("the real all-in rule", () => {
  // Host deals, Ann small blind, Bob big blind, Cat first to act. Raise to 100 makes the full raise 80.
  it("a short all-in raise does not let players who already acted raise again", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob", "Cat"], { stacks: [1000, 130, 1000, 1000] });
    await t.play("Cat", "raise", 100);
    await t.play("Host", "call");
    await t.play("Ann", "raise", 130); // all-in, only 30 more than 100
    let s = await t.snap();
    expect(s.turn).toMatchObject({ player_id: t.seat("Bob").id, can_raise: true }); // Bob hasn't acted yet
    await t.play("Bob", "call");
    s = await t.snap();
    expect(s.turn).toMatchObject({ player_id: t.seat("Cat").id, can_raise: false, raise_locked: true, to_call: 30 });
    await expectError(t.play("Cat", "raise", 300), "raise_not_reopened");
    await t.play("Cat", "call");
    await expectError(t.play("Host", "raise", 400), "raise_not_reopened");
    await t.play("Host", "call");
    expect((await t.snap()).game.street_done).toBe(true);
  });

  it("short all-ins that add up to a full raise do reopen the betting", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob", "Cat"], { stacks: [1000, 150, 190, 1000] });
    await t.play("Cat", "raise", 100);
    await t.play("Host", "call");
    await t.play("Ann", "raise", 150); // +50
    await t.play("Bob", "raise", 190); // +40 more: 90 over Cat's 100, more than the full raise of 80
    const s = await t.snap();
    expect(s.turn).toMatchObject({ player_id: t.seat("Cat").id, can_raise: true, raise_locked: false });
    await t.play("Cat", "raise", 400);
  });

  it("a full raise reopens the betting as before", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "call");
    await t.play("Ann", "call");
    await t.play("Bob", "raise", 60);
    expect((await t.snap()).turn).toMatchObject({ player_id: t.seat("Host").id, can_raise: true });
  });
});

describe("undo", () => {
  it("takes back the last action, then the one before", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "raise", 60);
    await t.play("Ann", "call");
    let s = await t.snap();
    expect(s.game).toMatchObject({ pot: 140, can_undo: true, undo_label: "Ann's call" });

    await t.host("undo_last");
    s = await t.snap();
    expect(s.game).toMatchObject({ pot: 90, current_bet: 60, turn_id: t.seat("Ann").id, undo_label: "Host's raise" });
    expect(t.player(s, "Ann")).toMatchObject({ balance: 990, bet: 10 });

    await t.host("undo_last");
    s = await t.snap();
    expect(s.game).toMatchObject({ pot: 30, current_bet: 20, turn_id: t.seat("Host").id, can_undo: false });
    expect(s.log.at(-1)!.message).toBe("Host undid Host's raise");
    await expectError(t.host("undo_last"), "nothing_to_undo");
  });

  it("takes back an award picked for the wrong player", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.checkDown();
    await t.awardTo("Bob");
    expect(t.player(await t.snap(), "Bob").balance).toBe(1040);
    await t.host("undo_last");
    let s = await t.snap();
    expect(s.game.stage).toBe("showdown");
    expect(t.player(s, "Bob").balance).toBe(980);
    await t.awardTo("Ann");
    s = await t.snap();
    expect(t.player(s, "Ann").balance).toBe(1040);
    const wins = await t.sql("select count(*)::int as n from hand_wins where room_id = $1", [t.roomId]);
    expect((wins.rows[0] as { n: number }).n).toBe(1); // the undone award left no trace
  });

  it("only within the current hand", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "fold");
    await t.play("Ann", "fold");
    await t.host("next_hand");
    await expectError(t.host("undo_last"), "nothing_to_undo");
  });

  it("is cleared by a rebuy or adjustment between hands", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "fold");
    await t.play("Ann", "fold"); // Bob wins the blinds; this can be undone...
    expect((await t.snap()).game.can_undo).toBe(true);
    await t.adjust("Ann", 100); // ...until chips change outside of betting
    expect((await t.snap()).game.can_undo).toBe(false);
  });

  it("only the host or a co-host can undo", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "call");
    await expectError(t.as("Ann", "undo_last"), "host_only");
  });
});

describe("repeat-safe taps", () => {
  it("the same player request is applied once", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    const req = crypto.randomUUID();
    const first = await t.as("Host", "submit_action", { p_type: "call", p_request: req });
    const again = await t.as("Host", "submit_action", { p_type: "call", p_request: req });
    expect(again).toMatchObject({ status: "applied", action_id: first.action_id, repeat: true });
    expect((await t.snap()).game.pot).toBe(50);
  });

  it("the same host request is applied once", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "call");
    await t.play("Ann", "call");
    await t.play("Bob", "check");
    const req = crypto.randomUUID();
    await t.host("advance_stage", { p_request: req });
    await t.host("advance_stage", { p_request: req }); // a retry: no error, no second street
    expect((await t.snap()).game.stage).toBe("flop");
  });
});

describe("host role", () => {
  it("hands the host role over; the old host loses the host controls", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.host("transfer_host", { p_target: t.seat("Ann").id });
    const s = await t.snap();
    expect(t.player(s, "Ann").is_host).toBe(true);
    expect(t.player(s, "Host").is_host).toBe(false);
    await expectError(t.host("undo_last"), "host_only");
    await t.play("Host", "fold");
    await t.as("Ann", "undo_last");
  });

  it("a co-host can run the table and take over, but cannot appoint co-hosts", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.host("set_cohost", { p_target: t.seat("Bob").id, p_on: true });
    expect(t.player(await t.snap(), "Bob").is_cohost).toBe(true);
    await t.play("Host", "fold");
    await t.as("Bob", "host_act", { p_target: t.seat("Ann").id, p_type: "fold" });
    await expectError(t.as("Bob", "set_cohost", { p_target: t.seat("Ann").id, p_on: true }), "host_only");
    await t.as("Bob", "transfer_host", { p_target: t.seat("Bob").id }); // the host's phone died
    const s = await t.snap();
    expect(t.player(s, "Bob")).toMatchObject({ is_host: true, is_cohost: false });
    expect(t.player(s, "Host").is_host).toBe(false);
  });
});

describe("ledger and rebuys", () => {
  it("records every buy-in, rebuy and adjustment, and the chips always match it", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    expect(await t.ledgerChips()).toBe(3000);
    await t.play("Host", "raise", 1000);
    await t.play("Ann", "call");
    await t.play("Bob", "fold");
    await t.checkDown();
    await t.awardTo("Host"); // Ann is out
    expect(t.player(await t.snap(), "Ann")).toMatchObject({ balance: 0 });

    const req = await t.as("Ann", "request_rebuy", { p_amount: 500 });
    let s = await t.snap();
    expect(s.requests).toEqual([expect.objectContaining({ id: req.request_id, amount: 500 })]);
    await t.host("resolve_rebuy", { p_request: req.request_id, p_approve: true });
    await t.adjust("Bob", -20);
    s = await t.snap();
    expect(t.player(s, "Ann")).toMatchObject({ balance: 500, total_in: 1500, buy_ins: 2 });
    expect(t.player(s, "Bob").total_in).toBe(980);
    expect(await t.totalChips()).toBe(await t.ledgerChips());
    expect(s.requests).toEqual([]);
  });

  it("a rebuy for a player in the hand waits until the hand is over", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    const req = await t.as("Ann", "request_rebuy");
    await expectError(t.host("resolve_rebuy", { p_request: req.request_id, p_approve: true }), "adjust_between_hands");
    await t.host("resolve_rebuy", { p_request: req.request_id, p_approve: false });
    await expectError(t.host("resolve_rebuy", { p_request: req.request_id, p_approve: true }), "action_gone");
  });

  it("the host can add a rebuy directly, and rebuys can be switched off", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "fold");
    await t.play("Ann", "fold");
    await t.host("add_rebuy", { p_target: t.seat("Host").id, p_amount: 250 });
    expect(t.player(await t.snap(), "Host").total_in).toBe(1250);
    await t.settings({ p_allow_rebuys: false });
    await expectError(t.as("Ann", "request_rebuy"), "rebuys_off");
  });
});

describe("approvals", () => {
  it("with a threshold only big bets wait for the host", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { approval: true, start: false });
    await t.settings({ p_approval_threshold: 100 });
    await t.host("start_game");
    await t.play("Host", "call");
    expect(await t.as("Ann", "submit_action", { p_type: "call" })).toMatchObject({ status: "applied" });
    expect(await t.as("Bob", "submit_action", { p_type: "raise", p_amount: 200 })).toMatchObject({ status: "pending" });
  });

  it("pending actions are approved automatically after the timeout", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { approval: true, start: false });
    await t.settings({ p_approval_timeout: 10 });
    await t.host("start_game");
    await t.play("Host", "call");
    await t.as("Ann", "submit_action", { p_type: "raise", p_amount: 60 });
    expect(await t.rpc("tick", { p_room: t.roomId })).toBe(false); // not yet
    await t.rewind(11);
    expect(await t.rpc("tick", { p_room: t.roomId })).toBe(true);
    const s = await t.snap();
    expect(s.pending).toEqual([]);
    expect(s.game).toMatchObject({ pot: 100, turn_id: t.seat("Bob").id });
    expect(s.log.map((l) => l.message)).toContain("Ann's raise was approved automatically");
  });
});

describe("shot clock and time bank", () => {
  it("a player who runs out of time folds (or checks when they can)", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { start: false });
    await t.settings({ p_shot_clock: 30 });
    await t.host("start_game");
    let s = await t.snap();
    expect(s.turn!.clock_at).toBeTruthy();
    await t.rewind(31);
    expect(await t.rpc("tick", { p_room: t.roomId })).toBe(true);
    s = await t.snap();
    expect(t.player(s, "Host").status).toBe("folded");
    expect(s.log.map((l) => l.message)).toContain("Host ran out of time");
    await t.play("Ann", "call");
    await t.rewind(31);
    await t.rpc("tick", { p_room: t.roomId });
    expect(t.player(await t.snap(), "Bob").status).toBe("active"); // Bob checked: big blind with nothing to call
  });

  it("time over the clock comes out of the time bank", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { start: false });
    await t.settings({ p_shot_clock: 30, p_time_bank: 60 });
    await t.host("start_game");
    await t.rewind(40);
    expect(await t.rpc("tick", { p_room: t.roomId })).toBe(false); // still inside the time bank
    await t.play("Host", "call");
    expect(t.player(await t.snap(), "Host").time_bank).toBe(50);
  });
});

describe("antes, straddles, bomb pots, run it twice", () => {
  it("everyone posts the ante", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { start: false });
    await t.settings({ p_ante: 5 });
    await t.host("start_game");
    const s = await t.snap();
    expect(s.game.pot).toBe(45);
    expect(t.player(s, "Host")).toMatchObject({ balance: 995, bet: 0, committed: 5 });
    expect(await t.totalChips()).toBe(await t.ledgerChips());
  });

  it("the player after the big blind straddles and acts last before the flop", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob", "Cat"], { start: false });
    await t.settings({ p_straddle: true });
    await t.host("start_game");
    let s = await t.snap();
    expect(s.game).toMatchObject({ straddle_id: t.seat("Cat").id, current_bet: 40, pot: 70, turn_id: t.seat("Host").id });
    expect(s.turn!.min_raise_to).toBe(60);
    await t.play("Host", "call");
    await t.play("Ann", "call");
    await t.play("Bob", "call");
    s = await t.snap();
    expect(s.turn).toMatchObject({ player_id: t.seat("Cat").id, can_check: true, can_raise: true });
  });

  it("no straddle heads-up", async () => {
    const t = await Table.create(engine, ["Host", "Ann"], { start: false });
    await t.settings({ p_straddle: true });
    await t.host("start_game");
    expect((await t.snap()).game.straddle_id).toBeNull();
  });

  it("a bomb pot: everyone puts in, no blinds, betting starts on the flop", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { start: false });
    await t.host("set_bomb_pot", { p_amount: 50 });
    await t.host("start_game");
    let s = await t.snap();
    expect(s.game).toMatchObject({ stage: "flop", pot: 150, current_bet: 0, is_bomb: true, bomb_next: 0, sb_id: null });
    expect(s.game.turn_id).toBe(t.seat("Ann").id); // left of the dealer
    await t.checkDown();
    await t.awardTo("Ann");
    await t.host("next_hand");
    s = await t.snap();
    expect(s.game).toMatchObject({ stage: "preflop", is_bomb: false, pot: 30 });
  });

  it("run it twice splits each pot between the two runs (odd chip to the first)", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { start: false });
    await t.settings({ p_ante: 5 });
    await t.host("start_game");
    await t.checkDown(); // pot 75
    const s = await t.snap();
    await expectError(
      t.host("award_pots", { p_awards: [{ pot: 0, winners: [t.seat("Ann").id], run: 1 }], p_run_twice: true }),
      "missing_award",
    );
    await t.host("award_pots", {
      p_run_twice: true,
      p_awards: [
        { pot: 0, winners: [t.seat("Ann").id], run: 1 },
        { pot: 0, winners: [t.seat("Bob").id], run: 2 },
      ],
    });
    const after = await t.snap();
    expect(t.player(after, "Ann").balance - t.player(s, "Ann").balance).toBe(38);
    expect(t.player(after, "Bob").balance - t.player(s, "Bob").balance).toBe(37);
    expect(after.log.slice(-2).map((l) => l.message)).toEqual(["Ann wins 38 (run 1)", "Bob wins 37 (run 2)"]);
  });
});

describe("tournaments", () => {
  it("blinds follow the levels, breaks stop the dealing, the host can skip or pause", async () => {
    const t = await tournament(["Host", "Ann", "Bob"]);
    let s = await t.snap();
    expect(s.game.level).toMatchObject({ idx: 0, started: true, paused: false, level_no: 1 });
    expect(s.game.level!.seconds_left).toBeGreaterThan(590);

    await t.rewind(11 * 60); // into the break
    s = await t.snap();
    expect(s.game.level).toMatchObject({ idx: 1, level: { break: true } });
    await t.checkDown();
    await t.awardTo("Host");
    await expectError(t.host("next_hand"), "on_break");

    await t.host("next_level");
    await t.host("next_hand");
    s = await t.snap();
    expect(s.room).toMatchObject({ small_blind: 20, big_blind: 40, ante: 5 });
    expect(s.game.pot).toBe(75);

    await t.host("pause_clock", { p_paused: true });
    await t.rewind(60 * 60);
    s = await t.snap();
    expect(s.game.level).toMatchObject({ idx: 2, paused: true }); // the last level, the clock stood still
    await t.host("pause_clock", { p_paused: false });
    await expectError(t.host("next_level"), "last_level");
  });

  it("knocked-out players get places, the game ends with one left, and the prizes add up", async () => {
    const t = await tournament(["Host", "Ann", "Bob"], { stacks: [1000, 50, 50] });
    await t.play("Host", "raise", 1000);
    await t.play("Ann", "call");
    await t.play("Bob", "call");
    await t.host("advance_stage", { p_to_showdown: true });
    await t.awardTo("Host");
    await t.host("next_hand");
    const s = await t.snap();
    expect(s.room.status).toBe("ended");
    expect(s.prize_pool).toEqual({ entries: 3, money: 1500 });
    const byName = Object.fromEntries(s.results.map((r) => [r.name, r]));
    expect(byName.Host).toMatchObject({ place: 1, prize: 1050, net_money: 550 });
    expect(byName.Ann).toMatchObject({ place: 2, prize: 450, net_money: -50 });
    expect(byName.Bob).toMatchObject({ place: 3, prize: 0, net_money: -500 });
    expect(s.log.map((l) => l.message)).toEqual(expect.arrayContaining(["Ann is out in place 2", "Bob is out in place 3"]));
  });

  it("rebuys and late joins only during the rebuy levels", async () => {
    const t = await tournament(["Host", "Ann", "Bob"], { stacks: [1000, 50, 1000], rebuyLevels: 1 });
    await t.play("Host", "fold");
    await expectError(t.as("Bob", "request_rebuy"), "rebuy_when_out");
    await t.play("Ann", "raise", 50);
    await t.play("Bob", "call");
    await t.host("advance_stage", { p_to_showdown: true });
    await t.awardTo("Bob");
    await t.as("Ann", "request_rebuy");
    const s = await t.snap();
    await t.host("resolve_rebuy", { p_request: s.requests[0].id, p_approve: true });
    expect(t.player(await t.snap(), "Ann")).toMatchObject({ balance: 1000, buy_ins: 2 });
    await engine.rpc("join_room", { p_code: t.code, p_name: "Late" });

    await t.rewind(11 * 60);
    await expectError(engine.rpc("join_room", { p_code: t.code, p_name: "Later" }), "registration_closed");
  });

  it("needs blind levels to start", async () => {
    const t = await Table.create(engine, ["Host", "Ann"], { start: false });
    await t.settings({ p_mode: "tournament" });
    await expectError(t.host("start_game"), "no_blind_levels");
    await expectError(t.settings({ p_blind_levels: [{ break: true, minutes: 5 }] }), "bad_levels");
    await expectError(t.settings({ p_payouts: [60, 30] }), "bad_payouts");
  });
});

describe("cash game results and clubs", () => {
  it("results balance to zero, and a club keeps a leaderboard across games", async () => {
    const club = await engine.rpc("create_club", { p_name: "Friday Night" });
    expect(club.code).toMatch(/^[A-Z2-9]{6}$/);

    for (const winner of ["Ann", "Ann", "Bob"]) {
      const t = await Table.create(engine, ["Host", "Ann", "Bob"], { start: false });
      await t.settings({ p_buy_in_price: 500, p_club_code: club.code.toLowerCase() });
      await t.host("start_game");
      await t.checkDown();
      await t.awardTo(winner);
      await t.host("end_game");
      const s = await t.snap();
      expect(s.results).toHaveLength(3);
      expect(s.results.reduce((a, r) => a + r.net_money, 0)).toBeCloseTo(0, 2);
      expect(s.results.find((r) => r.name === winner)).toMatchObject({ place: 1, net_chips: 40, net_money: 20 });
    }

    const board = await engine.rpc("get_club", { p_code: club.code });
    expect(board.club.name).toBe("Friday Night");
    expect(board.games).toHaveLength(3);
    const ann = board.leaderboard.find((r: { name: string }) => r.name === "Ann");
    expect(ann).toMatchObject({ games: 3, wins: 2, net_money: 30, hands_won: 2, biggest_pot: 60 });
    expect(board.leaderboard[0].name).toBe("Ann");
    await expectError(engine.rpc("get_club", { p_code: "NOPE00" }), "club_not_found");
  });

  it("the full history can be exported by anyone at the table", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.checkDown();
    await t.awardTo("Ann");
    const h = await t.as("Bob", "get_history");
    expect(h.ledger).toHaveLength(3);
    expect(h.wins).toEqual([{ hand_no: 1, player: "Ann", amount: 60 }]);
    expect(h.log.length).toBeGreaterThan(5);
    await expectError(t.rpc("get_history", { p_room: t.roomId, p_player: t.seat("Bob").id, p_token: crypto.randomUUID() }), "unauthorized");
  });
});

describe("private tables", () => {
  it("a PIN is needed to join or to watch on a shared screen", async () => {
    const t = await Table.create(engine, ["Host"], { start: false });
    await t.settings({ p_pin: "4321" });
    await expectError(engine.rpc("join_room", { p_code: t.code, p_name: "Ann" }), "pin_required");
    await expectError(engine.rpc("join_room", { p_code: t.code, p_name: "Ann", p_pin: "1111" }), "wrong_pin");
    await engine.rpc("join_room", { p_code: t.code, p_name: "Ann", p_pin: "4321" });
    await expectError(engine.rpc("get_table_by_code", { p_code: t.code }), "pin_required");
    const shown = await engine.rpc("get_table_by_code", { p_code: t.code, p_pin: "4321" });
    expect(shown.players).toHaveLength(2);
    await expectError(t.settings({ p_pin: "12" }), "bad_pin");
    await t.settings({ p_pin: "" });
    await engine.rpc("join_room", { p_code: t.code, p_name: "Bob" });
  });

  it("the host lets players in", async () => {
    const t = await Table.create(engine, ["Host", "Ann"], { start: false });
    await t.settings({ p_join_approval: true });
    const joined = await engine.rpc("join_room", { p_code: t.code, p_name: "Zed" });
    expect(joined.pending).toBe(true);
    let s = await t.snap();
    expect(s.players.find((p) => p.id === joined.player_id)!.status).toBe("pending");
    const gate = await engine.rpc("join_room", { p_code: t.code, p_name: "Yan" });
    await t.host("respond_join", { p_target: gate.player_id, p_accept: false });
    await t.host("respond_join", { p_target: joined.player_id, p_accept: true });
    await t.host("start_game");
    s = await t.snap();
    expect(s.players.map((p) => p.name)).toEqual(["Host", "Ann", "Zed"]);
    expect(s.players.every((p) => p.status === "active")).toBe(true);
  });

  it("a waiting player is not dealt in and doesn't count to start", async () => {
    const t = await Table.create(engine, ["Host"], { start: false });
    await t.settings({ p_join_approval: true });
    await engine.rpc("join_room", { p_code: t.code, p_name: "Ann" });
    await expectError(t.host("start_game"), "not_enough_players");
  });
});

describe("running it", () => {
  it("phones can report errors, and a crash loop is capped", async () => {
    const before = await engine.db.query<{ n: number }>("select count(*)::int as n from client_errors");
    for (let i = 0; i < 70; i++) await engine.rpc("log_client_error", { p_message: `boom ${i}`, p_url: "/game" });
    const after = await engine.db.query<{ n: number }>("select count(*)::int as n from client_errors");
    expect(after.rows[0].n - before.rows[0].n).toBe(60);
  });

  it("the browser cannot read the new tables directly", async () => {
    const r = await engine.db.query<{ t: string }>(
      `select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and has_table_privilege('anon', c.oid, 'select')`,
    );
    expect(r.rows).toEqual([]);
  });

  it("internal helpers cannot be called from the browser", async () => {
    const r = await engine.db.query<{ name: string }>(
      `select p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`,
    );
    const names = r.rows.map((x) => x.name);
    expect(names.filter((n) => n.startsWith("_"))).toEqual([]);
    expect(names).not.toContain("purge_stale_rooms");
    expect(names).toContain("tick");
  });
});

describe("chips always match the ledger (randomised play with rebuys and features)", () => {
  const rng = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (const seed of [21, 22, 23, 24, 25, 26]) {
    it(`seed ${seed}`, async () => {
      const rand = rng(seed);
      const names = ["Host", "Ann", "Bob", "Cat", "Dan"].slice(0, 2 + Math.floor(rand() * 4));
      const stacks = names.map(() => 60 + Math.floor(rand() * 20) * 20);
      const t = await Table.create(engine, names, { stacks, small: 5, big: 10, start: false });
      await t.settings({ p_ante: rand() < 0.5 ? 2 : 0, p_straddle: rand() < 0.5 });
      await t.host("start_game");
      let hands = 0;

      for (let step = 0; step < 500 && hands < 12; step++) {
        const s = await t.snap();
        expect(await t.totalChips()).toBe(await t.ledgerChips());
        expect(s.game.pot).toBe(s.players.reduce((a, p) => a + p.committed, 0));

        if (rand() < 0.04 && s.game.can_undo) {
          await t.host("undo_last");
          continue;
        }
        if (s.game.stage === "between") {
          const broke = s.players.filter((p) => p.balance === 0);
          const keepGoing = s.players.length - broke.length < 2; // someone must rebuy or the game is over
          for (const p of broke) if (keepGoing || rand() < 0.6) await t.host("add_rebuy", { p_target: p.id, p_amount: 100 });
          if (rand() < 0.2) await t.host("set_bomb_pot", { p_amount: 10 });
          const funded = (await t.snap()).players.filter((p) => p.balance > 0).length;
          if (funded < 2) break;
          hands++;
          await t.host("next_hand");
        } else if (s.game.stage === "showdown") {
          const twice = rand() < 0.3;
          const awards = s.pots.flatMap((pot) =>
            [1, 2].slice(0, twice ? 2 : 1).map((run) => ({
              pot: pot.idx,
              run,
              winners: [pot.eligible[Math.floor(rand() * pot.eligible.length)]],
            })),
          );
          await t.host("award_pots", { p_awards: awards, p_run_twice: twice });
        } else if (s.game.street_done) {
          await t.host("advance_stage", { p_to_showdown: s.game.betting_closed && rand() < 0.5 });
        } else {
          const who = s.players.find((p) => p.id === s.game.turn_id)!;
          const turn = s.turn!;
          const roll = rand();
          if (roll < 0.15) await t.play(who.name, "fold");
          else if (roll < 0.4 && turn.can_raise) {
            const span = turn.max_raise_to - turn.min_raise_to;
            const amount = rand() < 0.3 ? turn.max_raise_to : turn.min_raise_to + Math.floor(rand() * (span + 1));
            await t.play(who.name, "raise", amount);
          } else await t.play(who.name, turn.can_check ? "check" : "call");
        }
      }
      expect(await t.totalChips()).toBe(await t.ledgerChips());
      expect(hands).toBeGreaterThan(3);
    }, 60_000);
  }
});
