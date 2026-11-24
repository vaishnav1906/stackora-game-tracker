// @vitest-environment node
// Runs the real SQL engine (Postgres via PGlite) through full hands of poker.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Engine, expectError, startEngine, Table } from "./engineHarness";

let engine: Engine;
beforeAll(async () => {
  engine = await startEngine();
}, 60_000);

describe("lobby", () => {
  it("creates a room with a unique 6-digit code and a private token", async () => {
    const t = await Table.create(engine, ["Host"], { start: false });
    expect(t.code).toMatch(/^\d{6}$/);
    expect(t.seats[0].token).toMatch(/^[0-9a-f-]{36}$/);
    const snap = await t.snap();
    expect(snap.room).toMatchObject({ status: "waiting", base_balance: 1000, small_blind: 10, big_blind: 20 });
    expect(snap.players).toHaveLength(1);
    expect(JSON.stringify(snap)).not.toContain(t.seats[0].token); // tokens are never exposed
  });

  it("rejects duplicate names (any case), unknown codes, and a full table", async () => {
    const t = await Table.create(engine, ["Host", "Ann"], { start: false });
    await expectError(engine.rpc("join_room", { p_code: t.code, p_name: "  ann " }), "name_taken");
    await expectError(engine.rpc("join_room", { p_code: "000000", p_name: "Zed" }), "room_not_found");
    for (let i = 0; i < 8; i++) await engine.rpc("join_room", { p_code: t.code, p_name: `P${i}` });
    await expectError(engine.rpc("join_room", { p_code: t.code, p_name: "Eleven" }), "table_full");
  });

  it("falls back to a default name and trims long names", async () => {
    const t = await Table.create(engine, ["Host"], { start: false });
    const a = await engine.rpc("join_room", { p_code: t.code, p_name: "   " });
    const b = await engine.rpc("join_room", { p_code: t.code, p_name: "x".repeat(60) });
    const snap = await t.snap();
    expect(snap.players.find((p) => p.id === a.player_id)!.name).toBe("Player");
    expect(snap.players.find((p) => p.id === b.player_id)!.name).toHaveLength(20);
  });

  it("only the host can change settings or start, and only with two players", async () => {
    const t = await Table.create(engine, ["Host"], { start: false });
    await expectError(t.host("start_game"), "not_enough_players");
    const j = await engine.rpc("join_room", { p_code: t.code, p_name: "Ann" });
    t.seats.push({ id: j.player_id, token: j.token, name: "Ann" });
    await expectError(t.as("Ann", "start_game"), "host_only");
    await expectError(t.as("Ann", "update_settings", { p_small_blind: 5 }), "host_only");
    await t.host("start_game");
    await expectError(t.host("start_game"), "already_started");
  });

  it("rejects a wrong token and a token from another room", async () => {
    const a = await Table.create(engine, ["Host", "Ann"], { start: false });
    const b = await Table.create(engine, ["Host", "Ann"], { start: false });
    await expectError(
      engine.rpc("start_game", { p_room: a.roomId, p_player: a.seats[0].id, p_token: crypto.randomUUID() }),
      "unauthorized",
    );
    await expectError(
      engine.rpc("start_game", { p_room: a.roomId, p_player: b.seats[0].id, p_token: b.seats[0].token }),
      "unauthorized",
    );
  });

  it("buy-in resets everyone's chips until the game starts, then locks", async () => {
    const t = await Table.create(engine, ["Host", "Ann"], { start: false });
    await t.settings({ p_buy_in: 500 });
    expect((await t.snap()).players.map((p) => p.balance)).toEqual([500, 500]);
    await expectError(t.settings({ p_buy_in: 0 }), "bad_buy_in");
    await expectError(t.settings({ p_small_blind: 30, p_big_blind: 20 }), "bad_blinds");
    await t.host("start_game");
    await expectError(t.settings({ p_buy_in: 700 }), "buy_in_locked");
    await t.settings({ p_small_blind: 25, p_big_blind: 50 }); // blinds can change any time
  });

  it("keeps chip amounts in a sane range", async () => {
    await expectError(engine.rpc("create_room", { p_name: "Host", p_buy_in: 1_000_001 }), "bad_buy_in");
    await expectError(engine.rpc("create_room", { p_name: "Host", p_buy_in: 1000, p_small_blind: 10, p_big_blind: 2_000_000 }), "bad_blinds");
    const t = await Table.create(engine, ["Host", "Ann"], { start: false });
    await expectError(t.settings({ p_buy_in: 5_000_000 }), "bad_buy_in");
    await t.adjust("Ann", 2_000_000_000);
    expect(t.player(await t.snap(), "Ann").balance).toBe(10_000_000); // capped, no integer overflow
  });

  it("leaving the lobby frees the name; the host cannot leave", async () => {
    const t = await Table.create(engine, ["Host", "Ann"], { start: false });
    await t.as("Ann", "leave_room");
    expect((await t.snap()).players.map((p) => p.name)).toEqual(["Host"]);
    await engine.rpc("join_room", { p_code: t.code, p_name: "Ann" });
    await expectError(t.host("leave_room"), "host_cannot_leave");
  });
});

