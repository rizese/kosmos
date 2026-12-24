import { openReviewers, reviewerName, setupReviewers } from "./reviewer-ui";
import type { DesktopAPI, Message, ReviewKey, Snapshot } from "../contracts";

declare global { interface Window { kosmos: DesktopAPI } }
export const api = window.kosmos;
const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const chat = get<HTMLDialogElement>("chat");
const status = get("chat-status");
const messages = get("messages");
const question = get<HTMLTextAreaElement>("question");
const form = get<HTMLFormElement>("ask");
let selected: ReviewKey | undefined;
let activeStream: string | undefined;

function addMessage(message: Message) {
  const node = document.createElement("p");
  node.dataset.role = message.role;
  node.textContent = message.text;
  messages.append(node);
  messages.scrollTop = messages.scrollHeight;
  return node;
}

export function openReviewChat(pr: ReviewKey & { title: string }) {
  const key = { repo: pr.repo, number: pr.number, head: pr.head };
  selected = key;
  get("chat-context").textContent = `${pr.repo}#${pr.number} · ${pr.title} · ${pr.head.slice(0, 8)}`;
  form.hidden = true;
  messages.replaceChildren();
  status.textContent = "Loading conversation…";
  if (!chat.open) chat.showModal();
  void api.history(key).then((history) => {
    if (selected !== key) return;
    status.textContent = "";
    form.hidden = false;
    history.forEach(addMessage);
    question.focus();
  }, (error: Error) => { if (selected === key) status.textContent = error.message; });
}

