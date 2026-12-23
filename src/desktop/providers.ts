import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, isAbsolute, join, resolve, sep } from "node:path";
import { recovery, reviewerNames, type Provider, type ProviderIssue, type ProviderStatus } from "../contracts";

export function isProvider(value: unknown): value is Provider {
  return value === "codex" || value === "claude";
}

const personalFolders = ["Documents", "Desktop", "Downloads"];
function allowedPath(path: string) {
  const location = resolve(path) + sep;
  return process.platform !== "darwin" || !personalFolders.some(folder =>
    location.startsWith(join(homedir(), folder) + sep));
}

export function executable(provider: Provider | "gh") {
  const override = process.env[`KOSMOS_${provider.toUpperCase()}_PATH`];
  if (override) return allowedPath(override) ? override : "/dev/null";
  const folders = [
    ...(provider === "codex" ? ["/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin", "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS", "/Applications/Codex.app/Contents/Resources"] : []),
    ...(process.env.PATH || "").split(delimiter).filter(isAbsolute),
    join(homedir(), ".local/bin"), "/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"
  ];
  return folders.filter(allowedPath).map(dir => join(dir, provider)).find(path => existsSync(path)) ?? provider;
}

// Keep reviewer discovery and subprocesses out of macOS personal folders.
// Pass paths as sandbox parameters so a home directory cannot alter the policy.
export function reviewerCommand(binary: string, args: string[], home = homedir()): [string, string[]] {
  if (process.platform !== "darwin") return [binary, args];
  const folders = personalFolders;
  const rules = folders.map(folder => '(subpath (param "' + folder + '"))').join(" ");
  const profile = "(version 1)(allow default)(deny file-read* file-write* " + rules + ")";
  return ["/usr/bin/sandbox-exec", [
    ...folders.flatMap(folder => ["-D", folder + "=" + join(home, folder)]),
    "-p", profile, binary, ...args
  ]];
}

export function cliEnv() {
  const env = { ...process.env };
  if (process.platform === "darwin") env.PATH = env.PATH?.split(delimiter).filter(allowedPath).join(delimiter);
  delete env.GH_TOKEN;
  delete env.GITHUB_TOKEN;
  return env;
}

export class ReviewerError extends Error {
  constructor(readonly provider: Provider, readonly issue: ProviderIssue) {
    super(reviewerNames[provider] + " · " + recovery(provider, issue));
  }
}

// Never surface raw subprocess output, which can include account or PR details.
export function classify(error: unknown): ProviderIssue {
  const reason = String(error);
  if (/ENOENT|not found on path/i.test(reason)) return "missing";
  if (/keychain|credential (store|manager)|keyring|secret service/i.test(reason)) return "credentials";
  if (/EACCES|EPERM|permission denied/i.test(reason)) return "permission";
  if (/"loggedIn"\s*:\s*false|401|unauthenticated|not (logged|signed) in|invalid (?:api |access )?(token|key)|token.*expir|authentication (failed|required|error)|please (log|sign) in|login required|refresh_token|\/login/i.test(reason)) return "signedOut";
  if (/429|rate.limit|usage.limit|quota|billing|credit balance|too many requests/i.test(reason)) return "limit";
  if (/403|forbidden|access denied|not authorized/i.test(reason)) return "access";
  if (/timed? ?out|did not respond|ETIMEDOUT/i.test(reason)) return "timeout";
  if (/network|ENOTFOUND|EAI_AGAIN|ECONN|fetch failed|offline|connection refused|503|overloaded/i.test(reason)) return "offline";
  if (/unknown (option|command|flag)|unrecognized|unexpected argument|method not found|unsupported version/i.test(reason)) return "outdated";
  if (error instanceof SyntaxError || /invalid (review|findings)|empty answer|incomplete response/i.test(reason)) return "invalid";
  return "failed";
}

export function runCli(provider: Provider, binary: string, cwd: string, args: string[], input?: string) {
  return new Promise<string>((resolve, reject) => {
    const [command, options] = reviewerCommand(binary, args);
    const child = execFile(command, options, {
      cwd, env: cliEnv(), timeout: input === undefined ? 10000 : 300000,
      maxBuffer: 4 * 1024 * 1024, killSignal: "SIGKILL", encoding: "utf8"
    }, (error, stdout, stderr) => {
      if (error) {
        const reason = /sandbox-exec: execvp\(\) of .*: No such file/.test(stderr) ? "missing" : error.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" ? "invalid"
          : error.killed ? "timeout" : classify([error.code, stderr, stdout].join(" "));
        reject(new ReviewerError(provider, reason));
      } else resolve(stdout);
    });
    child.stdin?.on("error", () => {}); // Early exit is handled by execFile.
    child.stdin?.end(input);
  });
}

export async function checkProvider(provider: Provider, cwd: string, binary = executable(provider)): Promise<ProviderStatus> {
  try {
    if (isAbsolute(binary) && !existsSync(binary)) return "missing";
    if (provider === "codex") {
      await runCli(provider, binary, cwd, ["login", "status"]);
    } else {
      const status = JSON.parse(await runCli(provider, binary, cwd, ["auth", "status", "--json"]));
      if (status?.loggedIn !== true) return status?.loggedIn === false ? "signedOut" : "invalid";
    }
    const args = provider === "codex" ? ["app-server", "--help"] : ["--help"];
    const required = provider === "codex" ? ["--listen"] :
      ["--restricted", "--tools", "--json-schema", "--strict-mcp-config", "--no-session-persistence"];
    const help = await runCli(provider, binary, cwd, args);
    return required.every(flag => help.includes(flag)) ? "ready" : "outdated";
  } catch (error) {
    return error instanceof ReviewerError ? error.issue : classify(error);
  }
}

export async function checkReviewers(cwd: string) {
  const [codex, claude] = await Promise.all([checkProvider("codex", cwd), checkProvider("claude", cwd)]);
  return { codex, claude };
}
