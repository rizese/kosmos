import "./overview.css";

export default { title: "Overview" };

const steps = [
  ["Welcome", "Sign in with GitHub", "key-experiences-onboarding--welcome"],
  ["Authorize", "Confirm the device code", "key-experiences-onboarding--device-code"],
  ["Choose a reviewer", "Check Codex and Claude Code", "key-experiences-onboarding--reviewer-setup"],
  ["First scan", "Explore the inbox", "key-experiences-onboarding--first-inbox"],
  ["Review", "Run a PR review", "key-experiences-onboarding--first-review"],
];
const paths = [
  ["Follow your work", "Check authored PRs", "key-experiences-inbox--authored"],
  ["Ask Codex", "Explore a finding", "key-experiences-chat--conversation"],
  ["Comment", "Edit a draft", "experience-parts-review-details--draft-comment"],
  ["Approve", "Finish a clean review", "key-experiences-review--ready"],
];
const levels = [
  ["World", "Follow the camera from the city to orbit", "key-experiences-world--flight"],
  ["Scan button", "Try the rotating scan rings", "global-components-scan-button--idle"],
  ["Queue", "Switch between assigned and authored work", "experience-parts-inbox-queues--tabs"],
  ["Pull request", "Read the summary and decide what to do", "key-experiences-review--draft"],
  ["Finding", "Check the affected line and failure scenario", "experience-parts-review-details--findings"],
  ["Comment", "Edit the question before sending", "experience-parts-review-details--draft-comment"],
  ["Modal", "Read a long conversation without leaving the review", "global-components-modal--long-conversation"],
  ["Status", "Compare CI results and review states", "global-components-signals--badges"],
  ["Change size", "Compare changed lines in code and tests", "global-components-signals--code-and-tests"],
];

function links(items: string[][]) {
  return items.map(([label, detail, id], index) => `
    <a href="./?path=/story/${id}" target="_top">
      <span>0${index + 1}</span><strong>${label}</strong><small>${detail}</small>
    </a>`).join("");
}

export const Overview = {
  render: () => `<main class="guide">
    <header><img draggable="false" src="./brand/icon.png" alt=""><img draggable="false" class="wordmark" src="./brand/kosmos.svg" alt="Kosmos"></header>
    <h1>Overview</h1>
    <h2>App map</h2>
    <p>Start at Welcome for the full flow, or open any step. GitHub and reviewer checks use sample data.</p>
    <nav aria-label="Review flow">${links(steps)}</nav>
    <h2>Where the review can lead</h2>
    <nav class="branches" aria-label="Other paths">${links(paths)}</nav>
    <h2>Surface levels</h2>
    <p>From the whole scene down to a single signal on a pull request.</p>
    <nav class="levels" aria-label="Surface levels">${links(levels)}</nav>
  </main>`,
};
