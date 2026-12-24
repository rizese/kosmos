import { recovery, reviewerNames, type DesktopAPI, type Provider, type ProviderStatus, type Snapshot } from "../contracts";

const labels: Record<ProviderStatus, string> = {
  ready: "Signed in locally", missing: "Not found", signedOut: "Sign in needed", credentials: "Credentials locked",
  permission: "Cannot open", outdated: "Update needed", offline: "Connection lost",
  timeout: "Timed out", limit: "Usage limit", access: "Access denied",
  invalid: "Incomplete response", failed: "Check failed"
};
const dialog = document.querySelector<HTMLDialogElement>("#reviewers")!;
const list = dialog.querySelector<HTMLElement>(".reviewer-list")!;
const status = dialog.querySelector<HTMLElement>('[role="status"]')!;
const refresh = dialog.querySelector<HTMLButtonElement>("#check-reviewers")!;
const skip = dialog.querySelector<HTMLButtonElement>("#skip-reviewer")!;
let current: Snapshot | undefined;
let request = 0;
let saving = false;

export function reviewerName() {
  return current?.reviewer ? reviewerNames[current.reviewer] : "";
}

export function openReviewers() {
  if (!dialog.open) dialog.showModal();
  void check();
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:\w+Error: |Error: )?/, "") : "Could not connect. Check again.";
}

async function choose(provider: Provider | null) {
  if (saving) return;
  saving = true;
  ++request;
  refresh.disabled = skip.disabled = true;
  list.inert = true;
  status.textContent = provider ? "Confirming " + reviewerNames[provider] + " sign-in…" : "Saving…";
  try {
    await window.kosmos.chooseReviewer(provider);
    document.querySelector<HTMLDialogElement>("#signin")!.close();
    dialog.close();
  } catch (error) {
    status.textContent = errorText(error);
  } finally {
    saving = false;
    list.inert = refresh.disabled = skip.disabled = false;
  }
}

function card(api: DesktopAPI, provider: Provider, state: ProviderStatus) {
  const name = reviewerNames[provider];
  const selected = current?.reviewer === provider;
  const node = document.createElement("section");
  node.dataset.provider = provider;
  node.innerHTML = '<div><strong></strong><span></span></div><button class="gel" type="button"></button>';
  node.querySelector("strong")!.textContent = name + (selected ? " · Selected" : "");
  node.querySelector("span")!.textContent = labels[state];
  const action = node.querySelector("button")!;
  if (state === "ready") {
    action.classList.add("send");
    action.textContent = selected && current?.automatic ? "Keep " + name : "Review Inbox with " + name;
    action.onclick = () => void choose(provider);
  } else {
    const help = document.createElement("p");
    help.textContent = recovery(provider, state);
    node.append(help);
    if (state === "signedOut") {
      const command = provider === "codex" ? "codex login" : "claude auth login";
      action.textContent = "Copy command";
      action.onclick = async () => {
        try {
          await navigator.clipboard.writeText(command);
          status.textContent = "Command copied. Paste it in Terminal and finish signing in.";
        } catch { status.textContent = "Run " + command + " in Terminal."; }
      };
    } else {
      action.textContent = "Setup guide";
      action.onclick = () => void api.installGuide(provider).catch(() => {
        status.textContent = "Could not open the browser. Check the default browser and try again.";
      });
    }
  }
  return node;
}

async function check() {
  if (saving) return;
  const id = ++request;
  refresh.disabled = true;
  list.replaceChildren();
  status.textContent = "Checking this computer for Codex and Claude Code…";
  try {
    const checks = await window.kosmos.checkReviewers();
    if (id !== request) return;
    const { reviewer, reviewerIssue } = current ?? {};
    list.replaceChildren(card(window.kosmos, "codex", checks.codex), card(window.kosmos, "claude", checks.claude));
    status.textContent = reviewer && reviewerIssue && checks[reviewer] === "ready"
      ? "Last request · " + recovery(reviewer, reviewerIssue)
      : "Local sign-in checked. No PR data was sent.";
  } catch {
    if (id === request) status.textContent = "Could not check local tools. Check again or continue with GitHub only.";
  } finally {
    if (id === request) refresh.disabled = false;
  }
}

