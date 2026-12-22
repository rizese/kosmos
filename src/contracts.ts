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
  snapshot(): Promise<Snapshot>;
  subscribe(fn: (snapshot: Snapshot) => void): () => void;
  scan(): Promise<void>;
  connect(): Promise<{ code: string }>;
  review(key: ReviewKey): Promise<void>;
  disconnect(): Promise<void>;
  act(action: Action): Promise<void>;
  history(key: ReviewKey): Promise<Message[]>;
  ask(key: ReviewKey, text: string, streamId: string): Promise<Message[]>;
  onChat(fn: (event: ChatUpdate) => void): () => void;
}
