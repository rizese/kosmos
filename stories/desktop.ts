import { actionKey } from "../src/contracts";
import type { DesktopAPI, ProviderChecks, Finding, Message, Pull, ReviewKey, Snapshot } from "../src/contracts";

const base: Pull = {
  repo: "river/inbox", assigned: true, requested: true, updatedAt: "2026-10-12T12:00:00Z",
  number: 318, head: "e3c76418", title: "Keep unread notifications across restarts",
  author: "mina", url: "", createdAt: "2026-10-12T12:00:00Z", list: "assigned",
  state: "drafted", ci: "passing", skip: null, mergeable: "MERGEABLE", autoMerge: false,
  approvers: [], additions: 112, deletions: 18, testAdditions: 46, testDeletions: 4,
};
const draft: Pull & { findings: Finding[] } = {
  ...base,
  summary: {
    what: "Restores unread notifications when you reopen the app.",
    how: "The inbox saves unread IDs locally and restores them on launch.",
    concepts: [{ name: "Unread set", what: "The IDs of messages you haven’t opened." }],
    wrong: "Switching accounts can restore someone else’s unread count.",
  },
  findings: [{ severity: "important", file: "inbox.ts", line: 48,
    summary: "All accounts share one storage key.",
    failure_scenario: "Sign out with three unread messages. The next account starts with three." }],
  comments: [{ id: "storage", path: "inbox.ts", line: 48,
    body: "Could we include the account ID in this key and test switching accounts?" }],
};
const ready: Pull = {
  ...base, number: 317, title: "Respect reduced motion in the inbox", state: "ready", author: "sam", additions: 18, deletions: 2, testAdditions: 14, testDeletions: 0,
  summary: { what: "Skips the entrance animation.", how: "Reads the system motion preference.",
    concepts: [], wrong: "No issues found." },
};
const inbox: Pull[] = [
  draft, ready,
  { ...base, number: 316, title: "Batch notification updates", state: "processing", reviewing: true, ci: "pending", additions: 68, testAdditions: 0, testDeletions: 0 },
  { ...base, number: 315, title: "Refresh stale avatars", state: "approved", author: "leo", additions: 220, testAdditions: 32 },
  { ...base, number: 314, title: "Restore keyboard focus", list: "mine", assigned: false, requested: false, author: "river", state: "attention", ci: "failing" },
  { ...base, number: 313, title: "Group activity by day", list: "mine", assigned: false, requested: false, author: "river", state: "waiting" },
];

// An initial scan contains no cached Codex results.
const unreviewed: Pull = { ...base, state: "new", testAdditions: null, testDeletions: null };
const firstInbox = [
  unreviewed,
  { ...unreviewed, number: 317, title: ready.title, author: ready.author, assigned: false },
  ...inbox.filter(pr => pr.list === "mine"),
];

export const signInScenes = ["opening", "signin", "connection-error", "expired", "denied"];
const setups: Record<string, ProviderChecks> = {
  "reviewers": { codex: "ready", claude: "ready" },
  "reviewers-missing": { codex: "missing", claude: "missing" },
  "reviewers-login": { codex: "signedOut", claude: "signedOut" },
  "reviewers-locked": { codex: "credentials", claude: "signedOut" },
  "reviewers-update": { codex: "outdated", claude: "permission" },
  "reviewers-network": { codex: "offline", claude: "timeout" },
  "reviewers-limits": { codex: "limit", claude: "access" },
  "reviewers-failed": { codex: "failed", claude: "invalid" },
  "reviewers-claude": { codex: "missing", claude: "ready" },
};
export const reviewScenes = ["first-review", "reviewing", "review-error"];

