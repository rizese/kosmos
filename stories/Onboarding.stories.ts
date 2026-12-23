import { story } from "./frame";

export default { title: "Key Experiences/Onboarding" };

// Welcome runs the whole flow. The other stories start at individual checkpoints.
export const Welcome = story("welcome");
export const OpeningGitHub = { ...story("opening"), name: "Opening GitHub" };
export const DeviceCode = story("signin");
export const ConnectionError = story("connection-error");
export const ExpiredCode = story("expired");
export const AccessDenied = story("denied");
export const FirstScan = story("first-scan");
export const FirstInbox = story("first-inbox");
export const FirstReview = story("first-review");
