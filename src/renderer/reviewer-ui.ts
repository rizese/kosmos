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
const automatic = dialog.querySelector<HTMLInputElement>("#auto-review")!;
let current: Snapshot | undefined;
let request = 0;
let saving = false;

export function reviewerName() {
  return current?.reviewer ? reviewerNames[current.reviewer] : "";
}

export function openReviewers() {
  if (!dialog.open) {
    automatic.checked = current?.automatic === true;
    dialog.showModal();
  }
  void check();
}

function errorText(error: unknown) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:\w+Error: |Error: )?/, "") : "Could not connect. Check again.";
}

async function choose(provider: Provider | null) {
  if (saving) return;
  saving = true;
  ++request;
  automatic.disabled = refresh.disabled = skip.disabled = true;
  list.inert = true;
  status.textContent = provider ? "Confirming sign-in…" : "Saving…";
  try {
    await window.kosmos.chooseReviewer(provider, automatic.checked);
    dialog.close();
  } catch (error) {
    status.textContent = errorText(error);
  } finally {
    saving = false;
    automatic.disabled = list.inert = refresh.disabled = skip.disabled = false;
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
    action.textContent = selected ? "Keep " + name : "Use " + name;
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
    dialog.querySelector<HTMLElement>("#reviewer-scan")!.hidden = !snapshot.scanning;
    const name = reviewerName();
    account.hidden = !snapshot.account;
    account.textContent = name ? (snapshot.automatic ? "Auto-review · " : "Reviewer · ") + name : "Set up reviews";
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
