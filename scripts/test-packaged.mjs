import { extractFile } from "@electron/asar";
import { testOnboarding } from "./test-onboarding.mjs";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { _electron as electron } from "playwright-core";
import { verifyArchive } from "./verify-archive.cjs";

const executablePath = resolve(process.argv[2]);
const resources = process.platform === "darwin" ? "../Resources" : "resources";
const archive = join(dirname(executablePath), resources, "app.asar");
verifyArchive(archive);
if (process.argv.includes("--signed-release")) {
  assert.equal(JSON.parse(extractFile(archive, "package.json")).kosmosChannel, "release");
}

if (process.platform === "darwin") {
  const icon = join(dirname(executablePath), resources, "icon.icns");
  assert.ok(readFileSync(icon).equals(readFileSync("assets/icon.icns")), "Packaged icon differs from source");
}

const profile = mkdtempSync(join(tmpdir(), "kosmos-startup-"));
let instance;
try {
  instance = await electron.launch({
    executablePath,
    env: { ...process.env, KOSMOS_GH_PATH: join(profile, "fixture-gh") },
    args: ["--user-data-dir=" + profile],
    timeout: 30000
  });
  const window = await instance.firstWindow({ timeout: 30000 });
  assert.equal(await instance.evaluate(({ app }) => app.isPackaged), true);
  await window.getByRole("button", { name: "Sign in with GitHub" }).waitFor({ timeout: 30000 });
  for (const selector of ["#welcome-icon", "#wordmark"]) {
    const image = window.locator(selector);
    await image.waitFor({ state: "visible", timeout: 10000 });
    await image.evaluate(img => img.decode());
  }
  for (const [family, weight] of [["02.10ital", 400], ["Istok Web", 400], ["Istok Web", 700],
      ["Source Code Pro", 400], ["Source Code Pro", 700]]) {
    const loaded = await window.evaluate(async ({ family, weight }) => {
      const faces = await document.fonts.load(weight + ' 16px "' + family + '"', "Scan");
      return faces.some(face => face.status === "loaded" && face.family.includes(family));
    }, { family, weight });
    assert.ok(loaded, "Missing bundled font " + family + " " + weight);
  }
  const snapshot = await window.evaluate(() => window.kosmos.snapshot());
  assert.equal(snapshot.account, null);
  assert.equal(snapshot.error, null);
  console.log("Packaged Kosmos reached sign-in and answered IPC", executablePath);
  await testOnboarding(instance, window, profile);
} finally {
  await instance?.close();
  rmSync(profile, { recursive: true, force: true });
}