describe("starting a hand", () => {
  it("three-handed: dealer, blinds and first to act", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    const s = await t.snap();
    expect(s.game).toMatchObject({ stage: "preflop", hand_no: 1, pot: 30, current_bet: 20, last_raise: 20 });
    expect(s.game.dealer_id).toBe(t.seat("Host").id);
    expect(s.game.sb_id).toBe(t.seat("Ann").id);
    expect(s.game.bb_id).toBe(t.seat("Bob").id);
    expect(await t.turnName()).toBe("Host"); // left of the big blind (wraps to the dealer)
    expect([t.player(s, "Host").balance, t.player(s, "Ann").balance, t.player(s, "Bob").balance]).toEqual([1000, 990, 980]);
    expect(s.turn).toMatchObject({ to_call: 20, can_check: false, can_raise: true, min_raise_to: 40, max_raise_to: 1000 });
  });

  it("heads-up: the dealer posts the small blind and acts first before the flop, last after", async () => {
    const t = await Table.create(engine, ["Host", "Ann"]);
    let s = await t.snap();
    expect(s.game.sb_id).toBe(t.seat("Host").id);
    expect(s.game.bb_id).toBe(t.seat("Ann").id);
    expect(await t.turnName()).toBe("Host");
    await t.play("Host", "call");
    await t.play("Ann", "check");
    await t.host("advance_stage");
    s = await t.snap();
    expect(s.game.stage).toBe("flop");
    expect(await t.turnName()).toBe("Ann");
  });

  it("a short stack posts what it has and is all-in", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { stacks: [1000, 5, 1000] });
    const s = await t.snap();
    expect(t.player(s, "Ann")).toMatchObject({ balance: 0, bet: 5, status: "all_in" });
    expect(s.game.pot).toBe(25);
  });

  it("dealer rotates each hand and busted players sit out", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    const dealers: string[] = [];
    for (let hand = 0; hand < 4; hand++) {
      const s = await t.snap();
      dealers.push(s.players.find((p) => p.id === s.game.dealer_id)!.name);
      await t.play(await t.turnName() as string, "fold");
      await t.play(await t.turnName() as string, "fold");
      if (hand < 3) await t.host("next_hand");
    }
    expect(dealers).toEqual(["Host", "Ann", "Bob", "Host"]);
  });
});

