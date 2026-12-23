import type { Provider, Review } from "../contracts";
import { ReviewAgent } from "./codex";
import { ClaudeAgent } from "./claude";
import { checkProvider, classify, executable, ReviewerError } from "./providers";

export function validateReview(value: Review) {
  const text = (s: unknown) => typeof s === "string";
  const summary = value?.summary;
  if (!summary || ![summary.what, summary.how, summary.wrong].every(text) ||
      !Array.isArray(summary.concepts) || !summary.concepts.every(c => text(c?.name) && text(c?.what)) ||
      !Array.isArray(value.findings) || !value.findings.every(f => Number.isSafeInteger(f?.line) &&
        [f.file, f.severity, f.summary, f.failure_scenario].every(text)) ||
      !Array.isArray(value.comments) || !value.comments.every(c => text(c?.path) && Number.isSafeInteger(c.line) && text(c.body))) {
    throw new Error("Invalid review");
  }
  return value;
}

export async function withReviewer<T>(provider: Provider, cwd: string, run: (agent: ReviewAgent | ClaudeAgent) => Promise<T>) {
  const binary = executable(provider);
  const status = await checkProvider(provider, cwd, binary);
  if (status !== "ready") throw new ReviewerError(provider, status);
  try {
    return await run(provider === "codex" ? new ReviewAgent(cwd, binary) : new ClaudeAgent(cwd, binary));
  } catch (error) {
    if (error instanceof ReviewerError) throw error;
    throw new ReviewerError(provider, classify(error));
  }
}
