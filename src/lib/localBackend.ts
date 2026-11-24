// The offline table: the exact same game engine (supabase/*.sql) running inside this device's browser, in
// Postgres compiled to WebAssembly (PGlite), and saved on the device (IndexedDB). No internet, no server.
// Everything loads lazily, so online players never download it.
import type { Backend } from "@/lib/backend";
import { toBackendError } from "@/lib/backend";

type Db = {
  query: <T>(sql: string, params?: unknown[]) => Promise<{ rows: T[] }>;
  exec: (sql: string) => Promise<unknown>;
};
type Arg = { name: string; type: string };

/** Functions that only read: they never ping the screens. */
const READ_ONLY = new Set(["get_table", "get_table_by_code", "get_history", "get_club", "tick"]);

async function loadSql() {
  const [setup, engine, night] = await Promise.all([
    import("../../supabase/setup.sql?raw"),
    import("../../supabase/002_game_engine.sql?raw"),
    import("../../supabase/003_game_night.sql?raw"),
  ]);
  return [setup.default, engine.default, night.default].map((sql) =>
    sql.replace(/create extension if not exists pgcrypto;/i, ""), // gen_random_uuid() is built in
  );
}

/** A short fingerprint of the engine, so an updated app reinstalls the functions on the device. */
function fingerprint(parts: string[]) {
  let h = 5381;
  for (const part of parts) for (let i = 0; i < part.length; i++) h = ((h << 5) + h + part.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

async function install(db: Db) {
  const files = await loadSql();
  const version = fingerprint(files);
  await db.exec("create table if not exists public.offline_meta (key text primary key, value text not null)");
  const current = await db.query<{ value: string }>("select value from public.offline_meta where key = 'engine'");
  if (current.rows[0]?.value === version) return;

  await db.exec(`do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  end $$;`);
  for (const sql of files) await db.exec(sql);
  await db.query(
    "insert into public.offline_meta (key, value) values ('engine', $1) on conflict (key) do update set value = excluded.value",
    [version],
  );
}

export function createLocalBackend(options: { dataDir?: string } = {}): Backend & { ready: () => Promise<void> } {
  const listeners = new Map<string, Set<() => void>>();
  let started: Promise<{ db: Db; signatures: Map<string, Arg[]> }> | null = null;

  const start = () => {
    started ??= (async () => {
      const { PGlite } = await import("@electric-sql/pglite");
      const db = new PGlite(options.dataDir) as unknown as Db & { waitReady: Promise<void> };
      await db.waitReady;
      await install(db);
      const meta = await db.query<{ name: string; names: string[] | null; types: string[] }>(`
        select p.proname as name, p.proargnames as names,
               array(select format_type(t, null) from unnest(p.proargtypes) t) as types
          from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`);
      const signatures = new Map(
        meta.rows.map((r) => [r.name, (r.names ?? []).map((n, i) => ({ name: n, type: r.types[i] }))]),
      );
      return { db, signatures };
    })();
    started.catch(() => {
      started = null; // let a later call try again
    });
    return started;
  };

  const ping = (roomId: string | undefined) => {
    if (!roomId) return;
    queueMicrotask(() => listeners.get(roomId)?.forEach((fn) => fn()));
  };

  return {
    kind: "local",
    ready: async () => {
      await start();
    },
    async rpc<T>(name: string, args: Record<string, unknown> = {}) {
      const { db, signatures } = await start();
      const sig = signatures.get(name);
      if (!sig) throw toBackendError("request_failed");
      const given = sig.filter((a) => args[a.name] !== undefined && args[a.name] !== null);
      const values = given.map((a) => (a.type === "jsonb" ? JSON.stringify(args[a.name]) : args[a.name]));
      const call = given.map((a, i) => `${a.name} => $${i + 1}::${a.type}`).join(", ");
      let result: unknown;
      try {
        const res = await db.query<{ result: unknown }>(`select public.${name}(${call}) as result`, values);
        result = res.rows[0]?.result ?? null;
      } catch (err) {
        throw toBackendError(err instanceof Error ? err.message : undefined);
      }
      if (!READ_ONLY.has(name) || (name === "tick" && result === true)) {
        ping((args.p_room as string | undefined) ?? (result as { room_id?: string } | null)?.room_id);
      }
      return (result === "" ? null : result) as T;
    },
    subscribe(roomId, onChange) {
      const set = listeners.get(roomId) ?? new Set();
      set.add(onChange);
      listeners.set(roomId, set);
      return () => {
        set.delete(onChange);
      };
    },
  };
}