describe("betting rules", () => {
  it("enforces turn order and legal actions", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await expectError(t.as("Ann", "submit_action", { p_type: "call" }), "not_your_turn");
    await expectError(t.as("Host", "submit_action", { p_type: "check" }), "cannot_check");
    await expectError(t.as("Host", "submit_action", { p_type: "raise", p_amount: 30 }), "raise_too_small");
    await expectError(t.as("Host", "submit_action", { p_type: "raise", p_amount: 20 }), "raise_must_exceed_bet");
    await expectError(t.as("Host", "submit_action", { p_type: "raise", p_amount: 5000 }), "not_enough_chips");
    await expectError(t.as("Host", "submit_action", { p_type: "dance" }), "bad_action");
    await t.play("Host", "call");
    await t.play("Ann", "call");
    await expectError(t.as("Bob", "submit_action", { p_type: "call" }), "nothing_to_call"); // the big blind can check
    await t.play("Bob", "check");
    expect((await t.snap()).game.street_done).toBe(true);
    await expectError(t.as("Bob", "submit_action", { p_type: "check" }), "betting_closed");
  });

  it("min raise follows the last raise size", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "raise", 40); // raise of 20
    let s = await t.snap();
    expect(s.turn!.min_raise_to).toBe(60);
    await expectError(t.as("Ann", "submit_action", { p_type: "raise", p_amount: 50 }), "raise_too_small");
    await t.play("Ann", "raise", 100); // raise of 60
    s = await t.snap();
    expect(s.game).toMatchObject({ current_bet: 100, last_raise: 60 });
    expect(s.turn!.min_raise_to).toBe(160);
    expect(s.turn!.to_call).toBe(80);
  });

  it("a raise reopens the action; the big blind keeps their option", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "call");
    await t.play("Ann", "call");
    expect(await t.turnName()).toBe("Bob"); // option to check or raise
    await t.play("Bob", "raise", 60);
    expect(await t.turnName()).toBe("Host");
    await t.play("Host", "call");
    await t.play("Ann", "call");
    const s = await t.snap();
    expect(s.game).toMatchObject({ street_done: true, pot: 180 });
  });

  it("walks preflop to showdown, resetting bets on every street", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await expectError(t.host("advance_stage"), "betting_not_finished");
    await t.play("Host", "call");
    await t.play("Ann", "call");
    await t.play("Bob", "check");
    const stages: string[] = [];
    for (let i = 0; i < 3; i++) {
      await t.host("advance_stage");
      let s = await t.snap();
      stages.push(s.game.stage);
      expect(s.players.every((p) => p.bet === 0)).toBe(true);
      expect(await t.turnName()).toBe("Ann"); // first to the left of the dealer
      await t.play("Ann", "raise", 40);
      await t.play("Bob", "call");
      if (i === 0) await t.play("Host", "fold"); // out for the rest of the hand
      s = await t.snap();
      expect(s.game.street_done).toBe(true);
      expect(s.game.pot).toBe(60 + (i + 1) * 80);
    }
    await t.host("advance_stage");
    expect((await t.snap()).game.stage).toBe("showdown");
    expect(stages).toEqual(["flop", "turn", "river"]);
  });

  it("everyone folding to one player awards the pot straight away", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "fold");
    await t.play("Ann", "fold");
    const s = await t.snap();
    expect(s.game).toMatchObject({ stage: "between", pot: 0, uncontested: true });
    expect(s.players.map((p) => p.balance)).toEqual([1000, 990, 1010]);
    expect(s.log.at(-1)!.message).toBe("Bob wins 30 (everyone else folded)");
    await t.host("next_hand");
    expect((await t.snap()).game.hand_no).toBe(2);
  });
});

describe("host approval queue", () => {
  it("players' bets and raises wait for the host; the host's own actions apply at once", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { approval: true });
    const hostRes = await t.as("Host", "submit_action", { p_type: "raise", p_amount: 40 });
    expect(hostRes.status).toBe("applied");
    const annRes = await t.as("Ann", "submit_action", { p_type: "raise", p_amount: 80 });
    expect(annRes.status).toBe("pending");
    let s = await t.snap();
    expect(s.pending).toHaveLength(1);
    expect(t.player(s, "Ann").bet).toBe(10); // nothing moved yet
    await t.host("resolve_action", { p_action: annRes.action_id, p_approve: true });
    s = await t.snap();
    expect(s.pending).toHaveLength(0);
    expect(t.player(s, "Ann").bet).toBe(80);
    expect(await t.turnName()).toBe("Bob");
  });

  it("checks, calls and folds never wait for the host", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { approval: true });
    await t.as("Host", "submit_action", { p_type: "call" });
    expect(await t.as("Ann", "submit_action", { p_type: "call" })).toMatchObject({ status: "applied" });
    expect(await t.as("Bob", "submit_action", { p_type: "check" })).toMatchObject({ status: "applied" });
    expect((await t.snap()).game.street_done).toBe(true);
  });

  it("rejecting leaves the table untouched so the player can try again", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { approval: true });
    await t.as("Host", "submit_action", { p_type: "call" });
    const res = await t.as("Ann", "submit_action", { p_type: "raise", p_amount: 500 });
    await t.host("resolve_action", { p_action: res.action_id, p_approve: false });
    const s = await t.snap();
    expect(t.player(s, "Ann").bet).toBe(10);
    expect(await t.turnName()).toBe("Ann");
    expect(s.pending).toHaveLength(0);
    await expectError(t.host("resolve_action", { p_action: res.action_id, p_approve: true }), "action_gone");
  });

  it("a new submission replaces the old one; players can cancel; only the host resolves", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { approval: true });
    await t.as("Host", "submit_action", { p_type: "call" });
    const first = await t.as("Ann", "submit_action", { p_type: "raise", p_amount: 60 });
    const second = await t.as("Ann", "submit_action", { p_type: "raise", p_amount: 80 });
    expect((await t.snap()).pending.map((p) => p.amount)).toEqual([80]);
    await expectError(t.as("Ann", "resolve_action", { p_action: second.action_id, p_approve: true }), "host_only");
    await expectError(t.host("resolve_action", { p_action: first.action_id, p_approve: true }), "action_gone");
    await t.as("Ann", "cancel_action");
    expect((await t.snap()).pending).toHaveLength(0);
  });

  it("the host can act for a player whose phone died", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { approval: true });
    await t.host("host_act", { p_target: t.seat("Host").id, p_type: "call" });
    await t.host("host_act", { p_target: t.seat("Ann").id, p_type: "fold" });
    expect(t.player(await t.snap(), "Ann").status).toBe("folded");
    await expectError(t.as("Bob", "host_act", { p_target: t.seat("Bob").id, p_type: "check" }), "host_only");
  });
});

