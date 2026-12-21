import { spawn, spawnSync } from "node:child_process";
import { watch } from "node:fs";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "vite";
import electron from "electron";

const server = await createServer({ root: "src/renderer", configFile: "vite.config.mts" });
await server.listen();
let child;
let timer;
let restarting = false;
let queued = false;
let shuttingDown = false;

function compileMain() {
  const result = spawnSync(process.execPath, ["node_modules/typescript/bin/tsc", "-p", "tsconfig.json"], { stdio: "inherit" });
  return result.status === 0;
}

function launch() {
  child = spawn(electron, ["."], {
    stdio: "inherit",
    env: { ...process.env, KOSMOS_DEVELOPMENT: "1" }
  });
  child.on("error", (error) => console.error(error.message));
  child.on("exit", (code) => {
    if (!restarting && !shuttingDown) console.log(`Kosmos closed (${code ?? "signal"}). Vite is still running.`);
  });
}

async function restart() {
  if (restarting) { queued = true; return; }
  if (!compileMain()) return;
  const icon = spawnSync(process.execPath, ["scripts/stage-assets.mjs"], { stdio: "inherit" });
  if (icon.status !== 0) return;
  restarting = true;
  try {
    if (child && child.exitCode === null && child.signalCode === null) {
      child.kill();
      for (let attempt = 0; attempt < 40 && child.exitCode === null && child.signalCode === null; attempt++) await delay(50);
      if (child.exitCode === null && child.signalCode === null) {
        console.error("Kosmos did not stop. Quit the dev app before continuing.");
        return;
      }
    }
    if (!shuttingDown) launch();
  } finally {
    restarting = false;
    if (queued && !shuttingDown) { queued = false; void restart(); }
  }
}

const watchers = ["src/desktop", "src/contracts.ts", "assets"].map((path) => watch(path, { recursive: true }, (_event, name) => {
  if (path === "assets" && name !== "icon.png") return;
  clearTimeout(timer);
  timer = setTimeout(() => void restart(), 150);
}));
async function stop() {
  shuttingDown = true;
  clearTimeout(timer);
  watchers.forEach((watcher) => watcher.close());
  child?.kill();
  await server.close();
}

process.once("SIGINT", () => void stop());
process.once("SIGTERM", () => void stop());
server.printUrls();
await restart();
