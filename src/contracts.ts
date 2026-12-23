export const pullId = (pr: { repo: string; number: number }) => pr.repo.toLowerCase() + "#" + pr.number;
export const actionKey = (repo: string, id: string) => repo.toLowerCase() + "#" + id;
export interface Pull {
  repo: string;
  assigned: boolean;
  requested: boolean;
  updatedAt: string;
  reviewing?: boolean;
  findings?: Finding[];
  number: number;
  head: string;
  url: string;
  title: string;
  author: string;
  createdAt: string;
  list: "assigned" | "mine";
  state: string;
  ci: string;
  skip: string | null;
  mergeable: string;
  autoMerge: boolean;
  approvers: string[];
  additions: number;
  deletions: number;
  testAdditions: number | null;
  testDeletions: number | null;
  reviewError?: string;
  summary?: Review["summary"];
  comments?: Draft[];
}
export interface Draft {
  id: string;
  path: string;
  line: number;
  body: string;
}
export interface Finding {
  severity: string;
  file: string;
  line: number;
  summary: string;
  failure_scenario: string;
}
export interface Review {
  summary: { what: string; how: string; wrong: string; concepts: { name: string; what: string }[] };
  findings: Finding[];
  comments: Draft[];
}
export interface Action {
  id: string;
  type: "approve" | "comment";
  repo: string;
  pr: number;
  head: string;
  body?: string;
}
export interface ActionStatus {
  status: "sending" | "done" | "failed" | "uncertain";
  body?: string;
  note?: string;
  url?: string;
}
export interface Snapshot {
  viaCli?: boolean;
  reviewer?: Provider | null;
  automatic?: boolean;
  reviewerIssue?: ProviderIssue;
  account: string | null;
  prs: Pull[];
  actions: Record<string, ActionStatus>;
  ranAt: string | null;
  scanning: boolean;
  error: string | null;
}
export interface Message { role: "user" | "assistant"; text: string }
export interface ReviewKey { repo: string; number: number; head: string }
export interface ChatUpdate { streamId: string; delta: string }

export interface DesktopAPI {
  checkReviewers(): Promise<ProviderChecks>;
  chooseReviewer(provider: Provider | null): Promise<void>;
  installGuide(provider: Provider): Promise<void>;
  snapshot(): Promise<Snapshot>;
  subscribe(fn: (snapshot: Snapshot) => void): () => void;
  scan(): Promise<void>;
  hasGitHubCli(): Promise<boolean>;
  connectCli(): Promise<void>;
  connect(): Promise<{ code: string }>;
  review(key: ReviewKey): Promise<void>;
  disconnect(): Promise<void>;
  act(action: Action): Promise<void>;
  history(key: ReviewKey): Promise<Message[]>;
  ask(key: ReviewKey, text: string, streamId: string): Promise<Message[]>;
  onChat(fn: (event: ChatUpdate) => void): () => void;
}

export const reviewerNames = { codex: "Codex", claude: "Claude Code" } as const;
export type Provider = keyof typeof reviewerNames;
export type ProviderIssue = "missing" | "credentials" | "signedOut" | "permission" | "outdated" | "offline" | "timeout" | "limit" | "access" | "invalid" | "failed";
export type ProviderStatus = "ready" | ProviderIssue;
export type ProviderChecks = Record<Provider, ProviderStatus>;

export function recovery(provider: Provider, issue: ProviderIssue) {
  const name = reviewerNames[provider];
  const login = provider === "codex" ? "codex login" : "claude auth login";
  return {
    missing: `Install ${name} or check KOSMOS_${provider.toUpperCase()}_PATH, then check again.`,
    credentials: "Unlock your system credential store and allow access for the CLI, then check again.",
    signedOut: `Run ${login} in Terminal, finish signing in, then check again.`,
    permission: `Kosmos cannot run ${name}. Check executable permissions or reinstall the CLI.`,
    outdated: `Update ${name} to the latest CLI version, then check again.`,
    offline: "Check your connection and the service status, then retry.",
    timeout: "The request timed out. Check your connection and retry.",
    limit: "Check your usage and billing limits. Retry later or choose another reviewer.",
    access: "Check your account or workspace permissions, or choose another reviewer.",
    invalid: "The reviewer returned an incomplete response. Retry or update the CLI.",
    failed: "The reviewer stopped unexpectedly. Restart or update the CLI, then retry."
  }[issue];
}
