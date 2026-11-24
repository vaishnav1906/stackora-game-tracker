// A real Postgres (PGlite, WebAssembly) with the Stackora engine loaded.
// Used by the tests and by `npm run dev:backend`, so both run the exact SQL that Supabase runs.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SQL_FILES = ["setup.sql", "002_game_engine.sql", "003_game_night.sql"];

/** Functions the browser may call (everything else is internal). */
export const PUBLIC_FUNCTIONS = [
  "create_room", "join_room", "get_table", "get_table_by_code", "update_settings", "start_game", "submit_action",
  "cancel_action", "resolve_action", "host_act", "advance_stage", "award_pots", "next_hand", "adjust_balance",
  "remove_player", "leave_room", "end_game", "respond_join", "undo_last", "transfer_host", "set_cohost",
  "request_rebuy", "cancel_rebuy", "resolve_rebuy", "add_rebuy", "set_bomb_pot", "pause_clock", "next_level",
  "tick", "get_history", "create_club", "get_club", "log_client_error",
];

export async function createEngineDb() {
  const db = new PGlite();
  await db.exec("create role anon; create role authenticated;");
  for (const file of SQL_FILES) {
    let sql = readFileSync(path.join(root, "supabase", file), "utf8");
    sql = sql.replace(/create extension if not exists pgcrypto;/i, ""); // gen_random_uuid() is built in
    await db.exec(sql);
  }

  const meta = await db.query(`
    select p.proname as name, p.proargnames as names,
           array(select format_type(t, null) from unnest(p.proargtypes) t) as types
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = any($1)`, [PUBLIC_FUNCTIONS]);
  const signatures = new Map(meta.rows.map((r) => [r.name, r.names.map((n, i) => ({ name: n, type: r.types[i] }))]));

  /** Call a public function with named arguments, like PostgREST's /rpc/<name>. */
  async function rpc(name, args = {}) {
    const sig = signatures.get(name);
    if (!sig) throw new Error(`unknown_function: ${name}`);
    const given = sig.filter((a) => args[a.name] !== undefined && args[a.name] !== null);
    const values = given.map((a) => (a.type === "jsonb" ? JSON.stringify(args[a.name]) : args[a.name]));
    const callArgs = given.map((a, i) => `${a.name} => $${i + 1}::${a.type}`).join(", ");
    const res = await db.query(`select public.${name}(${callArgs}) as result`, values);
    const value = res.rows[0]?.result;
    return value === "" ? null : value ?? null;
  }

  return { db, rpc };
}
