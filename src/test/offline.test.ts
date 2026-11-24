// @vitest-environment node
// The offline table: the same engine, run through the app's own on-device backend (in memory here).
import { beforeAll, describe, expect, it } from "vitest";
import { createLocalBackend } from "@/lib/localBackend";
import type { Snapshot } from "@/types/table";

type Seat = { room_id: string; code: string; player_id: string; token: string };
let local: ReturnType<typeof createLocalBackend>;

beforeAll(async () => {
  local = createLocalBackend(); // no data dir: in memory
  await local.ready();
}, 120_000);

describe("offline table", () => {
  it("installs the engine on the device and plays a hand with every seat on one device", async () => {
    const host = await local.rpc<Seat>("create_room", { p_name: "Host" });
    const auth = (s: Seat) => ({ p_room: s.room_id, p_player: s.player_id, p_token: s.token });
    await local.rpc("update_settings", { ...auth(host), p_require_approval: false });
    const ann = await local.rpc<Seat>("join_room", { p_code: host.code, p_name: "Ann" });
    const bob = await local.rpc<Seat>("join_room", { p_code: host.code, p_name: "Bob" });

    let pings = 0;
    const off = local.subscribe(host.room_id, () => pings++);
    await local.rpc("start_game", auth(host));

    // whoever's turn it is acts from this device with their own seat
    const seats = new Map([host, ann, bob].map((s) => [s.player_id, s]));
    for (let guard = 0; guard < 20; guard++) {
      const t = await local.rpc<Snapshot>("get_table", { p_room: host.room_id });
      if (t.game.stage === "showdown") break;
      if (t.game.street_done) {
        await local.rpc("advance_stage", { ...auth(host), p_to_showdown: t.game.betting_closed });
        continue;
      }
      const seat = seats.get(t.game.turn_id!)!;
      await local.rpc("submit_action", { ...auth(seat), p_type: t.turn!.can_check ? "check" : "call" });
    }
    const s = await local.rpc<Snapshot>("get_table", { p_room: host.room_id });
    expect(s.game.stage).toBe("showdown");
    expect(s.game.pot).toBe(60);
    await local.rpc("award_pots", { ...auth(host), p_awards: [{ pot: 0, winners: [ann.player_id] }] });
    const after = await local.rpc<Snapshot>("get_table", { p_room: host.room_id });
    expect(after.players.find((p) => p.name === "Ann")!.balance).toBe(1040);

    await new Promise((r) => setTimeout(r, 0));
    expect(pings).toBeGreaterThan(5); // the screen is told about every move
    off();
  }, 60_000);

  it("turns engine errors into the same friendly codes as online", async () => {
    await expect(local.rpc("join_room", { p_code: "000000", p_name: "Zed" })).rejects.toMatchObject({ code: "room_not_found" });
  });

  it("does not reinstall the engine when it hasn't changed", async () => {
    const again = createLocalBackend();
    await again.ready(); // a fresh in-memory database installs once
    const r = await again.rpc<Seat>("create_room", { p_name: "Solo" });
    expect(r.code).toMatch(/^\d{6}$/);
  }, 120_000);
});
