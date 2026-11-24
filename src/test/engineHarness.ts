// Test helpers around the SQL engine (real Postgres via PGlite).
import { createEngineDb } from "../../scripts/lib/engine-db.mjs";
import type { Snapshot } from "@/types/table";

export type Engine = Awaited<ReturnType<typeof createEngineDb>>;

export type Seat = { id: string; token: string; name: string };

export type { Snapshot };

export async function startEngine() {
  return createEngineDb();
}

export class Table {
  seats: Seat[] = [];
  roomId = "";
  code = "";

  constructor(public engine: Engine) {}

  get rpc() {
    return this.engine.rpc;
  }

  static async create(
    engine: Engine,
    names = ["Host", "Ann", "Bob"],
    opts: { buyIn?: number; small?: number; big?: number; approval?: boolean; stacks?: number[]; start?: boolean } = {},
  ) {
    const t = new Table(engine);
    const created = await engine.rpc("create_room", {
      p_name: names[0], p_buy_in: opts.buyIn ?? 1000, p_small_blind: opts.small ?? 10, p_big_blind: opts.big ?? 20,
    });
    t.roomId = created.room_id;
    t.code = created.code;
    t.seats.push({ id: created.player_id, token: created.token, name: names[0] });
    for (const name of names.slice(1)) {
      const j = await engine.rpc("join_room", { p_code: t.code, p_name: name });
      t.seats.push({ id: j.player_id, token: j.token, name });
    }
    if (opts.approval === false || opts.approval === undefined) {
      // tests default to "no approval" so they can focus on betting; pass approval: true to test the queue
      await t.settings({ p_require_approval: opts.approval === true });
    }
    if (opts.stacks) {
      for (const [i, stack] of opts.stacks.entries()) await t.adjust(names[i], stack - (opts.buyIn ?? 1000));
    }
    if (opts.start !== false) await t.host("start_game");
    return t;
  }

  seat(name: string) {
    const s = this.seats.find((x) => x.name === name);
    if (!s) throw new Error(`no seat ${name}`);
    return s;
  }

  auth(name: string) {
    const s = this.seat(name);
    return { p_room: this.roomId, p_player: s.id, p_token: s.token };
  }

  /** Call a function as the host (first seat). */
  host(fn: string, args: Record<string, unknown> = {}) {
    return this.rpc(fn, { ...this.auth(this.seats[0].name), ...args });
  }

  as(name: string, fn: string, args: Record<string, unknown> = {}) {
    return this.rpc(fn, { ...this.auth(name), ...args });
  }

  settings(args: Record<string, unknown>) {
    return this.host("update_settings", args);
  }

  adjust(name: string, delta: number) {
    return this.host("adjust_balance", { p_target: this.seat(name).id, p_delta: delta });
  }

  async snap(): Promise<Snapshot> {
    return this.rpc("get_table", { p_room: this.roomId });
  }

  async turnName() {
    const s = await this.snap();
    return s.players.find((p) => p.id === s.game.turn_id)?.name ?? null;
  }

  player(snap: Snapshot, name: string) {
    const p = snap.players.find((x) => x.id === this.seat(name).id);
    if (!p) throw new Error(`no player ${name}`);
    return p;
  }

  /** Submit an action; if it is waiting for approval, the host approves it. */
  async play(name: string, type: string, amount = 0) {
    const res = await this.as(name, "submit_action", { p_type: type, p_amount: amount });
    if (res.status === "pending") {
      await this.host("resolve_action", { p_action: res.action_id, p_approve: true });
    }
    return res;
  }

  /** Total chips on the table: stacks plus everything in the pot. Must never change during play. */
  async totalChips() {
    const r = await this.engine.db.query<{ total: number }>(
      "select (coalesce(sum(balance),0) + coalesce(sum(committed),0))::int as total from players where room_id = $1",
      [this.roomId],
    );
    return r.rows[0].total;
  }

  /** Walk the current hand to showdown with everyone checking/calling. */
  async checkDown() {
    for (let guard = 0; guard < 30; guard++) {
      const s = await this.snap();
      if (s.game.stage === "showdown" || s.game.stage === "between") return s;
      if (s.game.street_done) {
        await this.host("advance_stage", { p_to_showdown: s.game.betting_closed });
        continue;
      }
      const name = s.players.find((p) => p.id === s.game.turn_id)!.name;
      await this.play(name, s.turn!.can_check ? "check" : "call");
    }
    throw new Error("hand did not finish");
  }
}

export async function expectError(promise: Promise<unknown>, code: string) {
  try {
    await promise;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!message.includes(code)) throw new Error(`expected error "${code}" but got "${message}"`);
    return;
  }
  throw new Error(`expected error "${code}" but the call succeeded`);
}
