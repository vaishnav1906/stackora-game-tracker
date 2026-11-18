// Starts the local Stackora server and the Vite dev server together, already pointed at each other.
//   npm run dev:local
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";

const backendPort = process.env.BACKEND_PORT ?? "8787";
const procs = [];

function start(command, args, env = {}) {
  const child = spawn(command, args, {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: { ...process.env, ...env },
  });
  procs.push(child);
  child.on("exit", (code) => {
    procs.forEach((p) => p.kill());
    process.exit(code ?? 0);
  });
}

// "auto" makes the app talk to whichever machine served the page, so phones on the same Wi-Fi work too.
const lan = Object.values(networkInterfaces())
  .flat()
  .find((i) => i && i.family === "IPv4" && !i.internal);

start("node", ["scripts/dev-backend.mjs", `--port=${backendPort}`]);
start("npx", ["vite", "--host"], { VITE_BACKEND_URL: "auto", VITE_BACKEND_PORT: backendPort });

if (lan) console.log(`
Playing on a phone? Open http://${lan.address}:8080 (same Wi-Fi as this computer).
`);