function initialPulls(scene: string): Pull[] {
  if (["empty", "first-scan", "scan-failed"].includes(scene)) return [];
  if (scene === "nothing-eligible") return inbox.map(pr => {
    if (pr.list === "mine") return pr;
    const approved = pr.number % 2 === 0;
    return { ...pr, summary: undefined, findings: undefined, comments: undefined, reviewing: false,
      state: approved ? "approved" : "skipped", skip: approved ? "approved by me" : "draft" };
  });
  if (scene === "only-mine") return inbox.filter(pr => pr.list === "mine");
  if (scene === "first-inbox") return firstInbox;
  if (scene === "first-review") return [unreviewed];
  if (scene === "reviewing") return [{ ...unreviewed, reviewing: true, state: "processing" }];
  if (scene === "review-error") return [{ ...unreviewed, reviewError: "Review needs attention: Sign in to the Codex CLI and retry." }];
  if (scene === "ready") return [ready];
  if (scene === "partial") return [unreviewed];
  return inbox;
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

export function desktop(scene: string, offerApproval: (approve: () => void) => void): DesktopAPI {
  const signedOut = scene === "welcome" || scene === "github-cli" || signInScenes.includes(scene);
  const firstScan = scene === "first-scan";
  let checks = 0;
  const snapshot: Snapshot = {
    reviewer: signedOut || scene === "nothing-eligible" || setups[scene] || scene === "reviewers-checking" || scene === "reviewers-unavailable"
      ? undefined : scene === "only-mine" ? "claude" : "codex",
    automatic: scene === "only-mine",
    reviewerIssue: scene === "review-error" ? "signedOut" : undefined,
    account: signedOut ? null : "river", scanning: firstScan || scene === "scanning",
    ranAt: signedOut || firstScan || scene === "scan-failed" ? null : new Date(Date.now() - 240000).toISOString(),
    prs: signedOut ? [] : initialPulls(scene),
    actions: scene === "failed" ? { [actionKey(ready.repo, "a-317")]: { status: "failed", note: "Connection lost" } } : {},
    error: scene === "partial" ? "GitHub returned partial results. Some PRs or details may be missing."
      : ["offline", "scan-failed"].includes(scene) ? "Scan failed. Check your connection and try again." : null,
  };
  const history: Message[] = scene === "conversation" || scene === "long-chat" ? [
    { role: "user", text: "How can I reproduce this?" },
    { role: "assistant", text: draft.findings[0].failure_scenario },
  ] : [];
  if (scene === "long-chat") {
    history.push(
      { role: "user", text: "Which line is responsible?" },
      { role: "assistant", text: "inbox.ts, line 48. Both sessions read from the same local key, even after signing out." },
      { role: "user", text: "Would clearing the key on sign-out fix it?" },
      { role: "assistant", text: "It would also erase the first account’s unread count. Store each set of IDs under its own account ID instead." },
      { role: "user", text: "What should the regression test cover?" },
      { role: "assistant", text: "1. Give Mina three unread messages.\n2. Switch to Sam and check that the count is zero.\n3. Switch back to Mina and check that all three messages are still unread." },
    );
  }
  let publish: (value: Snapshot) => void = () => {};
  const update = (patch: Partial<Snapshot>) => publish(Object.assign(snapshot, patch));
  let attempt = 0;
  let session = 0;
  async function review(key: ReviewKey) {
    const current = session;
    const patch = (change: Partial<Pull>) => update({ prs: snapshot.prs.map(pr =>
      pr.repo === key.repo && pr.number === key.number && pr.head === key.head ? { ...pr, ...change } : pr) });
    patch({ state: "processing", reviewing: true, reviewError: undefined });
    await wait(1300);
    if (current !== session) return;
    const result = key.number === draft.number ? draft : ready;
    patch({ state: result.state, reviewing: false, summary: result.summary, comments: result.comments,
      findings: result.findings, testAdditions: result.testAdditions, testDeletions: result.testDeletions });
  }

  async function reviewInbox() {
    while (snapshot.automatic && snapshot.reviewer && !snapshot.prs.some(pr => pr.reviewing) && !snapshot.scanning && !snapshot.error && !snapshot.reviewerIssue) {
      const next = snapshot.prs.find(pr => pr.list === "assigned" && pr.state === "new" &&
        !pr.reviewing && !pr.reviewError && !pr.summary && !pr.skip);
      if (!next) return;
      await review(next);
    }
  }

  async function scan() {
    if (!snapshot.account || snapshot.scanning) return;
    const current = session;
    update({ scanning: true, error: null });
    await wait(1800);
    if (current !== session) return;
    const prs = snapshot.ranAt ? snapshot.prs : firstInbox;
    update({ scanning: false, ranAt: new Date().toISOString(), prs });
    void reviewInbox();
  }

  return {
    async checkReviewers() {
      checks++;
      await wait(scene === "reviewers-checking" && checks === 1 ? 4000 : 180);
      if (checks === 1 && scene === "reviewers-unavailable") throw new Error("Bridge unavailable");
      if (checks === 1 && setups[scene]) return setups[scene];
      if (scene === "welcome") return { codex: "ready", claude: "signedOut" };
      if ((scene === "review-error" || scene === "chat-expired") && checks === 2) return { codex: "signedOut", claude: "ready" };
      return { codex: "ready", claude: "ready" };
    },
    async chooseReviewer(reviewer) {
      update({ reviewer, automatic: !!reviewer, reviewerIssue: undefined });
      void reviewInbox();
    },
    async installGuide() {
      document.querySelector("#reviewers [role=status]")!.textContent = "Preview only · Select Check again to simulate installation.";
    },
    snapshot: async () => snapshot,
    subscribe(fn) { publish = fn; return () => { publish = () => {}; }; },
    async hasGitHubCli() { return ["github-cli", "only-mine"].includes(scene); },
    async connectCli() {
      snapshot.account = "river";
      snapshot.viaCli = true;
      snapshot.ranAt = null;
      void scan();
    },
    async connect() {
      const request = ++attempt;
      if (request === 1 && scene === "connection-error") {
        throw new Error("Could not reach GitHub. Check your connection and try again.");
      }
      if (request === 1 && scene === "opening") await wait(4000);
      else if (scene === "welcome") await wait(450);
      if (request === 1 && (scene === "expired" || scene === "denied")) {
        setTimeout(() => {
          if (attempt === request) update({ error: scene === "denied"
            ? "GitHub sign-in failed (access_denied)." : "The GitHub sign-in code expired. Try again." });
        }, 0);
      } else {
        offerApproval(() => {
          if (attempt !== request || snapshot.account) return;
          snapshot.account = "river";
          void scan();
        });
      }
      return { code: "DEMO-1234" };
    },
    review,
    async disconnect() {
      session++;
      attempt++;
      history.length = 0;
      update({ account: null, viaCli: false, reviewer: undefined, automatic: false, prs: [], scanning: false, ranAt: null, error: null, actions: {} });
    },
    scan,
    async act({ repo, id, body }) {
      update({ actions: { ...snapshot.actions, [actionKey(repo, id)]: { status: "done", body } } });
    },
    history: async () => history,
    onChat: () => () => {},
    async ask(key, text) {
      if (scene === "chat-expired" && snapshot.reviewer === "codex" && checks < 2) {
        update({ reviewerIssue: "signedOut" });
        throw new Error("Codex sign-in expired. Check your reviewer and try again.");
      }
      const pr = inbox.find(p => p.number === key.number);
      history.push({ role: "user", text }, { role: "assistant", text: pr?.summary?.wrong ?? "Review pending." });
      return history;
    },
  };
}
