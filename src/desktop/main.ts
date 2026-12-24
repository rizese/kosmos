import { app, BrowserWindow, ipcMain, Menu, nativeImage, powerMonitor, safeStorage, shell, Tray } from "electron";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { actionKey } from "../contracts";
import type { Action, ActionStatus, Message, Pull, Review, ReviewKey, Snapshot } from "../contracts";
import type { Provider } from "../contracts";
import { executable, cliEnv, checkReviewers, checkProvider, isProvider, ReviewerError } from "./providers";
import { validateReview, withReviewer } from "./reviewer";
import { authorize, collect, GitHub, GitHubError, isAnchor, livePull, publish, refresh, reviewContext, type Grant } from "./github";

const INTERVAL = 30 * 60 * 1000;
const page = join(__dirname, "../renderer/index.html");
const appIcon = join(__dirname, "app-icon.png");
// Public device-flow identifier. User grants stay on this device.
const githubClientId = "Ov23liflXFaqdYoNSEjA";
const development = !app.isPackaged && process.env.KOSMOS_DEVELOPMENT === "1";
const rendererUrl = development ? "http://127.0.0.1:5173/" : pathToFileURL(page).href;

// Electron derives its macOS Keychain service from app.name before ready.
// Preserve the existing profile, but never ask a signed build to unlock a
// key created by Electron in development or by an ad-hoc test build.
const customProfile = app.commandLine.hasSwitch("user-data-dir");
const signedChannel = app.isPackaged &&
  JSON.parse(readFileSync(join(app.getAppPath(), "package.json"), "utf8")).kosmosChannel === "release";
const storageName = process.platform !== "darwin" ? undefined
  : customProfile ? "Kosmos Test" : signedChannel ? "Kosmos Desktop" : "Kosmos Dev";
if (storageName) {
  const profile = app.getPath("userData");
  app.setName(storageName);
  app.setPath("userData", profile);
}
const canPersist = !app.commandLine.hasSwitch("use-mock-keychain") && storageName !== "Kosmos Test";
if (!customProfile && (development || storageName === "Kosmos Dev")) {
  const devData = join(app.getPath("appData"), "Kosmos Dev");
  mkdirSync(devData, { recursive: true, mode: 0o700 });
  app.setPath("userData", devData);
}
let window: BrowserWindow | undefined;
let tray: Tray;
let storage: DatabaseSync;
let agentDir: string;
let auth: AbortController | undefined;
let scanJob: Promise<void> | undefined;
let credentials: Grant | undefined;
let cliAccount: number | undefined;
let accountClientId = "";
let rotation: Promise<Grant> | undefined;
let generation = 0;
let reviewBusy = new Set<string>();
let chatBusy = new Set<string>();
const empty = (): Snapshot => ({ account: null, prs: [], actions: {}, ranAt: null, scanning: false, error: null });
let state = empty();

