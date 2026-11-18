// A local Stackora server: the same SQL engine Supabase runs, in-process (Postgres compiled to WebAssembly).
//
//   npm run dev:backend            # just the server, on http://localhost:8787
//   npm run dev:local              # the server plus the Vite dev server, already wired together
//
// Great for developing without a Supabase project, and for a game over your home Wi-Fi: start it on a laptop
// and friends open the laptop's address from their phones. State lives in memory (or in --data=<folder>).
import http from "node:http";
import { createEngineDb, PUBLIC_FUNCTIONS } from "./lib/engine-db.mjs";

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.split("=")[1] : fallback;
};
const port = Number(flag("port", process.env.PORT ?? 8787));
const host = flag("host", process.env.HOST ?? "0.0.0.0");

const { rpc } = await createEngineDb();

/** room id -> open event streams */
const listeners = new Map();
const notify = (roomId) => {
  for (const res of listeners.get(roomId) ?? []) res.write(`data: changed\n\n`);
};

// one call at a time, like a single database connection
let queue = Promise.resolve();
const serial = (job) => {
  const run = queue.then(job, job);
  queue = run.catch(() => {});
  return run;
};

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "content-type",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

const send = (res, status, body) => {
  res.writeHead(status, { ...cors, "content-type": "application/json" });
  res.end(JSON.stringify(body));
};

const readBody = (req) =>
  new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > 1e6) reject(new Error("body_too_large"));
    });
    req.on("end", () => {
      try {
        resolve(data ? JSON.parse(data) : {});
      } catch {
        reject(new Error("bad_json"));
      }
    });
  });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host}`);

  if (req.method === "OPTIONS") {
    res.writeHead(204, cors);
    return res.end();
  }

  if (req.method === "GET" && url.pathname === "/health") return send(res, 200, { ok: true });

  const events = url.pathname.match(/^\/events\/([0-9a-f-]{36})$/);
  if (req.method === "GET" && events) {
    const roomId = events[1];
    res.writeHead(200, { ...cors, "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive" });
    res.write(": connected\n\n");
    const set = listeners.get(roomId) ?? new Set();
    set.add(res);
    listeners.set(roomId, set);
    const keepAlive = setInterval(() => res.write(": ping\n\n"), 25000);
    req.on("close", () => {
      clearInterval(keepAlive);
      set.delete(res);
    });
    return;
  }

  const call = url.pathname.match(/^\/rpc\/([a-z_]+)$/);
  if (req.method === "POST" && call) {
    const name = call[1];
    if (!PUBLIC_FUNCTIONS.includes(name)) return send(res, 404, { error: "unknown_function" });
    try {
      const body = await readBody(req);
      const result = await serial(() => rpc(name, body));
      send(res, 200, { result });
      const roomId = body.p_room ?? result?.room_id;
      if (roomId && name !== "get_table") notify(roomId);
    } catch (err) {
      const message = err instanceof Error ? err.message : "request_failed";
      send(res, 400, { error: message });
    }
    return;
  }

  send(res, 404, { error: "not_found" });
});

server.listen(port, host, () => {
  console.log(`Stackora local server on http://localhost:${port}  (same SQL engine as Supabase)`);
});