export function initDesktop(onSnapshot: (snapshot: Snapshot) => void) {
  const updateReviewer = setupReviewers();
  const signin = get<HTMLDialogElement>("signin");
  const github = get<HTMLButtonElement>("github");
  const signout = get<HTMLButtonElement>("signout");
  const setupStatus = get("signin-status");
  const code = get("device-code");
  const copyCode = get<HTMLButtonElement>("copy-device-code");
  let account: string | null = null;
  let connecting = false;
  let codeRequest = 0;
  const welcome = get("welcome");
  const desk = document.querySelector<HTMLElement>(".desk")!;
  const welcomeButton = get<HTMLButtonElement>("sign-in");
  const useCli = get<HTMLButtonElement>("use-cli");
  const browser = get<HTMLButtonElement>("use-browser");
  const cliNote = get("cli-note");
  const missing = get<HTMLButtonElement>("missing-pr");
  let hasCli = false;
  let latest: Snapshot | undefined;
  function showConnection(snapshot: Snapshot) {
    const cli = !!snapshot.viaCli;
    welcomeButton.textContent = hasCli ? "Continue with GitHub CLI" : "Sign in with GitHub";
    useCli.hidden = !account || !hasCli || cli;
    missing.hidden = useCli.hidden || snapshot.scanning || snapshot.prs.some(pr => pr.list === "assigned");
    get("oauth-note").hidden = cli;
    cliNote.hidden = useCli.hidden;
    cliNote.textContent = "Missing organization PRs? Use the same account’s GitHub CLI access." +
      (snapshot.automatic && snapshot.reviewer ? " " + reviewerName() + " will review newly visible Inbox PRs, including private ones." : "");
    browser.hidden = true;
  }
  void api.hasGitHubCli().then(found => {
    hasCli = found;
    if (latest && !connecting) showConnection(latest);
  }).catch(() => {});
  missing.onclick = () => signin.showModal();
  async function signIn(cli: boolean) {
    if (connecting) return;
    if (!signin.open) signin.showModal();
    if (account && !cli) return;
    const request = ++codeRequest;
    connecting = true;
    browser.hidden = true;
    useCli.disabled = true;
    setupStatus.textContent = cli ? "Verifying your GitHub CLI account…" : "Opening GitHub sign-in…";
    get("oauth-note").hidden = cli;
    code.textContent = "";
    copyCode.hidden = true;
    try {
      if (cli) {
        await api.connectCli();
        signin.close();
        return;
      }
      const result = await api.connect();
      if (request !== codeRequest) return;
      code.textContent = result.code;
      copyCode.hidden = false;
      setupStatus.textContent = "Enter this device code in the GitHub window.";
    } catch (error) {
      if (request === codeRequest) {
        setupStatus.textContent = (error as Error).message.replace(/^Error invoking remote method 'github:(connect|cli)': Error: /, "");
        browser.hidden = !cli || !!account;
      }
    } finally {
      useCli.disabled = false;
      if (request === codeRequest) connecting = false;
    }
  };
  welcomeButton.onclick = () => void signIn(hasCli);
  github.onclick = () => signin.showModal();
  useCli.onclick = () => void signIn(true);
  browser.onclick = () => void signIn(false);
  copyCode.onclick = async () => {
    try {
      await navigator.clipboard.writeText(code.textContent || "");
      setupStatus.textContent = "Code copied. Paste it in the GitHub window.";
    } catch {
      setupStatus.textContent = "Select the code above and copy it to the GitHub window.";
    }
  };
  get("close-signin").onclick = () => signin.close();
  get("close-chat").onclick = () => chat.close();
  chat.addEventListener("close", () => { selected = undefined; activeStream = undefined; question.value = ""; });
  let streamingNode: HTMLParagraphElement | undefined;

  signout.onclick = () => void api.disconnect().catch((error: Error) => { setupStatus.textContent = error.message; });
  form.onsubmit = async (event) => {
    event.preventDefault();
    const key = selected;
    const text = question.value.trim();
    if (!key || !text || activeStream) return;
    if (!reviewerName()) return openReviewers();
    const streamId = crypto.randomUUID();
    activeStream = streamId;
    question.disabled = true;
    question.value = "";
    status.textContent = reviewerName() + " is thinking…";
    addMessage({ role: "user", text });
    streamingNode = addMessage({ role: "assistant", text: "" });
    try {
      const history = await api.ask(key, text, streamId);
      if (selected !== key) return;
      messages.replaceChildren();
      history.forEach(addMessage);
      status.textContent = "";
    } catch (error) {
      if (selected === key) {
        streamingNode?.remove();
        messages.querySelector("p:last-child")?.remove();
        question.value = text;
        status.textContent = (error as Error).message.replace(/^Error invoking remote method .+?: (?:\w*Error: )?/, "");
      }
    } finally {
      if (activeStream === streamId) activeStream = undefined;
      if (!activeStream) question.disabled = false;
    }
  };
  let initialized = false;
  const unsubscribeChat = api.onChat(({ streamId, delta }) => {
    if (streamId !== activeStream || !streamingNode) return;
    streamingNode.textContent += delta;
    messages.scrollTop = messages.scrollHeight;
    status.textContent = "";
  });
  const apply = (snapshot: Snapshot) => {
    initialized = true;
    if (account !== snapshot.account) {
      account = snapshot.account;
      ++codeRequest;
      connecting = false;
      chat.close();
      signin.close();
    }
    welcome.hidden = Boolean(account);
    desk.hidden = !account;
    get("signin-title").textContent = account ? "GitHub account" : "Sign in with GitHub";
    github.textContent = account ? "@" + account : "GitHub";
    signout.hidden = !snapshot.account;
    if (snapshot.account) {
      setupStatus.textContent = snapshot.error || `Connected as @${snapshot.account} via ${snapshot.viaCli ? "GitHub CLI" : "Kosmos Desktop"}`;
      code.textContent = "";
      copyCode.hidden = true;
    } else if (snapshot.error) setupStatus.textContent = snapshot.error;
    latest = snapshot;
    updateReviewer(snapshot);
    showConnection(snapshot);
    onSnapshot(snapshot);
  };
  const unsubscribe = api.subscribe(apply);
  void api.snapshot().then((snapshot) => { if (!initialized) apply(snapshot); });
  window.addEventListener("pagehide", () => { unsubscribe(); unsubscribeChat(); }, { once: true });
}
