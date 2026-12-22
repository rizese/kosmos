import { app, BrowserWindow, ipcMain, Menu, nativeImage, powerMonitor, safeStorage, shell, Tray } from "electron";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { actionKey } from "../contracts";
import type { Action, ActionStatus, Message, Pull, Review, ReviewKey, Snapshot } from "../contracts";
import { ReviewAgent } from "./codex";
import { authorize, collect, GitHub, GitHubError, isAnchor, livePull, publish, refresh, reviewContext, type Grant } from "./github";

const INTERVAL = 30 * 60 * 1000;
const page = join(__dirname, "../renderer/index.html");
const appIcon = join(__dirname, "app-icon.png");
// Public device-flow identifier. User grants stay on this device.
const githubClientId = "Ov23liflXFaqdYoNSEjA";
const development = !app.isPackaged && process.env.KOSMOS_DEVELOPMENT === "1";
const rendererUrl = development ? "http://127.0.0.1:5173/" : pathToFileURL(page).href;

if (development) {
  const devData = join(app.getPath("appData"), "Kosmos Dev");
  mkdirSync(devData, { recursive: true, mode: 0o700 });
  app.setPath("userData", devData);
}
let window: BrowserWindow | undefined;
let tray: Tray;
let storage: DatabaseSync;
let agent: ReviewAgent;
let auth: AbortController | undefined;
let scanJob: Promise<void> | undefined;
let credentials: Grant | undefined;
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
  if (safeStorage.isEncryptionAvailable() && (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text")) {
    write("grant", safeStorage.encryptString(JSON.stringify(value)).toString("base64"));
  } else {
    storage.prepare("DELETE FROM data WHERE key = ?").run("grant");
  }
  credentials = value;
}
async function github(repo = "") {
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

async function review(key: ReviewKey) {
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
    const result = await agent.review(context);
    if (session !== generation) return;
    await livePull(await github(row.repo), row.number, row.head);
    if (session !== generation) return;
    if (!result.summary || !Array.isArray(result.comments)) throw new Error("Codex returned an invalid review.");
    const comments = result.comments.filter((draft) => typeof draft.body === "string" && draft.body.trim().endsWith("?") &&
      Number.isSafeInteger(draft.line) && isAnchor(patches, draft.path, draft.line))
      .map((draft, index) => ({ ...draft, id: String(index + 1) }));
    write(id, { context, patches, history: [], review: { ...result, comments } } satisfies SavedReview);
    updateRow(row, (pr) => {
      if (pr.state === "processing") pr.state = "new";
      hydrate(pr);
    });
  } catch (error) {
    if (session === generation) updateRow(row, (pr) => {
      if (pr.state === "processing") pr.state = "new";
      pr.reviewing = false;
      pr.reviewError = `Review needs attention: ${message(error)}`;
    });
  } finally { reviewBusy.delete(id); }
}

function scan(force = false) {
  if (!state.account || !credentials) return Promise.resolve();
  if (scanJob) return scanJob;
  if (!force && state.ranAt && Date.now() - Date.parse(state.ranAt) < INTERVAL) return Promise.resolve();
  const session = generation;
  const account = state.account;
  state.scanning = true;
  state.error = null;
  broadcast();
  scanJob = (async () => {
    try {
      let partial = false;
      const rows = await collect(await github(), account, () => { partial = true; });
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
      if (session === generation) { state.scanning = false; broadcast(); }
      else if (state.account && credentials) void scan();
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
    const user = await new GitHub(value.access, "").json<{ login: string }>("/user");
    if (auth !== controller || controller.signal.aborted) return;
    generation++;
    persistGrant(value);
    write("identity", { login: user.login, clientId });
    accountClientId = clientId;
    state = { ...empty(), account: user.login };
    void scan(true);
  })().catch((error) => { if (!controller.signal.aborted) setError(error); });
  return { code: flow.code };
}

const actionsFor = (account: string, repo: string) => `actions:${repo.toLowerCase()}:${account}`;
const sending = new Set<string>();

function disconnect() {
  auth?.abort();
  generation++;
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
  const saved = read<SavedReview>(id);
  if (!saved || chatBusy.has(id)) throw new Error("The review language model is already working, or this review is unavailable.");
  const session = generation;
  chatBusy.add(id);
  try {
    const answer = await agent.ask(saved.context, saved.review, saved.history, question, (delta) => {
      if (generation === session) window?.webContents.send("chat:delta", { streamId, delta });
    });
    if (generation !== session) throw new Error("GitHub account changed.");
    saved.history.push({ role: "user", text: question }, { role: "assistant", text: answer });
    write(id, saved);
    return saved.history;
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
    scan: () => scan(true),
    "github:connect": connect,
    review,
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
    const agentDir = join(dir, "agent");
    mkdirSync(agentDir, { recursive: true, mode: 0o700 });
    agent = new ReviewAgent(agentDir);
    storage = new DatabaseSync(join(dir, "kosmos.sqlite"));
    storage.exec("PRAGMA journal_mode = WAL; CREATE TABLE IF NOT EXISTS data (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    const identity = read<{ login: string; clientId: string }>("identity");
    const encrypted = read<string>("grant");
    if (identity?.clientId === githubClientId && encrypted && safeStorage.isEncryptionAvailable()) {
      try {
        credentials = JSON.parse(safeStorage.decryptString(Buffer.from(encrypted, "base64"))) as Grant;
        state = { ...empty(), account: identity.login };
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
