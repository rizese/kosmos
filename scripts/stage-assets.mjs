import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";

const desktop = new URL("../dist/desktop/", import.meta.url);
mkdirSync(desktop, { recursive: true });
copyFileSync(new URL("../assets/icon.png", import.meta.url), new URL("app-icon.png", desktop));
const envFile = new URL("../.env", import.meta.url);
if (existsSync(envFile)) process.loadEnvFile(envFile);

const githubClientId = process.env.KOSMOS_GITHUB_CLIENT_ID?.trim() || "";
if (githubClientId && !/^[a-zA-Z\d_]{5,80}$/.test(githubClientId)) {
  throw new Error("KOSMOS_GITHUB_CLIENT_ID must be the public GitHub App client ID.");
}
const githubRepo = process.env.KOSMOS_GITHUB_REPO?.trim() || "";
if (githubRepo && !/^[a-zA-Z\d-]+\/[a-zA-Z\d_.-]+$/.test(githubRepo)) {
  throw new Error("KOSMOS_GITHUB_REPO must be a GitHub repository in owner/name format.");
}
const ignoredApprover = process.env.KOSMOS_GITHUB_IGNORED_APPROVER?.trim().toLowerCase() || "";
writeFileSync(new URL("app-config.json", desktop), JSON.stringify({ githubClientId, githubRepo, ignoredApprover }) + "\n");