interface SavedReview {
  review: Review;
  context: string;
  patches: { path: string; patch: string }[];
  history: Message[];
}
function read<T>(key: string): T | undefined {
  const row = storage.prepare("SELECT value FROM data WHERE key = ?").get(key);
  return row ? JSON.parse(row.value as string) as T : undefined;
}
function write(key: string, value: unknown) {
  storage.prepare("INSERT INTO data VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(key, JSON.stringify(value));
}
function reviewId(key: ReviewKey) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(key.repo) || !Number.isSafeInteger(key.number) || key.number < 1 || !/^[a-f0-9]{40}$/.test(key.head)) throw new Error("Invalid review reference.");
  if (!state.account) throw new Error("Connect GitHub first.");
  return `review:${key.repo.toLowerCase()}:${state.account}:${key.number}:${key.head}`;
}
function matches(pr: Pull, key: ReviewKey) {
  return pr.repo === key.repo && pr.number === key.number && pr.head === key.head;
}
function savedFor(pr: Pull) { return read<SavedReview>(reviewId(pr)); }
function broadcast() {
  window?.webContents.send("snapshot:update", state);
}
function message(error: unknown) { return error instanceof Error ? error.message : String(error); }
function setError(error: unknown) { state.error = message(error); broadcast(); }
function persistGrant(value: Grant) {
  let encrypted: string | undefined;
  try {
    if (canPersist && safeStorage.isEncryptionAvailable() &&
        (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text")) {
      encrypted = safeStorage.encryptString(JSON.stringify(value)).toString("base64");
    }
  } catch {
    // Denial must never cause a plaintext fallback or abort the first scan.
  }
  if (encrypted) write("grant", encrypted);
  else storage.prepare("DELETE FROM data WHERE key = ?").run("grant");
  credentials = value;
}
// Resolve a fresh credential per operation. Pin every read and write to the
// numeric account that connected, even when gh changes its active account.
async function cliSession(expected?: number) {
  let access: string;
  try {
    const { stdout } = await promisify(execFile)(executable("gh"), ["auth", "token", "--hostname", "github.com"], {
      cwd: agentDir, timeout: 10000, maxBuffer: 8192, env: { ...cliEnv(), GH_PROMPT_DISABLED: "1" }
    });
    access = stdout.trim();
    if (!access) throw new Error();
  } catch {
    throw new Error("GitHub CLI is unavailable. Run gh auth login in Terminal and try again.");
  }
  const user = await new GitHub(access, "").json<{ login: string; id: number }>("/user").catch(error => {
    if (error instanceof GitHubError && error.status === 401) throw new Error("GitHub CLI sign-in expired. Run gh auth login and retry.");
    throw new Error("Couldn’t verify GitHub CLI. Check your connection and try again.");
  });
  if (!user.login || !Number.isSafeInteger(user.id) || (expected !== undefined && user.id !== expected)) {
    throw new Error("GitHub CLI account changed. Run gh auth switch to return to your account, then scan again.");
  }
  return { access, user };
}

async function connectCli() {
  const session = generation;
  const { user, access } = await cliSession(state.account ? read<{ userId?: number }>("identity")?.userId : undefined);
  if (generation !== session || (state.account && state.account !== user.login)) throw new Error("GitHub account changed. Reconnect to continue.");
  auth?.abort();
  generation++;
  cliAccount = user.id;
  credentials = undefined;
  storage.prepare("DELETE FROM data WHERE key = 'grant'").run();
  write("identity", { login: user.login, userId: user.id, viaCli: true, storageName });
  state = { ...signedIn(user.login, user.id), viaCli: true };
  void scan(true, new GitHub(access, ""));
}

async function github(repo = "") {
  if (cliAccount !== undefined) {
    const session = generation;
    const { access } = await cliSession(cliAccount);
    if (session !== generation) throw new Error("GitHub account changed.");
    return new GitHub(access, repo);
  }
  const existing = credentials;
  const session = generation;
  if (!existing) throw new Error("Connect GitHub first.");
  if (!existing.expiresAt || existing.expiresAt > Date.now() + 60000) return new GitHub(existing.access, repo);
  if (!existing.refresh) throw new Error("GitHub sign-in expired. Reconnect in Kosmos.");
  rotation ??= refresh(accountClientId, existing.refresh).then((value) => {
    if (generation !== session) throw new Error("GitHub account changed.");
    persistGrant(value);
    return value;
  }).finally(() => { rotation = undefined; });
  return new GitHub((await rotation).access, repo);
}
function updateRow(key: ReviewKey, change: (row: Pull) => void) {
  const row = state.prs.find((item) => matches(item, key));
  if (row) { change(row); broadcast(); }
}
function hydrate(pr: Pull) {
  const cached = savedFor(pr);
  if (cached) {
    pr.findings = cached.review.findings;
    pr.summary = cached.review.summary;
    pr.comments = cached.review.comments;
    if (pr.state === "new") pr.state = pr.comments.length ? "drafted" : "ready";
  }
  pr.reviewing = !cached && reviewBusy.has(reviewId(pr));
  if (pr.reviewing && pr.state === "new") pr.state = "processing";
  return pr;
}

let reviewerKey = "";
function signedIn(account: string, userId?: number): Snapshot {
  reviewerKey = "review-settings:" + (userId ?? account);
  const saved = read<{ provider: Provider | null; automatic: boolean }>(reviewerKey);
  if (saved && (saved.provider === null || isProvider(saved.provider))) {
    return { ...empty(), account, reviewer: saved.provider, automatic: !!saved.provider && saved.automatic === true };
  }
  const reviewer = read<Provider | null>("reviewer:" + account);
  return { ...empty(), account, reviewer: isProvider(reviewer) || reviewer === null ? reviewer : undefined };
}

async function chooseReviewer(provider: Provider | null) {
  const session = generation;
  if (!state.account || (provider !== null && !isProvider(provider))) throw new Error("Invalid reviewer selection.");
  if (provider) {
    const status = await checkProvider(provider, agentDir);
    if (status !== "ready") throw new ReviewerError(provider, status);
  }
  if (session !== generation) throw new Error("GitHub account changed.");
  // Only an explicit Inbox action grants background access. Previous manual
  // selections stay manual when signedIn restores them on upgrade.
  write(reviewerKey, { provider, automatic: !!provider });
  state.automatic = !!provider;
  state.reviewer = provider;
  state.reviewerIssue = undefined;
  broadcast();
  startQueue();
}

let running = false;
function startQueue() {
  if (running) return;
  running = true;
  void drainQueue().catch(setError).finally(() => { running = false; });
}

async function drainQueue() {
  while (state.automatic && state.reviewer && !state.reviewerIssue && !state.scanning && !state.error) {
    const row = state.prs.find(pr => pr.list === "assigned" && pr.state === "new" &&
      !pr.skip && !pr.reviewError && !pr.reviewing && !pr.summary && !reviewBusy.has(reviewId(pr)));
    if (!row) break;
    await review(row, true);
  }
}

function reviewerFailure(error: unknown) {
  if (error instanceof ReviewerError && error.provider === state.reviewer) {
    state.reviewerIssue = error.issue;
    broadcast();
  }
}

async function review(key: ReviewKey, automatic = false) {
  const provider = state.reviewer;
  if (!provider) throw new Error("Choose a reviewer first.");
  const session = generation;
  const row = state.prs.find((pr) => matches(pr, key));
  if (!row || row.skip || savedFor(row)) return;
  const id = reviewId(row);
  if (reviewBusy.has(id)) return;
  reviewBusy.add(id);
  updateRow(row, (pr) => { pr.reviewError = undefined; hydrate(pr); });
  try {
    const gh = await github(row.repo);
    const { context, patches } = await reviewContext(gh, row.number, row.head);
    if (session !== generation) return;
    const result = await withReviewer(provider, agentDir, async agent => {
      if (session !== generation || provider !== state.reviewer) throw new Error("Reviewer changed.");
      if (automatic && (!state.automatic || !state.prs.some(pr => matches(pr, row) && !pr.skip && pr.list === "assigned"))) {
        throw new Error("Automatic review stopped.");
      }
      return validateReview(await agent.review(context));
    });
    if (session === generation && provider === state.reviewer) state.reviewerIssue = undefined;
    if (session !== generation) return;
    await livePull(await github(row.repo), row.number, row.head);
    if (session !== generation) return;
    const comments = result.comments.filter((draft) => typeof draft.body === "string" && draft.body.trim().endsWith("?") &&
      Number.isSafeInteger(draft.line) && isAnchor(patches, draft.path, draft.line))
      .map((draft, index) => ({ ...draft, id: String(index + 1) }));
    write(id, { context, patches, history: [], review: { ...result, comments } } satisfies SavedReview);
    updateRow(row, (pr) => {
      if (pr.state === "processing") pr.state = "new";
      hydrate(pr);
    });
  } catch (error) {
    const cancelled = provider !== state.reviewer || (automatic && !state.automatic);
    if (session === generation && !cancelled) reviewerFailure(error);
    if (session === generation) updateRow(row, (pr) => {
      if (pr.state === "processing") pr.state = "new";
      pr.reviewing = false;
      if (!cancelled) pr.reviewError = `Review needs attention: ${message(error)}`;
    });
  } finally { reviewBusy.delete(id); }
}

function scan(force = false, verified?: GitHub) {
  if (!state.account) return Promise.resolve();
  if (scanJob) {
    if (force && !state.scanning) { state.scanning = true; broadcast(); }
    return scanJob;
  }
  if (!force && state.ranAt && Date.now() - Date.parse(state.ranAt) < INTERVAL) return Promise.resolve();
  const session = generation;
  const account = state.account;
  state.scanning = true;
  state.error = null;
  broadcast();
  scanJob = (async () => {
    try {
      let partial = false;
      const rows = await collect(verified ?? await github(), account, () => { partial = true; });
      if (session !== generation) return;
      if (partial) state.error = "GitHub returned partial results. Some PRs or details may be missing.";
      state.prs = rows.map(hydrate);
      state.actions = {};
      // Keep existing per-repository receipts so upgrades cannot repeat a post.
      const receipts = new Map<string, Record<string, ActionStatus>>();
      for (const row of rows) {
        const key = actionsFor(account, row.repo);
        if (!receipts.has(key)) receipts.set(key, read<Record<string, ActionStatus>>(key) ?? {});
        const actions = receipts.get(key)!;
        for (const id of [`a-${row.number}`, ...(row.comments ?? []).map(c => `c-${row.number}-${c.id}`)]) {
          const outcome = `${row.number}:${row.head}:${id}`;
          const value = actions[outcome];
          if (!value) continue;
          if (value.status === "sending" && !sending.has(key + ":" + outcome)) {
            value.status = "uncertain";
            value.note = "Check the PR on GitHub before sending again.";
          }
          state.actions[actionKey(row.repo, id)] = value;
        }
      }
      state.ranAt = new Date().toISOString();
    } catch (error) {
      if (session === generation) state.error = message(error);
    } finally {
      scanJob = undefined;
      if (session === generation) { state.scanning = false; broadcast(); if (state.ranAt && !state.error) startQueue(); }
      else if (state.account) void scan();
    }
  })();
  return scanJob;
}

async function connect() {
  const clientId = githubClientId;
  if (state.account) throw new Error("Disconnect the current GitHub account first.");
  auth?.abort();
  const controller = new AbortController();
  auth = controller;
  const flow = await authorize(clientId, controller.signal);
  await shell.openExternal(flow.url);
  void (async () => {
    const value = await flow.finish();
    const user = await new GitHub(value.access, "").json<{ login: string; id: number }>("/user");
    if (auth !== controller || controller.signal.aborted) return;
    generation++;
    persistGrant(value);
    write("identity", { login: user.login, userId: user.id, clientId, storageName });
    accountClientId = clientId;
    state = signedIn(user.login, user.id);
    void scan(true);
  })().catch((error) => { if (!controller.signal.aborted) setError(error); });
  return { code: flow.code };
}

const actionsFor = (account: string, repo: string) => `actions:${repo.toLowerCase()}:${account}`;
const sending = new Set<string>();

function disconnect() {
  auth?.abort();
  generation++;
  cliAccount = undefined;
  credentials = undefined;
  accountClientId = "";
  state = empty();
  storage.prepare("DELETE FROM data WHERE key IN ('grant','identity')").run();
  broadcast();
}

async function act(action: Action) {
  if (!action || (action.type !== "approve" && action.type !== "comment")) throw new Error("Unknown GitHub action.");
  const row = state.prs.find((pr) => pr.repo === action.repo && pr.number === action.pr && pr.head === action.head);
  if (!row || row.list !== "assigned" || !(["ready", "drafted"].includes(row.state) || action.type === "comment" && row.state === "approved")) throw new Error("This PR no longer has a current review.");
  const saved = savedFor(row);
  if (!saved) throw new Error("There is no review for this commit.");
  const account = state.account!;
  const actionsKey = actionsFor(account, row.repo);
  const session = generation;
  const expectedId = `a-${row.number}`;
  const draft = saved.review.comments.find((comment) => action.id === `c-${row.number}-${comment.id}`);
  const body = typeof action.body === "string" ? action.body.trim() : "";
  if (action.type === "approve" ? action.id !== expectedId : !draft || !body || body.length > 65000) throw new Error("Invalid review action.");
  const outcomeKey = `${row.number}:${row.head}:${action.id}`;
  const set = (value: ActionStatus) => {
    const all = read<Record<string, ActionStatus>>(actionsKey) || {};
    write(actionsKey, { ...all, [outcomeKey]: value });
    if (generation === session && state.prs.some((pr) => matches(pr, row))) {
      state.actions[actionKey(row.repo, action.id)] = value;
      broadcast();
    }
  };
  const previous = read<Record<string, ActionStatus>>(actionsKey)?.[outcomeKey];
  if (previous && previous.status !== "failed") throw new Error("This action was already sent or is awaiting confirmation on GitHub.");
  let sent = false;
  sending.add(actionsKey + ":" + outcomeKey);
  set({ status: "sending", body });
  try {
    const api = await github(row.repo);
    const live = await livePull(api, row.number, row.head);
    if (generation !== session || live.draft) throw new Error("The account or pull request changed. Scan again.");
    sent = true;
    const result = await publish(api, row.number, row.head, action.type === "comment" && draft ? { ...draft, body } : undefined);
    set({ status: "done", url: result.html_url, body });
    if (action.type === "approve" && generation === session) updateRow(row, (pr) => { pr.state = "approved"; });
  } catch (error) {
    const status = !sent || (error instanceof GitHubError && [400, 401, 403, 404, 422, 429].includes(error.status)) ? "failed" : "uncertain";
    set({ status, body, note: status === "uncertain" ? "GitHub may have received this action. Check the PR on GitHub." : message(error) });
    throw error;
  } finally { sending.delete(actionsKey + ":" + outcomeKey); }
}

async function ask(key: ReviewKey, question: string, streamId: string) {
  if (typeof question !== "string" || !question.trim() || question.length > 8000 ||
      typeof streamId !== "string" || streamId.length > 64) throw new Error("Invalid question.");
  const id = reviewId(key);
  const provider = state.reviewer;
  if (!provider) throw new Error("Choose a reviewer first.");
  const saved = read<SavedReview>(id);
  if (!saved || chatBusy.has(id)) throw new Error("The review language model is already working, or this review is unavailable.");
  const session = generation;
  chatBusy.add(id);
  try {
    const answer = await withReviewer(provider, agentDir, async agent => {
      if (session !== generation || provider !== state.reviewer) throw new Error("Reviewer changed.");
      return agent.ask(saved.context, saved.review, saved.history, question, (delta: string) => {
        if (generation === session) window?.webContents.send("chat:delta", { streamId, delta });
      });
    });
    if (session === generation && provider === state.reviewer && state.reviewerIssue) {
      state.reviewerIssue = undefined;
      broadcast();
    }
    if (generation !== session) throw new Error("GitHub account changed.");
    saved.history.push({ role: "user", text: question }, { role: "assistant", text: answer });
    write(id, saved);
    return saved.history;
  } catch (error) {
    if (session === generation) reviewerFailure(error);
    throw error;
  } finally { chatBusy.delete(id); }
}

function showWindow() {
  if (window) { window.show(); window.focus(); return; }
  const created = new BrowserWindow({ width: 1320, height: 880, minWidth: 720, minHeight: 540, show: false,
    ...(process.platform === "darwin"
      ? { titleBarStyle: "hidden" as const, trafficLightPosition: { x: 14, y: 14 } }
      : { frame: false }),
    backgroundColor: "#bacff5", icon: appIcon, webPreferences: { preload: join(__dirname, "preload.cjs"), contextIsolation: true,
      sandbox: true, nodeIntegration: false } });
  window = created;
  created.once("ready-to-show", () => created.show());
  created.on("closed", () => { if (window === created) window = undefined; });
  created.webContents.on("will-navigate", (event) => event.preventDefault());
  created.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+(?:[#/?].*)?$/.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  void created.loadURL(rendererUrl).catch(setError);
}

function addHandlers() {
  const handlers = {
    snapshot: () => state,
    "reviewer:check": () => {
      if (!state.account) throw new Error("Connect GitHub first.");
      return checkReviewers(agentDir);
    },
    "reviewer:choose": chooseReviewer,
    "reviewer:guide": (provider: Provider) => {
      if (!isProvider(provider)) throw new Error("Unknown reviewer.");
      return shell.openExternal(provider === "codex" ? "https://developers.openai.com/codex/cli/" : "https://code.claude.com/docs/en/setup");
    },
    scan: () => scan(true),
    "github:has-cli": () => existsSync(executable("gh")),
    "github:cli": connectCli,
    "github:connect": connect,
    review: (key: ReviewKey) => review(key),
    "github:disconnect": disconnect,
    "github:act": act,
    "chat:history": (key: ReviewKey) => read<SavedReview>(reviewId(key))?.history ?? [],
    "chat:ask": ask
  };
  for (const [name, handler] of Object.entries(handlers)) {
    ipcMain.handle(name, (event, ...args) => {
      if (event.sender !== window?.webContents || event.senderFrame?.url !== rendererUrl ||
          event.senderFrame !== event.sender.mainFrame) throw new Error("Invalid desktop request.");
      return (handler as (...input: unknown[]) => unknown)(...args);
    });
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", showWindow);
  app.on("activate", showWindow);
  app.on("window-all-closed", () => {});
  void app.whenReady().then(() => {
    const dir = app.getPath("userData");
    agentDir = join(dir, "agent");
    mkdirSync(agentDir, { recursive: true, mode: 0o700 });
    storage = new DatabaseSync(join(dir, "kosmos.sqlite"));
    storage.exec("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS data (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    const identity = read<{ login: string; userId?: number; viaCli?: boolean; clientId?: string; storageName?: string }>("identity");
    const encrypted = read<string>("grant");
    if (identity?.viaCli && identity.userId && identity.storageName === storageName) {
      cliAccount = identity.userId;
      state = { ...signedIn(identity.login, identity.userId), viaCli: true };
    } else if (canPersist && identity?.clientId === githubClientId && identity.storageName === storageName && encrypted) {
      try {
        if (!safeStorage.isEncryptionAvailable()) throw new Error("Secure storage is unavailable.");
        credentials = JSON.parse(safeStorage.decryptString(Buffer.from(encrypted, "base64"))) as Grant;
        state = signedIn(identity.login, identity.userId);
        accountClientId = identity.clientId;
      } catch { state.error = "Saved GitHub sign-in is unavailable. Connect again."; }
    }
    addHandlers();
    app.dock?.setIcon(appIcon);
    const pixels = Buffer.alloc(32 * 32 * 4);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const dx = x - 15.5, dy = y - 15.5;
      const u = dx * .866 - dy * .5, v = dx * .5 + dy * .866;
      if (Math.hypot(dx, dy) < 7.5 || Math.abs(Math.hypot(u / 14, v / 5) - 1) < .18) {
        pixels.set([191, 121, 71, 255], (y * 32 + x) * 4);
      }
    }
    const icon = nativeImage.createFromBuffer(pixels, { width: 32, height: 32, scaleFactor: 2 });
    if (process.platform === "darwin") icon.setTemplateImage(true);
    tray = new Tray(icon);
    tray.setToolTip("Kosmos");
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: "Open Kosmos", click: showWindow },
      { label: "Scan now", click: () => { showWindow(); void scan(true); } },
      { type: "separator" }, { label: "Quit Kosmos", click: () => app.quit() }
    ]));
    showWindow();
    powerMonitor.on("resume", () => void scan());
    setInterval(() => void scan(), 60000).unref();
    void scan();
  });
}