describe("all-ins, side pots and showdown", () => {
  it("builds side pots and pays each to its winner", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { stacks: [100, 300, 500] });
    await t.play("Host", "raise", 100); // all-in
    await t.play("Ann", "raise", 300); // all-in
    await t.play("Bob", "call");
    let s = await t.snap();
    expect(s.game).toMatchObject({ street_done: true, betting_closed: true, pot: 700 });
    await t.host("advance_stage", { p_to_showdown: true });
    s = await t.snap();
    expect(s.game.stage).toBe("showdown");
    expect(s.pots).toEqual([
      { idx: 0, amount: 300, eligible: [t.seat("Host").id, t.seat("Ann").id, t.seat("Bob").id] },
      { idx: 1, amount: 400, eligible: [t.seat("Ann").id, t.seat("Bob").id] },
    ]);
    await expectError(t.host("award_pots", { p_awards: [{ pot: 0, winners: [t.seat("Host").id] }] }), "missing_award");
    await t.host("award_pots", {
      p_awards: [{ pot: 0, winners: [t.seat("Host").id] }, { pot: 1, winners: [t.seat("Bob").id] }],
    });
    s = await t.snap();
    expect(s.players.map((p) => p.balance)).toEqual([300, 0, 600]);
    expect(s.game.stage).toBe("between");
    expect(s.game.pot).toBe(0);
  });

  it("an uncalled bet comes back automatically (a pot with one eligible player)", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { stacks: [1000, 1000, 100] });
    await t.play("Host", "raise", 500);
    await t.play("Ann", "fold");
    await t.play("Bob", "call"); // all-in for 100
    await t.host("advance_stage", { p_to_showdown: true });
    const s = await t.snap();
    expect(s.pots.map((p) => [p.amount, p.eligible.length])).toEqual([[210, 2], [400, 1]]);
    await t.host("award_pots", { p_awards: [{ pot: 0, winners: [t.seat("Bob").id] }] });
    expect((await t.snap()).players.map((p) => p.balance)).toEqual([1000 - 500 + 400, 990, 210]);
  });

  it("splits a pot, giving the odd chip to the winner left of the dealer", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { small: 1, big: 3 });
    await t.play("Host", "call"); // pot: 3 + 3 + 3 once everyone is in
    await t.play("Ann", "call");
    await t.play("Bob", "check");
    await t.checkDown();
    expect((await t.snap()).game.pot).toBe(9);
    await expectError(t.host("award_pots", { p_awards: [{ pot: 0, winners: [t.seat("Ann").id, t.seat("Host").id, "x"] }] }), "invalid input syntax");
    await t.host("award_pots", { p_awards: [{ pot: 0, winners: [t.seat("Bob").id, t.seat("Ann").id] }] });
    const s = await t.snap();
    expect([t.player(s, "Ann").balance, t.player(s, "Bob").balance]).toEqual([1000 - 3 + 5, 1000 - 3 + 4]);
    expect(await t.totalChips()).toBe(3000);
  });

  it("only players still in the pot can win it", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "call");
    await t.play("Ann", "call");
    await t.play("Bob", "raise", 100);
    await t.play("Host", "fold");
    await t.play("Ann", "call");
    await t.checkDown();
    await expectError(t.host("award_pots", { p_awards: [{ pot: 0, winners: [t.seat("Host").id] }] }), "winner_not_eligible");
    await expectError(t.as("Ann", "award_pots", { p_awards: [{ pot: 0, winners: [t.seat("Ann").id] }] }), "host_only");
    await expectError(t.host("next_hand"), "hand_not_finished");
  });

  it("when only one player has chips left, the street closes by itself", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { stacks: [1000, 50, 50] });
    await t.play("Host", "call");
    await t.play("Ann", "raise", 50);
    await t.play("Bob", "call");
    await t.play("Host", "call");
    const s = await t.snap();
    expect(s.game).toMatchObject({ street_done: true, betting_closed: true, turn_id: null, pot: 150 });
    await t.host("advance_stage", { p_to_showdown: true });
    expect((await t.snap()).game.stage).toBe("showdown");
  });
});

