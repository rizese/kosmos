import { setTimeout as delay } from "node:timers/promises";
import { pullId, type Pull } from "../contracts";

export class GitHubError extends Error {
  constructor(public readonly status: number) { super(`GitHub returned HTTP ${status}.`); }
}

type TokenResponse = {
  access_token?: string; refresh_token?: string; expires_in?: number;
  error?: string; device_code?: string; user_code?: string; interval?: number;
  verification_uri?: string;
};
export type Grant = { access: string; refresh?: string; expiresAt: number };
function grant(value: TokenResponse): Grant {
  if (!value.access_token) throw new Error(`GitHub sign-in failed (${value.error || "missing token"}).`);
  return { access: value.access_token, refresh: value.refresh_token, expiresAt: value.expires_in ? Date.now() + value.expires_in * 1000 : 0 };
}
async function oauth(path: string, values: Record<string, string>, signal?: AbortSignal): Promise<TokenResponse> {
  const response = await fetch("https://github.com/login/" + path, {
    method: "POST",
    headers: { Accept: "application/json" },
    body: new URLSearchParams(values),
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(20000)]) : AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new GitHubError(response.status);
  return await response.json() as TokenResponse;
}
export async function authorize(clientId: string, signal: AbortSignal) {
  const challenge = await oauth("device/code", { client_id: clientId, scope: "repo" }, signal);
  const { device_code, user_code, verification_uri } = challenge;
  if (!device_code || !user_code || verification_uri !== "https://github.com/login/device") {
    throw new Error("GitHub did not issue a device code. Check the client ID and enable device flow.");
  }
  return { code: user_code, url: verification_uri, finish: async () => {
    const expires = Date.now() + (challenge.expires_in ?? 900) * 1000;
    let interval = (challenge.interval ?? 5) * 1000;
    while (Date.now() < expires) {
      await delay(interval, undefined, { signal });
      const result = await oauth("oauth/access_token", {
        client_id: clientId, device_code, grant_type: "urn:ietf:params:oauth:grant-type:device_code"
      }, signal);
      if (result.error === "authorization_pending") continue;
      if (result.error === "slow_down") { interval += 5000; continue; }
      return grant(result);
    }
    throw new Error("The GitHub sign-in code expired. Try again.");
  }};
}
export async function refresh(clientId: string, token: string) {
  return grant(await oauth("oauth/access_token", { client_id: clientId, grant_type: "refresh_token", refresh_token: token }));
}

export class GitHub {
  constructor(private readonly token: string, readonly repo: string) {}
  async request(path: string, method = "GET", body?: object, accept = "application/vnd.github+json") {
    const response = await fetch("https://api.github.com" + path, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, Accept: accept, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000)
    });
    if (!response.ok) throw new GitHubError(response.status);
    return response;
  }
  async json<T>(path: string, method = "GET", body?: object): Promise<T> {
    return await (await this.request(path, method, body)).json() as T;
  }
  async graph<T>(query: string, variables: object, onPartial?: () => void): Promise<T> {
    const result = await this.json<{ data?: T; errors?: { message: string }[] }>("/graphql", "POST", { query, variables });
    if (!result.data || (result.errors?.length && !onPartial)) throw new Error(result.errors?.[0]?.message || "GitHub did not return data.");
    if (result.errors?.length) onPartial?.();
    return result.data;
  }
}

