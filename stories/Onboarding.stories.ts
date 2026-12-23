import { story } from "./frame";

export default { title: "Key Experiences/Onboarding" };

// Welcome runs the whole flow. The other stories start at individual checkpoints.
export const Welcome = story("welcome");
export const GitHubCLI = story("github-cli");
export const NothingEligible = story("nothing-eligible");
export const OnlyMyPRs = story("only-mine");
export const OpeningGitHub = { ...story("opening"), name: "Opening GitHub" };
export const DeviceCode = story("signin");
export const ConnectionError = story("connection-error");
export const ExpiredCode = story("expired");
export const AccessDenied = story("denied");
export const CheckingReviewers = story("reviewers-checking");
export const ReviewerSetup = story("reviewers");
export const ClaudeOnly = story("reviewers-claude");
export const NoToolsInstalled = story("reviewers-missing");
export const SignInRequired = story("reviewers-login");
export const LockedCredentials = story("reviewers-locked");
export const CheckUnavailable = story("reviewers-unavailable");
export const UpdateOrPermissions = story("reviewers-update");
export const OfflineOrTimeout = story("reviewers-network");
export const LimitsOrAccess = story("reviewers-limits");
export const BrokenResponse = story("reviewers-failed");
export const FirstScan = story("first-scan");
export const FirstInbox = story("first-inbox");
export const FirstReview = story("first-review");
