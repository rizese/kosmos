import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron } from "playwright-core";

// Use the built Storybook dashboard with its in-memory bridge. No live OAuth
// grant, remote repository or AI provider is needed.
const profile = mkdtempSync(join(tmpdir(), "kosmos-preview-"));
const preview = new URL("../storybook-static/stories/index.html?scene=welcome", import.meta.url);
let app;
try {
  app = await electron.launch({ args: ["--user-data-dir=" + profile, preview.href] });
  const page = await app.firstWindow();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.locator("#welcome .glass #sign-in").click();
  await page.locator("#signin.glass .demo-approval").waitFor();
  assert.equal(await page.locator("#device-code").textContent(), "DEMO-1234");
  await page.locator(".demo-approval").click();
  await page.locator("#list").getByText("Scan in progress", { exact: true }).waitFor();
  await page.locator("#reviewers [data-provider=claude]").waitFor();
  await page.getByRole("button", { name: "Use Codex" }).click();
  await page.locator("#list details.win summary").first().click();
  await page.getByRole("button", { name: "Review with Codex" }).first().click();
  await page.getByRole("button", { name: "Ask about this review" }).first().click();
  await page.locator("#chat.glass #question").waitFor();
  await page.locator("#close-chat").click();
  await page.locator("#tab-mine").click();
  await page.getByText("Restore keyboard focus", { exact: false }).waitFor();
  await page.locator("#github").click();
  await page.locator("#signout").click();
  await page.locator("#sign-in").waitFor();
  assert.deepEqual(errors, []);
  console.log("Preview passed onboarding, first review, chat, Mine and disconnect");
} finally {
  await app?.close();
  rmSync(profile, { recursive: true, force: true });
}