type Check = { conclusion?: string; status?: string; state?: string };
interface SearchPull {
  number: number; title: string; url: string; createdAt: string; updatedAt: string;
  files: { pageInfo: { hasNextPage: boolean }; nodes: { path: string; additions: number; deletions: number }[] } | null;
  headRefOid: string; isDraft: boolean; mergeable: string; autoMergeRequest: unknown;
  additions: number; deletions: number; author: { login: string } | null;
  baseRepository: { nameWithOwner: string } | null;
  latestOpinionatedReviews: { nodes: { state: string; author: { login: string } | null }[]; pageInfo: { hasNextPage: boolean } };
  commits: { nodes: { commit: { statusCheckRollup: { state: string; contexts: { nodes: Check[] } } | null } }[] };
}
type Page = { nodes: SearchPull[]; pageInfo: { hasNextPage: boolean; endCursor: string | null } };
const QUERY = `query($q: String!, $after: String) {
  search(query: $q, type: ISSUE, first: 30, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { ... on PullRequest {
      number title url createdAt updatedAt headRefOid isDraft mergeable additions deletions
      author { login } baseRepository { nameWithOwner } autoMergeRequest { enabledAt }
      files(first: 100) { pageInfo { hasNextPage } nodes { path additions deletions } }
      latestOpinionatedReviews(first: 100) { pageInfo { hasNextPage } nodes { state author { login } } }
      commits(last: 1) { nodes { commit { statusCheckRollup { state contexts(first: 100) {
        nodes { ... on CheckRun { conclusion status } ... on StatusContext { state } }
      } } } } }
    } }
  }
}`;
type FileChange = { filename: string; additions: number; deletions: number; patch?: string };
const prPath = (github: GitHub, number: number) => `/repos/${github.repo}/pulls/${number}`;
async function allFiles(github: GitHub, number: number) {
  const files: FileChange[] = [];
  for (let page = 1; page <= 30; page++) {
    const batch = await github.json<FileChange[]>(`${prPath(github, number)}/files?per_page=100&page=${page}`);
    files.push(...batch);
    if (batch.length < 100) break;
  }
  return files;
}
const TEST = /(^|\/)(tests?|__tests__|end-to-end)\/|(^|\/)test_[^/]*$|\.(test|spec)\.[a-z]+$|_test\.py$/;
function ciState(pr: SearchPull) {
  const rollup = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup;
  if (!rollup) return "none";
  if (["FAILURE", "ERROR"].includes(rollup.state) || rollup.contexts?.nodes?.some((check) => check &&
    ["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE", "ERROR"].includes(check.conclusion || check.state || ""))) return "failing";
  return rollup.state === "SUCCESS" ? "passing" : "pending";
}
export async function collect(github: GitHub, account: string, onPartial?: () => void): Promise<Pull[]> {
  const rows = new Map<string, { pr: SearchPull; repo: string; assigned: boolean; requested: boolean }>();
  for (const qualifier of ["assignee", "review-requested", "author"]) {
    let after: string | null = null;
    do {
      const q = `is:open is:pr ${qualifier}:${account} sort:updated-desc`;
      const { search }: { search: Page } = await github.graph(QUERY, { q, after }, onPartial);
      if (!search?.nodes) throw new Error("GitHub search is unavailable. Try scanning again.");
      for (const pr of search.nodes) {
        const repo = pr?.baseRepository?.nameWithOwner;
        if (!repo) continue;
        const id = pullId({ repo, number: pr.number });
        const row = rows.get(id) ?? { pr, repo, assigned: false, requested: false };
        if (qualifier === "assignee") row.assigned = true;
        if (qualifier === "review-requested") row.requested = true;
        if (pr.updatedAt > row.pr.updatedAt) row.pr = pr;
        rows.set(id, row);
      }
      after = search.pageInfo.hasNextPage ? search.pageInfo.endCursor : null;
    } while (after);
  }
  const pulls: Pull[] = [];
  for (const { pr, repo, assigned, requested } of rows.values()) {
    const ci = ciState(pr);
    const author = pr.author?.login || "Unknown";
    const mine = author.toLowerCase() === account.toLowerCase();
    const approvers = (pr.latestOpinionatedReviews?.nodes ?? []).filter((item) => item?.state === "APPROVED").flatMap((item) => item.author ? [item.author.login] : []);
    const approved = approvers.some((login) => login.toLowerCase() === account.toLowerCase());
    const skip = approved ? "approved by me" : pr.isDraft ? "draft" : ci !== "passing" ? "CI " + ci :
      pr.mergeable !== "MERGEABLE" ? pr.mergeable === "CONFLICTING" ? "conflicts" : "mergeability unknown" :
      approvers.length ? "approved by " + approvers.join(", ") : !pr.latestOpinionatedReviews?.nodes || pr.latestOpinionatedReviews.pageInfo.hasNextPage ? "review history incomplete" : null;
    const state = mine ? pr.isDraft ? "skipped" : ci === "failing" || pr.mergeable === "CONFLICTING" ? "attention" :
      approvers.some((login) => login.toLowerCase() !== account.toLowerCase()) ? "approved" : "waiting" :
      approved ? "approved" : skip ? "skipped" : "new";
    const tests = pr.files?.pageInfo.hasNextPage ? undefined : pr.files?.nodes?.filter((file) => file && TEST.test(file.path));
    pulls.push({ repo, assigned, requested, updatedAt: pr.updatedAt, number: pr.number, head: pr.headRefOid, url: pr.url, title: pr.title, author,
      createdAt: pr.createdAt, list: mine ? "mine" : "assigned", state, ci, skip: mine ? pr.isDraft ? "draft" : null : skip,
      mergeable: pr.mergeable, autoMerge: Boolean(pr.autoMergeRequest), approvers, additions: pr.additions,
      deletions: pr.deletions, testAdditions: tests?.reduce((n, file) => n + file.additions, 0) ?? null,
      testDeletions: tests?.reduce((n, file) => n + file.deletions, 0) ?? null });
  }
  return pulls;
}
type LivePull = { head: { sha: string }; base: { sha: string }; title: string; body: string | null; state: string; draft: boolean };
export async function livePull(github: GitHub, number: number, head: string) {
  const live = await github.json<LivePull>(prPath(github, number));
  if (live.head.sha !== head || live.state !== "open") throw new Error("This pull request changed. Scan again to get the current review.");
  return live;
}
export async function reviewContext(github: GitHub, number: number, head: string) {
  const live = await livePull(github, number, head);
  const files = await allFiles(github, number);
  const current = await livePull(github, number, head);
  if (current.base.sha !== live.base.sha) throw new Error("The base commit changed while loading the diff. Scan again.");
  const patches = files.map((file) => ({ path: file.filename, patch: file.patch || "" }));
  const context = JSON.stringify({ repo: github.repo, number, head, base: live.base.sha, title: live.title, description: live.body, files: patches });
  if (context.length > 200_000 || files.length >= 3000) throw new Error("This diff exceeds the current review size limit.");
  return { context, patches };
}

export function isAnchor(patches: { path: string; patch: string }[], path: string, line: number) {
  const patch = patches.find((file) => file.path === path)?.patch;
  let right: number | undefined;
  for (const text of patch?.split("\n") || []) {
    const start = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(text);
    if (start) right = Number(start[1]);
    else if (right !== undefined && /^[ +]/.test(text)) {
      if (right === line) return true;
      right++;
    }
  }
  return false;
}
export async function publish(github: GitHub, number: number, head: string, draft?: DraftInput) {
  if (draft) return github.json<{ html_url: string }>(prPath(github, number) + "/comments", "POST",
    { body: draft.body, commit_id: head, path: draft.path, line: draft.line, side: "RIGHT" });
  return github.json<{ html_url: string }>(prPath(github, number) + "/reviews", "POST", { event: "APPROVE", commit_id: head });
}
type DraftInput = { path: string; line: number; body: string };
