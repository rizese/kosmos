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
  await page.getByRole("button", { name: "Review Inbox with Codex" }).click();
  await page.locator("#g-drafted details.win summary").first().click();
  await page.getByRole("button", { name: "Ask about this review" }).first().click();
  await page.locator("#chat.glass #question").waitFor();
  await page.locator("#close-chat").click();
  await page.locator("#tab-mine").click();
  await page.getByText("Restore keyboard focus", { exact: false }).waitFor();
  await page.locator("#github").click();
  await page.locator("#signout").click();
  await page.locator("#sign-in").waitFor();
  const openScene = scene => page.goto(new URL("?scene=" + scene, preview).href);
  const button = name => page.getByRole("button", { name, exact: true });

  await openScene("reviewers-unavailable");
  await page.locator("#reviewers [role=status]").filter({ hasText: "Could not check" }).waitFor();
  await button("Check again").click();
  await button("Review Inbox with Codex").waitFor();
  await button("Continue with GitHub only").click();
  await page.locator("#github").click();
  await button("Set up reviews").click();
  await button("Review Inbox with Claude Code").click();
  await page.locator("#signin").waitFor({ state: "hidden" });
  await page.locator("#github").click();
  await button("Reviewer · Claude Code").waitFor();

  await openScene("github-cli");
  await button("Continue with GitHub CLI").click();
  await button("Review Inbox with Claude Code").click();
  await page.locator("#review-progress").filter({ hasText: "Claude Code is reviewing" }).waitFor();
  await page.locator("#review-progress").filter({ hasText: "2 reviews available" }).waitFor();

  await openScene("nothing-eligible");
  await button("Review Inbox with Claude Code").click();
  await page.locator("#review-progress").filter({ hasText: "2 already approved, 2 drafts" }).waitFor();
  assert.equal(await page.evaluate(async () => (await window.kosmos.snapshot()).prs.some(pr => pr.reviewing)), false);

  await openScene("only-mine");
  await page.locator("#review-progress").filter({ hasText: "Claude Code selected" }).waitFor();
  await page.locator("#tab-mine[aria-selected=true]").waitFor();
  await page.locator("#tab-assigned").click();
  await button("Missing PRs?").click();
  await button("Use GitHub CLI").click();
  await page.locator("#g-drafted details.win").first().waitFor();
  assert.equal(await page.evaluate(async () => (await window.kosmos.snapshot()).viaCli), true);

  await openScene("review-error");
  await button("Check reviewer").click();
  await page.locator("[data-provider=codex]").getByText("Sign in needed").waitFor();
  await button("Review Inbox with Claude Code").click();
  await button("Review with Claude Code").click();
  await button("Ask about this review").waitFor();

  await openScene("chat-expired");
  const question = "What should I test?";
  await page.locator("#question").fill(question);
  await button("Ask Codex").click();
  const chatRepair = page.locator("#chat").getByRole("button", { name: "Fix reviewer" });
  await chatRepair.waitFor();
  assert.equal(await page.locator("#question").inputValue(), question);
  await chatRepair.click();
  await button("Review Inbox with Claude Code").click();
  assert.equal(await page.locator("#question").inputValue(), question);
  await button("Ask Claude Code").click();
  await page.locator('#messages [data-role="assistant"]').waitFor();
  assert.deepEqual(await page.locator('#messages [data-role="user"]').allTextContents(), [question]);

  assert.deepEqual(errors, []);
  console.log("Preview passed onboarding, first review, chat, Mine, disconnect and reviewer recovery");
} finally {
  await app?.close();
  rmSync(profile, { recursive: true, force: true });
}