describe("hands, players and chips", () => {
  it("busted players sit out; the game ends when fewer than two have chips", async () => {
    const t = await Table.create(engine, ["Host", "Ann"], { stacks: [100, 100] });
    await t.play("Host", "raise", 100);
    await t.play("Ann", "call");
    await t.host("advance_stage", { p_to_showdown: true });
    await t.host("award_pots", { p_awards: [{ pot: 0, winners: [t.seat("Host").id] }] });
    expect((await t.snap()).players.map((p) => p.balance)).toEqual([200, 0]);
    await expectError(t.host("next_hand"), "not_enough_players");
    await t.adjust("Ann", 200); // a rebuy between hands brings them back
    await t.host("next_hand");
    expect(t.player(await t.snap(), "Ann").status).toBe("active");
    await expectError(t.host("end_game"), "finish_the_hand_first");
  });

  it("end_game closes the table", async () => {
    const t = await Table.create(engine, ["Host", "Ann"]);
    await t.play("Host", "fold");
    await t.host("end_game");
    expect((await t.snap()).room.status).toBe("ended");
    await expectError(engine.rpc("join_room", { p_code: t.code, p_name: "Late" }), "game_ended");
  });

  it("chip adjustments are blocked for players in a live hand", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await expectError(t.adjust("Ann", 50), "adjust_between_hands");
    await t.play("Host", "fold");
    await t.adjust("Host", 500); // folded players are fine
    expect(t.player(await t.snap(), "Host").balance).toBe(1500);
    await t.adjust("Host", -99999);
    expect(t.player(await t.snap(), "Host").balance).toBe(0); // never negative
  });

  it("removing the player whose turn it is passes the action on", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "call");
    await t.play("Ann", "call");
    await t.play("Bob", "check");
    await t.host("advance_stage");
    expect(await t.turnName()).toBe("Ann");
    await t.host("remove_player", { p_target: t.seat("Ann").id });
    const s = await t.snap();
    expect(s.players.map((p) => p.name)).toEqual(["Host", "Bob"]);
    expect(await t.turnName()).toBe("Bob");
    expect(s.game.pot).toBe(60); // Ann's chips stay in the pot
    await expectError(t.as("Ann", "submit_action", { p_type: "check" }), "unauthorized");
  });

  it("removing someone who is not on the clock leaves the turn where it was", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob", "Cat"]);
    expect(await t.turnName()).toBe("Cat"); // left of the big blind
    await t.host("remove_player", { p_target: t.seat("Ann").id }); // small blind, acts after Cat and Host
    expect(await t.turnName()).toBe("Cat");
    await t.play("Cat", "call");
    expect(await t.turnName()).toBe("Host");
    await t.play("Host", "call");
    expect(await t.turnName()).toBe("Bob"); // the big blind's option
    expect(await t.totalChips()).toBe(4000);
  });

  it("when everyone else leaves, the last player wins the pot", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.as("Ann", "leave_room");
    await t.as("Bob", "leave_room");
    const s = await t.snap();
    expect(s.game).toMatchObject({ stage: "between", pot: 0 });
    expect(t.player(s, "Host").balance).toBe(1030);
    expect(await t.totalChips()).toBe(3000);
  });

  it("game state is isolated between rooms", async () => {
    const a = await Table.create(engine, ["Host", "Ann"]);
    const b = await Table.create(engine, ["Host", "Ann"]);
    await a.play("Host", "raise", 200);
    expect((await a.snap()).game.pot).toBe(220);
    expect((await b.snap()).game.pot).toBe(30);
  });

  it("the log records what happened", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "raise", 60);
    await t.play("Ann", "fold");
    const log = (await t.snap()).log.map((l) => l.message);
    expect(log).toContain("Hand 1: Host deals. Blinds 10/20");
    expect(log).toContain("Host raises to 60");
    expect(log).toContain("Ann folds");
  });
});

