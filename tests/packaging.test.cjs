const test = require("node:test");
const assert = require("node:assert/strict");
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { createPackage } = require("@electron/asar");
const { verifyArchive } = require("../scripts/verify-archive.cjs");

test("detects a runtime module omitted from a packaged app, including nested imports", async t => {
  const dir = mkdtempSync(join(tmpdir(), "kosmos-archive-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const src = join(dir, "app");
  const desktop = join(src, "dist/desktop");
  mkdirSync(desktop, { recursive: true });
  writeFileSync(join(src, "package.json"), JSON.stringify({ main: "dist/desktop/main.js" }));
  writeFileSync(join(desktop, "main.js"), 'require("electron"); require("./github");');
  writeFileSync(join(desktop, "preload.cjs"), 'require("electron");');
  writeFileSync(join(desktop, "github.js"), 'require("../contracts");');
  const broken = join(dir, "broken.asar");
  await createPackage(src, broken);
  assert.throws(() => verifyArchive(broken), /github\.js imports \.\.\/contracts, missing/);
  writeFileSync(join(src, "dist/contracts.js"), "module.exports = {};");
  const fixed = join(dir, "fixed.asar");
  await createPackage(src, fixed);
  verifyArchive(fixed);
});

test("the release file list covers the compiled desktop dependency graph", async t => {
  const { cpSync, globSync } = require("node:fs");
  const { build } = require("../package.json");
  const dir = mkdtempSync(join(tmpdir(), "kosmos-manifest-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const src = join(dir, "app");
  for (const file of globSync(build.files)) {
    cpSync(file, join(src, file), { recursive: true });
  }
  const archive = join(dir, "app.asar");
  await createPackage(src, archive);
  verifyArchive(archive);
});
