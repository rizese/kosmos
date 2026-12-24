import html from "../src/renderer/index.html?raw";
import { desktop, reviewScenes, signInScenes } from "./desktop";

export async function showDashboard(scene: string) {
  const page = new DOMParser().parseFromString(html, "text/html");
  page.body.querySelector("script")?.remove();
  if (scene === "scanner" || scene === "scanning") page.getElementById("world")?.remove();
  document.body.replaceChildren(...page.body.children);
  document.body.dataset.scene = scene;
  if (scene === "only-mine") localStorage.removeItem("prView");
  else localStorage.setItem("prView", scene === "authored" ? "mine" : "assigned");
  window.kosmos = desktop(scene, offerApproval);
  await import("../src/renderer/dashboard");

  // Focus the real trigger so native dialog dismissal restores focus to it.
  function activate(selector: string) {
    const trigger = document.querySelector<HTMLButtonElement>(selector)!;
    trigger.focus();
    trigger.click();
  }
  const chat = ["conversation", "question", "long-chat", "chat-expired"].includes(scene);
  if (scene === "account") activate("#github");
  if (signInScenes.includes(scene)) activate("#sign-in");
  if (chat || reviewScenes.includes(scene) || ["draft", "ready", "findings", "comment"].includes(scene)) {
    document.querySelector<HTMLDetailsElement>("details.win")!.open = true;
  }
  if (scene === "findings") document.querySelector<HTMLDetailsElement>(".more")!.open = true;
  if (chat) activate(".body > button");
}

// The real approval happens in a separate GitHub window. Keep the substitute
// inside the preview dialog so it is reachable by keyboard while modal.
function offerApproval(approve: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>("#signin")!;
  const button = document.createElement("button");
  button.className = "gel send demo-approval";
  button.textContent = "Simulate GitHub approval";
  button.onclick = approve;
  dialog.querySelector(".demo-approval")?.remove();
  dialog.append(button);
  dialog.addEventListener("close", () => button.remove(), { once: true });
}