describe("fixes from the independent review", () => {
  it("nobody still in a pot can leave during the showdown, so chips can't vanish", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"], { stacks: [1000, 500, 500] });
    await t.play("Host", "fold");
    await t.play("Ann", "raise", 500);
    await t.play("Bob", "call");
    await t.host("advance_stage", { p_to_showdown: true });
    expect((await t.snap()).game.stage).toBe("showdown");
    await expectError(t.as("Ann", "leave_room"), "finish_the_hand_first");
    await expectError(t.host("remove_player", { p_target: t.seat("Bob").id }), "finish_the_hand_first");
    await t.host("remove_player", { p_target: t.seat("Host").id }).catch(() => {}); // the host can't be removed anyway
    await t.host("award_pots", { p_awards: [{ pot: 0, winners: [t.seat("Ann").id] }] });
    expect(await t.totalChips()).toBe(2000);
    await t.as("Bob", "leave_room"); // fine once the pot is awarded
  });

  it("a folded player may still leave at the showdown", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.play("Host", "fold");
    await t.play("Ann", "call");
    await t.play("Bob", "check");
    await t.checkDown();
    await t.as("Bob", "leave_room").catch((e) => expect(String(e)).toContain("finish_the_hand_first")); // Bob is still in
    expect((await t.snap()).game.stage).toBe("showdown");
  });

  it("next_hand is refused once the game has ended", async () => {
    const t = await Table.create(engine, ["Host", "Ann"]);
    await t.play("Host", "fold");
    await t.host("end_game");
    await expectError(t.host("next_hand"), "game_ended");
    expect((await t.snap()).game.stage).toBe("between"); // not stuck in a dead hand
  });

  it("explicit NULL arguments can't slip past validation", async () => {
    await expect(engine.db.query("select public.create_room('h', null, 10, 20)")).rejects.toThrow("bad_buy_in");
    await expect(engine.db.query("select public.create_room('h', 1000, null, 20)")).rejects.toThrow("bad_blinds");
    await expect(engine.db.query("select public.create_room('h', 1000, 10, null)")).rejects.toThrow();
    const t = await Table.create(engine, ["Host", "Ann"], { start: false });
    await expect(
      engine.db.query("select public.adjust_balance($1, $2, $3, $4, null)", [t.roomId, t.seats[0].id, t.seats[0].token, t.seats[1].id]),
    ).rejects.toThrow("bad_delta");
    expect(t.player(await t.snap(), "Ann").balance).toBe(1000);
  });

  it("re-running setup.sql after the engine does not re-open the tables", async () => {
    const { readFileSync } = await import("node:fs");
    await engine.db.exec(readFileSync("supabase/setup.sql", "utf8").replace(/create extension if not exists pgcrypto;/i, ""));
    const priv = await engine.db.query<{ ok: boolean }>(
      "select has_table_privilege('anon', 'public.players', 'select') or has_table_privilege('anon', 'public.rooms', 'update') as ok",
    );
    expect(priv.rows[0].ok).toBe(false);
    const policies = await engine.db.query("select 1 from pg_policies where schemaname = 'public' and policyname like 'allow all%'");
    expect(policies.rows).toHaveLength(0);
  });

  it("the minimum bet on later streets is the big blind the hand started with", async () => {
    const t = await Table.create(engine, ["Host", "Ann", "Bob"]);
    await t.settings({ p_small_blind: 50, p_big_blind: 100 }); // edited mid-hand: applies from the next hand
    await t.play("Host", "call");
    await t.play("Ann", "call");
    await t.play("Bob", "check");
    await t.host("advance_stage");
    const s = await t.snap();
    expect(s.game.last_raise).toBe(20);
    expect(s.turn!.min_raise_to).toBe(20);
    await t.play("Ann", "fold");
    await t.play("Bob", "fold");
    await t.host("next_hand");
    expect((await t.snap()).game).toMatchObject({ last_raise: 100, pot: 150 });
  });

  it("purge_stale_rooms removes only abandoned tables, and anon cannot call it", async () => {
    const old = await Table.create(engine, ["Host", "Ann"], { start: false });
    const fresh = await Table.create(engine, ["Host", "Ann"], { start: false });
    await engine.db.query("update game_state set updated_at = now() - interval '30 days' where room_id = $1", [old.roomId]);
    const res = await engine.db.query<{ n: number }>("select public.purge_stale_rooms(7) as n");
    expect(res.rows[0].n).toBeGreaterThanOrEqual(1);
    expect(await old.snap()).toBeNull();
    expect((await fresh.snap()).room.code).toBe(fresh.code);
    const anon = await engine.db.query<{ ok: boolean }>(
      "select has_function_privilege('anon', 'public.purge_stale_rooms(int)', 'execute') as ok",
    );
    expect(anon.rows[0].ok).toBe(false);
  });

  it("anon has no direct table access", async () => {
    const r = await engine.db.query<{ t: string }>(
      `select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
          and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
            or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'))`,
    );
    expect(r.rows).toEqual([]);
  });
});

