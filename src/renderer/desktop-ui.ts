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
  const key = { number: pr.number, head: pr.head };
  selected = key;
  get("chat-context").textContent = `#${pr.number} · ${pr.title} · ${pr.head.slice(0, 8)}`;
  form.hidden = true;
  messages.replaceChildren();
  status.textContent = "Loading conversation…";
  if (!chat.open) chat.showModal();
  void api.history(key).then((history) => {
    if (selected !== key) return;
    history.forEach(addMessage);
    status.textContent = "";
    form.hidden = false;
    question.focus();
  }, (error: Error) => { if (selected === key) status.textContent = error.message; });
}

export function initDesktop(onSnapshot: (snapshot: Snapshot) => void) {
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
  const picker = get("repo-picker");
  const repos = get<HTMLSelectElement>("repositories");
  const choose = get<HTMLButtonElement>("use-repo");
  const info = get("repo-status");
  const welcomeButton = get<HTMLButtonElement>("sign-in");
  let repo: string | null = null;
  let requestId = 0;
  async function loadRepos() {
    const request = ++requestId;
    choose.disabled = true;
    repos.replaceChildren();
    info.textContent = "Checking GitHub access…";
    try {
      const names = await api.repositories();
      if (request !== requestId) return;
      for (const name of names) repos.add(new Option(name, name));
      if (repo && names.includes(repo)) repos.value = repo;
      choose.disabled = !names.length;
      info.textContent = names.length ? "" : "Install Kosmos-Review on GitHub, select your repositories, then click Refresh.";
    } catch (error) {
      if (request === requestId) info.textContent = (error as Error).message;
    }
  }
  get("refresh-repos").onclick = loadRepos;
  get("install").onclick = () => void api.install().catch((e: Error) => { info.textContent = e.message; });
  choose.onclick = async () => {
    choose.disabled = true;
    try {
      await api.selectRepository(repos.value);
      signin.close();
    } catch (error) { info.textContent = (error as Error).message; }
    finally { choose.disabled = !repos.value; }
  };
  welcomeButton.onclick = github.onclick = async () => {
    if (!signin.open) signin.showModal();
    if (account) return loadRepos();
    if (connecting) return;
    const request = ++codeRequest;
    connecting = true;
    setupStatus.textContent = "Opening GitHub sign-in…";
    code.textContent = "";
    copyCode.hidden = true;
    try {
      const result = await api.connect();
      if (request !== codeRequest) return;
      code.textContent = result.code;
      copyCode.hidden = false;
      setupStatus.textContent = "Enter this device code in the GitHub window.";
    } catch (error) {
      if (request === codeRequest) setupStatus.textContent = (error as Error).message.replace(/^Error invoking remote method 'github:connect': Error: /, "");
    } finally {
      if (request === codeRequest) connecting = false;
    }
  };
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
    const streamId = crypto.randomUUID();
    activeStream = streamId;
    question.disabled = true;
    question.value = "";
    status.textContent = "Codex is thinking…";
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
        status.textContent = (error as Error).message;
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
    const changed = account !== snapshot.account || repo !== snapshot.repo;
    account = snapshot.account;
    repo = snapshot.repo;
    if (changed) {
      ++requestId;
      ++codeRequest;
      chat.close();
      if (!account || repo) signin.close();
      else {
        if (!signin.open) signin.showModal();
        void loadRepos();
      }
    }
    picker.hidden = !account;
    welcome.hidden = Boolean(repo);
    desk.hidden = !repo;
    get("signin-title").textContent = account ? "Repository" : "Sign in with GitHub";
    welcomeButton.textContent = account ? "Choose repository" : "Sign in with GitHub";
    github.textContent = repo ?? "GitHub";
    github.title = repo ?? "";
    signout.hidden = !snapshot.account;
    if (snapshot.account) {
      setupStatus.textContent = snapshot.error || `Connected as ${snapshot.account}`;
      code.textContent = "";
      copyCode.hidden = true;
    } else if (snapshot.error) setupStatus.textContent = snapshot.error;
    onSnapshot(snapshot);
  };
  const unsubscribe = api.subscribe(apply);
  void api.snapshot().then((snapshot) => { if (!initialized) apply(snapshot); });
  window.addEventListener("pagehide", () => { unsubscribe(); unsubscribeChat(); }, { once: true });
}
