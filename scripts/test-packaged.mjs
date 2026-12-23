import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { _electron as electron } from "playwright-core";
import { verifyArchive } from "./verify-archive.cjs";

const executablePath = resolve(process.argv[2]);
const resources = process.platform === "darwin" ? "../Resources" : "resources";
verifyArchive(join(dirname(executablePath), resources, "app.asar"));

const profile = mkdtempSync(join(tmpdir(), "kosmos-startup-"));
let instance;
try {
  instance = await electron.launch({
    executablePath,
    args: ["--user-data-dir=" + profile],
    timeout: 30000
  });
  const window = await instance.firstWindow({ timeout: 30000 });
  assert.equal(await instance.evaluate(({ app }) => app.isPackaged), true);
  await window.getByRole("button", { name: "Sign in with GitHub" }).waitFor({ timeout: 30000 });
  const snapshot = await window.evaluate(() => window.kosmos.snapshot());
  assert.equal(snapshot.account, null);
  assert.equal(snapshot.error, null);
  console.log("Packaged Kosmos reached sign-in and answered IPC", executablePath);
} finally {
  await instance?.close();
  rmSync(profile, { recursive: true, force: true });
}
