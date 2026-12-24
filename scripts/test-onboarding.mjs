import assert from "node:assert/strict";
import { writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Exercise the packaged main process. All remote inputs and provider executables
// are synthetic. Hold each scan open until its visible status has been checked.
export async function testOnboarding(instance, page, profile) {
  const cli = join(profile, "fixture-cli");
  const calls = join(profile, "reviews.log");
  writeFileSync(calls, "");
  writeFileSync(cli, `#!/usr/bin/env node
const args = process.argv.slice(2);
if (args.includes("--help")) console.log("--listen --restricted --tools --strict-mcp-config --no-session-persistence --json-schema");
else if (args.includes("auth")) console.log('{"loggedIn":true}');
else if (args.includes("-p")) {
  require("node:fs").readFileSync(0);
  require("node:fs").appendFileSync(process.env.FIXTURE_CALLS, "review\\n");
  console.log(JSON.stringify({structured_output:{
    findings:[], comments:[], summary:{what:"Test",how:"Test",wrong:"None",concepts:[]}
  }}));
}
`, { mode: 0o700 });
  writeFileSync(join(profile, "fixture-gh"), `#!/usr/bin/env node
if (process.argv.slice(2).join(" ") !== "auth token --hostname github.com") process.exit(1);
console.log("fixture-gh-token");
`, { mode: 0o700 });
  await instance.evaluate(({ shell }, { cli, calls }) => {
    process.env.KOSMOS_CLAUDE_PATH = process.env.KOSMOS_CODEX_PATH = cli;
    process.env.FIXTURE_CALLS = calls;
    shell.openExternal = async () => {};
    const head = "a".repeat(40);
    const pr = (number, login) => ({
      number, title: "Example " + number, author: { login }, headRefOid: head,
      updatedAt: "2026-01-01", baseRepository: { nameWithOwner: "demo/inbox" },
      mergeable: "MERGEABLE", additions: 1, deletions: 0,
      commits: { nodes: [{ commit: { statusCheckRollup: { state: "SUCCESS", contexts: { nodes: [] } } } }] },
      latestOpinionatedReviews: { nodes: [], pageInfo: {} }
    });
    globalThis.fetch = async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/login/device/code") return Response.json({
        device_code: "fake", user_code: "DEMO", verification_uri: "https://github.com/login/device", interval: 0
      });
      if (path === "/login/oauth/access_token") return Response.json({ access_token: "fake" });
      if (path === "/user") return Response.json({ login: "me", id: globalThis.changed ? 43 : 42 });
      if (path === "/graphql") {
        const q = JSON.parse(init.body).variables.q;
        if (q.includes("assignee:")) await new Promise(resolve => { globalThis.finishScan = resolve; });
        const nodes = globalThis.emptyInbox ? [] : q.includes("author:") ? [pr(3, "me")] : [pr(1, "other"), pr(2, "other")];
        return Response.json({ data: { search: { nodes, pageInfo: {} } } });
      }
      if (init.method !== "GET") throw Error("Unexpected write");
      if (path.endsWith("/files")) return Response.json([]);
      return Response.json({ head: { sha: head }, base: { sha: head }, state: "open" });
    };
  }, { cli, calls });
  page.setDefaultTimeout(15000);
  await page.locator("#sign-in").click();
  const progress = page.locator("#list").getByText("Scan in progress", { exact: true });
  await progress.waitFor();
  await page.getByRole("button", { name: "Review Inbox with Codex" }).waitFor();
  assert.equal(await page.locator('#reviewers input[type="checkbox"]').count(), 0);
  await page.getByRole("button", { name: "Review Inbox with Claude Code" }).click();
  await page.locator("#reviewers").waitFor({ state: "hidden" });
  await page.locator("#review-progress").filter({ hasText: "Claude Code selected" }).waitFor();
  await instance.evaluate(() => globalThis.finishScan());
  await page.locator("#g-ready details.win").nth(1).waitFor();
  const rows = await page.evaluate(async () => (await window.kosmos.snapshot()).prs);
  assert.deepEqual(rows.map(pr => !!pr.summary), [true, true, false]);
  // A fresh login with the same numeric account restores the preference.
  // Cached commits must not be sent twice.
  await page.evaluate(() => window.kosmos.disconnect());
  await page.locator("#sign-in").click();
  await progress.waitFor();
  assert.equal(await page.locator("#reviewers").isVisible(), false);
  await instance.evaluate(() => globalThis.finishScan());
  await page.locator("#g-ready details.win").nth(1).waitFor();
  assert.equal(await page.evaluate(async () => (await window.kosmos.snapshot()).automatic), true);
  await instance.evaluate(() => { globalThis.emptyInbox = true; });
  await page.locator("#scan").click();
  await page.locator("#scan:disabled").waitFor();
  await instance.evaluate(() => globalThis.finishScan());
  await page.getByText("No open assignments or review requests.").waitFor();
  await page.locator("#scan").click();
  await progress.waitFor();
  await instance.evaluate(() => globalThis.finishScan());
  await page.getByText("No open assignments or review requests.").waitFor();
  await page.evaluate(() => window.kosmos.disconnect());
  await instance.evaluate(() => { globalThis.finishScan = undefined; });
  await page.reload();
  await page.getByRole("button", { name: "Continue with GitHub CLI" }).click();
  await progress.waitFor();
  assert.equal(await page.evaluate(async () => (await window.kosmos.snapshot()).viaCli), true);
  await instance.evaluate(() => globalThis.finishScan());
  await page.getByText("No open assignments or review requests.").waitFor();
  await instance.evaluate(() => { globalThis.changed = true; });
  await page.locator("#scan").click();
  await page.locator("#notice").filter({ hasText: "gh auth switch" }).waitFor();
  assert.equal(readFileSync(calls, "utf8"), "review\nreview\n");
  console.log("Packaged onboarding passed scan, provider choice, automatic reviews and empty refresh");
}
