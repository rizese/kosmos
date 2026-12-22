export interface Pull {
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
  testAdditions: number;
  testDeletions: number;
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
  repo: string | null;
  prs: Pull[];
  actions: Record<string, ActionStatus>;
  ranAt: string | null;
  scanning: boolean;
  error: string | null;
}
export interface Message { role: "user" | "assistant"; text: string }
export interface ReviewKey { number: number; head: string }
export interface ChatUpdate { streamId: string; delta: string }

export interface DesktopAPI {
  snapshot(): Promise<Snapshot>;
  subscribe(fn: (snapshot: Snapshot) => void): () => void;
  scan(): Promise<void>;
  connect(): Promise<{ code: string }>;
  repositories(): Promise<string[]>;
  selectRepository(repo: string): Promise<void>;
  install(): Promise<void>;
  disconnect(): Promise<void>;
  act(action: Action): Promise<void>;
  history(key: ReviewKey): Promise<Message[]>;
  ask(key: ReviewKey, text: string, streamId: string): Promise<Message[]>;
  onChat(fn: (event: ChatUpdate) => void): () => void;
}