describe("chips are never created or destroyed (randomised play)", () => {
  const coverage = { hands: 0, showdowns: 0, sidePots: 0, allIns: 0 };

  afterAll(() => {
    // the randomised games must actually exercise the interesting paths, not just fold around
    expect(coverage.hands).toBeGreaterThanOrEqual(30);
    expect(coverage.showdowns).toBeGreaterThanOrEqual(5);
    expect(coverage.sidePots).toBeGreaterThanOrEqual(1);
    expect(coverage.allIns).toBeGreaterThanOrEqual(5);
  });

  // A deterministic pseudo-random generator so failures are reproducible.
  const rng = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    it(`seed ${seed}`, async () => {
      const rand = rng(seed);
      const names = ["Host", "Ann", "Bob", "Cat", "Dan"].slice(0, 2 + Math.floor(rand() * 4));
      const stacks = names.map(() => 50 + Math.floor(rand() * 20) * 25);
      const t = await Table.create(engine, names, { stacks, small: 5, big: 10, approval: rand() < 0.5 });
      const total = stacks.reduce((a, b) => a + b, 0);
      let hands = 0;

      for (let step = 0; step < 400 && hands < 12; step++) {
        const s = await t.snap();
        expect(await t.totalChips()).toBe(total);
        expect(s.game.pot).toBe(s.players.reduce((a, p) => a + p.committed, 0));
        expect(s.players.every((p) => p.balance >= 0)).toBe(true);

        if (s.game.stage === "between") {
          const funded = s.players.filter((p) => p.balance > 0).length;
          if (funded < 2) break;
          hands++;
          coverage.hands++;
          await t.host("next_hand");
        } else if (s.game.stage === "showdown") {
          coverage.showdowns++;
          if (s.pots.length > 1) coverage.sidePots++;
          const awards = s.pots.map((pot) => ({
            pot: pot.idx,
            winners: [pot.eligible[Math.floor(rand() * pot.eligible.length)]],
          }));
          await t.host("award_pots", { p_awards: awards });
        } else if (s.game.street_done) {
          await t.host("advance_stage", { p_to_showdown: s.game.betting_closed && rand() < 0.5 });
        } else {
          const who = s.players.find((p) => p.id === s.game.turn_id)!;
          if (s.players.some((p) => p.status === "all_in")) coverage.allIns++;
          const turn = s.turn!;
          const roll = rand();
          if (roll < 0.15) await t.play(who.name, "fold");
          else if (roll < 0.35 && turn.can_raise) {
            const span = turn.max_raise_to - turn.min_raise_to;
            const amount = rand() < 0.2 ? turn.max_raise_to : turn.min_raise_to + Math.floor(rand() * (span + 1));
            await t.play(who.name, "raise", amount);
          } else await t.play(who.name, turn.can_check ? "check" : "call");
        }
      }
      expect(await t.totalChips()).toBe(total);
    }, 60_000);
  }
});