function showProgress(snapshot: Snapshot) {
  const panel = document.querySelector<HTMLElement>("#review-progress")!;
  const repair = panel.querySelector<HTMLButtonElement>("#repair-reviewer")!;
  const name = reviewerName();
  const inbox = snapshot.prs.filter(pr => pr.list === "assigned");
  const active = snapshot.prs.find(pr => pr.reviewing);
  const pending = inbox.filter(pr => pr.state === "new" && !pr.skip && !pr.summary && !pr.reviewError);
  const done = inbox.filter(pr => pr.summary).length;
  const approved = inbox.filter(pr => pr.state === "approved").length;
  const drafts = inbox.filter(pr => pr.skip === "draft").length;
  const mine = snapshot.prs.length - inbox.length;
  repair.hidden = !snapshot.reviewerIssue;
  repair.onclick = openReviewers;
  let text = "";
  if (snapshot.reviewerIssue && name) text = name + " needs attention. Reviews paused.";
  else if (name && active) text = name + " is reviewing " + active.repo + "#" + active.number + "…" +
    (snapshot.automatic && pending.length ? " " + pending.length + " queued." : "");
  else if (snapshot.error) text = "GitHub scan incomplete. Check access and scan again.";
  else if (snapshot.scanning) text = name ? name + " selected. Checking GitHub for PRs…" : "";
  else if (snapshot.ranAt && !inbox.length) {
    text = (name ? name + " selected. " : "") + (mine ? "GitHub returned no Inbox PRs." : "No open PRs found for @" + snapshot.account + ".");
    if (mine) text += " Your " + (mine === 1 ? "PR is" : mine + " PRs are") + " in Mine." +
      (name ? " Reviews there start on request." : "");
  } else if (name && pending.length) {
    text = snapshot.automatic ? name + " · Starting " + pending.length + (pending.length === 1 ? " review…" : " reviews…")
      : name + " · Open a PR to start a review.";
  } else if (name && inbox.some(pr => pr.reviewError)) text = name + " · Open the failed review to retry.";
  else if (name && inbox.length) {
    const reasons = [approved && approved + " already approved", drafts && drafts + (drafts === 1 ? " draft" : " drafts")].filter(Boolean);
    text = name + " · " + (done ? done + (done === 1 ? " review available." : " reviews available.")
      : "No Inbox PRs need review." + (reasons.length ? " " + reasons.join(", ") + "." : " See each PR for details."));
  }
  panel.querySelector("span")!.textContent = text;
  panel.hidden = !text;
}

export function setupReviewers() {
  const account = document.querySelector<HTMLButtonElement>("#manage-reviewer")!;
  const chat = document.querySelector<HTMLButtonElement>("#chat-reviewer")!;
  const submit = document.querySelector<HTMLButtonElement>("#ask button")!;
  account.onclick = chat.onclick = openReviewers;
  skip.onclick = () => void choose(null);
  refresh.onclick = () => void check();
  dialog.querySelector<HTMLButtonElement>("#close-reviewers")!.onclick = () => dialog.close();
  let leftSetup = false;
  window.addEventListener("blur", () => { leftSetup = dialog.open; });
  window.addEventListener("focus", () => {
    if (leftSetup && dialog.open && !refresh.disabled) void check();
    leftSetup = false;
  });
  return (snapshot: Snapshot) => {
    const changed = current?.account !== snapshot.account;
    current = { ...snapshot };
    showProgress(snapshot);
    dialog.querySelector<HTMLElement>("#reviewer-scan")!.hidden = !snapshot.scanning;
    const name = reviewerName();
    account.hidden = !snapshot.account;
    account.textContent = name ? "Reviewer · " + name : "Set up reviews";
    submit.textContent = name ? "Ask " + name : "Choose reviewer";
    chat.textContent = snapshot.reviewerIssue ? "Fix reviewer" : "Change reviewer";
    skip.textContent = name ? "Turn off reviews" : "Continue with GitHub only";
    if (!changed) return;
    ++request;
    dialog.close();
    if (!snapshot.account) return;
    if (snapshot.reviewer === undefined) openReviewers();
    else if (snapshot.reviewer) {
      const id = request;
      const selected = snapshot.reviewer;
      void window.kosmos.checkReviewers().then(checks => {
        if (id === request && checks[selected] !== "ready") openReviewers();
      }, () => { if (id === request) openReviewers(); });
    }
  };
}
