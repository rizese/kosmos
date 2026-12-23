// @ts-nocheck
// Existing DOM rendering, migrated apart from the Three.js scene.
import { pullId, actionKey } from "../contracts";
import { openReviewers, reviewerName } from "./reviewer-ui";
import { mountStage } from "./stage";
import { api, openReviewChat, initDesktop } from "./desktop-ui";

const STATES = [["drafted", "Comments drafted", "Drafted", ""], ["ready", "Ready to approve", "Ready", ""], ["processing", "Processing", "Working", ""], ["new", "New", "New", ""], ["approved", "Approved", "Approved", "✓"], ["skipped", "Not in queue", "Skipped", ""]];
// my own PRs group by what they are waiting on; they are never approved from here
const MINE_STATES = [["attention", "Needs you", "", "!"], ["waiting", "Waiting for review", "", ""], ["approved", "Approved", "", "✓"], ["skipped", "Drafts", "", ""]];
const GLYPH = Object.fromEntries([...STATES, ...MINE_STATES].map(([key, , , glyph]) => [key, glyph]));
const listOf = (pr) => (pr.list === "mine" ? "mine" : "assigned");
let view = localStorage.getItem("prView") === "mine" ? "mine" : "assigned";
const CI_TONE = { passing: "good", pending: "warn", failing: "bad" };
let scanning = false, db = false, prs = [], actions = {}, run = null, pendingRender = false;
const drafts = new Map(), open = new Set();

function el(tag, attrs, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (key === "class") node.className = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (value !== false && value != null) node.setAttribute(key, value === true ? "" : value);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) node.append(kid);
  return node;
}
const safeUrl = (url) => (typeof url === "string" && url.startsWith("https://") ? url : null);
const badge = (tone, text, title) => el("span", { class: "badge", "data-tone": tone, title }, el("span", { class: "orb", "aria-hidden": "true" }), text);
// nothing on the page changes in one frame: text cross-fades, numbers bump, cards glide (see morph)
const softly = () => !matchMedia("(prefers-reduced-motion: reduce)").matches;
function setText(node, text, bump) {
  if (node.textContent === String(text)) return;
  if (!softly() || !node.animate || !node.isConnected) { node.textContent = text; return; }
  node.getAnimations().forEach((running) => running.cancel());
  const out = node.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(3px)" }], { duration: 140, easing: "ease-in", fill: "forwards" });
  out.finished.then(() => { node.textContent = text; out.cancel(); return node.animate(bump
      ? [{ opacity: 0, transform: "scale(1.5)" }, { opacity: 1, transform: "scale(.9)", offset: .6 }, { opacity: 1, transform: "scale(1)" }]
      : [{ opacity: 0, filter: "blur(3px)" }, { opacity: 1, filter: "blur(0)" }], { duration: bump ? 420 : 260, easing: "cubic-bezier(.2, .9, .3, 1.3)" }).finished; })
    .catch(() => {});
}
const say = (text) => { const notice = document.getElementById("notice"); if (text) setText(notice, text); notice.classList.toggle("blank", !text); };

function ago(iso) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min ago";
  if (minutes < 2880) return Math.round(minutes / 60) + " hr ago";
  return Math.round(minutes / 1440) + " days ago";
}
function renderRun() {
  const stamp = document.getElementById("runAgo"), when = run && run.ranAt && new Date(run.ranAt);
  setText(stamp, when ? "Last scan " + ago(run.ranAt) : "No scan yet");
  stamp.title = when ? when.toLocaleString() : "";
}

async function queue(id, data) {
  try { await api.act({ id, ...data }); }
  catch (error) { say(error.message); }
}
const scanButton = document.getElementById("scan"), scanLabel = document.getElementById("scanLabel");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
// Scan <-> Queued: the word shrinks into the orb, swaps, and pops back out; the 3D rings read data-queued and spin up
function showScan(queued) {
  scanButton.disabled = !db || queued;
  scanButton.toggleAttribute("data-queued", queued);
  const word = queued ? "Scanning" : "Scan";
  if (scanLabel.dataset.text === word) return;
  const put = () => { scanLabel.textContent = scanLabel.dataset.text = word; };
  if (calm.matches || !scanLabel.animate) return put();
  scanLabel.getAnimations().forEach((running) => running.cancel());
  scanLabel.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(.4) rotate(-8deg)", opacity: 0 }], { duration: 170, easing: "ease-in", fill: "forwards" })
    .finished.then(() => { put(); return scanLabel.animate([{ transform: "scale(1.5)", opacity: 0 }, { transform: "scale(.92)", opacity: 1, offset: .6 }, { transform: "scale(1)", opacity: 1 }], { duration: 420, easing: "cubic-bezier(.2, .9, .3, 1.3)", fill: "forwards" }).finished; })
    .catch(() => {});
}
scanButton.onclick = () => api.scan().catch((error) => say(error.message));

// the list switch
const switcher = document.getElementById("switch"), tabs = [...switcher.querySelectorAll(".tab")];
function fizz(from) {
  if (calm.matches) return;
  const box = switcher.getBoundingClientRect(), tab = from.getBoundingClientRect();
  for (let index = 0; index < 14; index++) {
    const size = 3 + Math.random() * 9, bubble = Object.assign(document.createElement("span"), { className: "fizz" });
    bubble.style.cssText = `--size:${size}px;--time:${.6 + Math.random() * .7}s;--dx:${(Math.random() - .5) * 70}px;--dy:${-30 - Math.random() * 60}px;left:${tab.left - box.left + tab.width * (.15 + Math.random() * .7)}px;top:${tab.top - box.top + tab.height * (.3 + Math.random() * .5)}px`;
    switcher.append(bubble); bubble.addEventListener("animationend", () => bubble.remove());
  }
}
function setView(next, focus, remember = true) {
  const tab = tabs.find((each) => each.dataset.list === next);
  if (focus) tab.focus();
  if (next === view) return;
  const travel = next === "mine" ? 1 : -1;
  view = next; if (remember) localStorage.setItem("prView", view);
  switcher.dataset.side = view;
  tabs.forEach((each) => { const on = each === tab; each.setAttribute("aria-selected", on); each.tabIndex = on ? 0 : -1; });
  document.getElementById("list").setAttribute("aria-labelledby", tab.id);
  const drop = switcher.querySelector(".drop");
  drop.classList.remove("slosh"); switcher.classList.remove("glint"); void drop.offsetWidth; drop.classList.add("slosh"); switcher.classList.add("glint");
  fizz(tab);
  // the old cards sink away from the direction of travel, the new ones float up like bubbles
  const list = document.getElementById("list"), swapIn = () => { render(true); list.scrollTop = 0; };
  if (calm.matches || !list.animate) return swapIn();
  list.getAnimations().forEach((running) => running.cancel());
  list.animate([{ opacity: 1, transform: "none", filter: "blur(0)" }, { opacity: 0, transform: `translateX(${-4 * travel}%) translateY(2%) scale(.97)`, filter: "blur(6px)" }], { duration: 200, easing: "ease-in", fill: "forwards" })
    .finished.then(() => { swapIn(); return list.animate([{ opacity: 0, transform: `translateX(${5 * travel}%) translateY(5%) scale(.97)`, filter: "blur(8px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }], { duration: 480, easing: "cubic-bezier(.2, .9, .3, 1.15)" }).finished; })
    .catch(() => {}).finally(() => list.getAnimations().forEach((running) => running.cancel()));
}
tabs.forEach((tab) => {
  tab.onclick = () => setView(tab.dataset.list);
  tab.onkeydown = (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    setView(event.key === "Home" ? "assigned" : event.key === "End" ? "mine" : view === "mine" ? "assigned" : "mine", true);
  };
});
switcher.querySelector(".drop").addEventListener("animationend", (event) => event.target.classList.remove("slosh"));
switcher.addEventListener("animationend", (event) => { if (event.target === switcher) switcher.classList.remove("glint"); });
switcher.dataset.side = view;
tabs.forEach((each) => { const on = each.dataset.list === view; each.setAttribute("aria-selected", on); each.tabIndex = on ? 0 : -1; });
const approving = new Set();
async function approveNow(pr) {
  if (approving.has(pullId(pr))) return;
  approving.add(pullId(pr)); render();
  try { await queue("a-" + pr.number, { type: "approve", pr: pr.number, repo: pr.repo, head: pr.head }); }
  finally { approving.delete(pullId(pr)); render(); }
}
function bounce(button, then) {
  if (calm.matches) return then();
  if (button.dataset.busy) return;   // one action per click, without the dimmed disabled look mid-bounce
  button.dataset.busy = "1";
  button.classList.remove("hit"); void button.offsetWidth; button.classList.add("hit");
  setTimeout(() => { delete button.dataset.busy; then(); }, 380);
}
function actionStatus(action, doneLabel) {
  if (!action) return null;
  if (action.status === "sending") return el("span", {}, "Sending to GitHub…");
  if (action.status === "done") return badge("good", doneLabel);
  return badge("bad", action.note || "Could not send");
}

function commentBlock(pr, comment) {
  const id = "c-" + pr.number + "-" + comment.id;
  const key = actionKey(pr.repo, id);
  const action = actions[key];
  const locked = action && action.status !== "failed";
  const text = el("textarea", { id: "t-" + key, "aria-label": "Comment on " + comment.path + " line " + comment.line, disabled: locked,
    oninput: (event) => drafts.set(pr.head + key, event.target.value), onblur: () => { if (pendingRender) render(); } });
  text.value = locked ? action.body : (drafts.has(pr.head + key) ? drafts.get(pr.head + key) : comment.body);
  return el("div", { class: "say" },
    el("div", { class: "loc" }, comment.path + ":" + comment.line),
    text,
    el("div", { class: "row" },
      !locked && el("button", { class: "gel send", type: "button", disabled: !db, onclick: async (event) => {
        const button = event.currentTarget;
        button.disabled = true;
        await queue(id, { type: "comment", pr: pr.number, repo: pr.repo, head: pr.head, path: comment.path, line: comment.line, body: text.value });
        button.disabled = false;
      } }, "Send comment to GitHub"),
      actionStatus(action, "Sent")));
}

function meter(pr) {
  if (pr.testAdditions == null) return el("div", { class: "meter" },
    el("span", { class: "add" }, "+" + pr.additions), el("span", { class: "del" }, "−" + pr.deletions));
  const codeAdd = pr.additions - pr.testAdditions, codeDel = pr.deletions - pr.testDeletions;
  const total = pr.additions + pr.deletions;
  const share = total ? Math.round(((codeAdd + codeDel) / total) * 100) : 0;
  return el("div", { class: "meter", title: "Share of changed lines that are code (blue) and tests (green)" },
    el("span", {}, el("b", { class: "code-num" }, "code "), el("span", { class: "add" }, "+" + codeAdd), " ", el("span", { class: "del" }, "−" + codeDel)),
    el("div", { class: "tube", role: "img", "aria-label": share + "% code, " + (total ? 100 - share : 0) + "% tests" },
      total > 0 && share > 0 && el("i", { class: "code", title: "Functional code", style: "width:" + share + "%" }),
      total > 0 && share < 100 && el("i", { class: "tests", title: "Test code", style: "width:" + (100 - share) + "%" })),
    el("span", {}, el("b", { class: "tests-num" }, "tests "), el("span", { class: "add" }, "+" + pr.testAdditions), " ", el("span", { class: "del" }, "−" + pr.testDeletions)));
}

function prCard(pr) {
  const approveId = "a-" + pr.number;
  const approve = actions[actionKey(pr.repo, approveId)];
  const summary = pr.summary || {};
  const url = safeUrl(pr.url);
  const remember = (key) => (event) => { event.target.open ? open.add(key) : open.delete(key); };
  const mine = listOf(pr) === "mine";
  const approved = pr.state === "approved" || (approve && approve.status === "done");
  return el("details", { class: "glass win", "data-key": "pr-" + pullId(pr), open: open.has(pullId(pr)), ontoggle: remember(pullId(pr)) },
    el("summary", {},
      el("span", { class: "orb gem", "data-tone": pr.state, "aria-hidden": "true" }, GLYPH[pr.state] || ""),
      el("div", { class: "title" }, el("span", { class: "num" }, pr.repo + "#" + pr.number), pr.title),
      el("div", { class: "metaRow" },
        el("span", {}, pr.author),
        pr.assigned && badge("plain", "Assigned"),
        pr.requested && badge("plain", "Review requested"),
        approved && badge("approved", "✓ Approved" + (mine && (pr.approvers || []).length ? " by " + pr.approvers.join(", ") : "")),
        badge(CI_TONE[pr.ci] || "plain", "CI " + pr.ci),
        pr.mergeable === "CONFLICTING" && badge("bad", "Conflicts"),
        pr.autoMerge === true && badge("warn", "Auto-merge on", "Merges by itself once approved and checks pass"),
        (pr.comments || []).length > 0 && badge("warn", pr.comments.length + " drafted"),
        pr.skip && !(pr.skip === "conflicts" && pr.mergeable === "CONFLICTING") && badge("plain", "Skipped: " + pr.skip)),
      el("div", { class: "actions" },
        url && el("a", { class: "badge", "data-tone": "plain", href: url, target: "_blank", rel: "noopener" }, el("span", { class: "orb", "aria-hidden": "true" }), "GitHub"),
        approved || mine ? null
        : approving.has(pullId(pr)) ? el("span", {}, "Approving on GitHub…")
        : approve?.status === "uncertain" ? actionStatus(approve, "Approved")
        : [approve && approve.status === "failed" && badge("bad", "Failed: " + (approve.note || "unknown")),
           el("button", { class: "approve", type: "button", disabled: !db || !["ready", "drafted"].includes(pr.state), onclick: (event) => { event.preventDefault(); bounce(event.currentTarget, () => approveNow(pr)); } }, "Approve PR")]),
      meter(pr)),
    el("div", { class: "body" },
      pr.reviewError && el("p", {}, pr.reviewError),
      pr.reviewError && el("button", { class: "gel", type: "button", onclick: openReviewers }, "Check reviewer"),
      pr.summary && el("button", { class: "gel", type: "button", onclick: () => openReviewChat(pr) }, "Ask about this review"),
      !pr.summary && !pr.skip && !pr.reviewing && el("div", {},
        el("button", { class: "gel", type: "button", onclick: () =>
          !reviewerName() ? openReviewers() : api.review({ repo: pr.repo, number: pr.number, head: pr.head }).catch(error => say(error.message)) }, reviewerName() ? "Review with " + reviewerName() : "Set up reviews"),
        !!reviewerName() && el("p", {}, "Sends this PR’s description and diff to " + reviewerName() + ".")),
      pr.reviewing && el("p", {}, "The review is running. Results appear here when it finishes."),
      (summary.what || summary.how) && el("div", { class: "tiles" },
        summary.what && el("div", { class: "tile" }, el("h3", { class: "ink" }, "What it is"), el("p", {}, summary.what)),
        summary.how && el("div", { class: "tile" }, el("h3", { class: "ink" }, "How it works"), el("p", {}, summary.how))),
      (summary.concepts || []).length > 0 && el("div", {}, el("h3", { class: "ink" }, "Pieces and core concepts"),
        el("div", { class: "chips" }, summary.concepts.map((concept) => el("div", { class: "chip" }, el("b", {}, concept.name), concept.what)))),
      summary.wrong && el("div", { class: "balloon" + (/^no\b/i.test(summary.wrong) ? " good" : "") }, el("h3", { class: "ink" }, "Anything wrong?"), el("p", {}, summary.wrong)),
      (pr.findings || []).length > 0 && el("details", { class: "more", open: open.has("f" + pullId(pr)), ontoggle: remember("f" + pullId(pr)) },
        el("summary", {}, "Full review findings (" + pr.findings.length + ")"),
        el("div", { class: "stack" }, pr.findings.map((finding) => el("div", { class: "balloon" + (finding.severity === "important" ? " bad" : "") },
          el("div", { class: "row" }, badge(finding.severity === "important" ? "bad" : "plain", finding.severity || "finding"), el("span", { class: "loc" }, finding.file + ":" + finding.line)),
          el("div", {}, finding.summary),
          finding.failure_scenario && el("div", { class: "row" }, finding.failure_scenario))))),
      (pr.comments || []).length > 0 && el("div", {}, el("h3", { class: "ink" }, "Drafted comments"), el("div", { class: "stack" }, pr.comments.map((comment) => commentBlock(pr, comment))))));
}

// Re-rendering the list never jumps: cards that stay glide from where they were (FLIP), changed ones glow,
// new ones rise in, and gone ones fade out where they stood. Groups and cards are keyed with data-key.
function morph(list, nodes, still) {
  const label = (node) => (node.querySelector(":scope > summary, :scope > h2") || node).textContent;
  const before = new Map();
  for (const node of list.querySelectorAll("[data-key]")) before.set(node.dataset.key, { node, rect: node.getBoundingClientRect(), label: label(node) });
  list.replaceChildren(...nodes);
  if (still || !softly() || !list.animate) return;
  const box = list.getBoundingClientRect(), placed = new Map();
  let entering = 0;
  for (const node of list.querySelectorAll("[data-key]")) {
    const old = before.get(node.dataset.key), rect = node.getBoundingClientRect(), parent = node.parentElement.closest("[data-key]");
    placed.set(node.dataset.key, rect);
    if (!old) {
      if (parent && !before.has(parent.dataset.key)) continue;   // its group is rising in already
      node.animate([{ opacity: 0, transform: "translateY(16px) scale(.98)", filter: "blur(4px)" }, { opacity: 1, transform: "none", filter: "blur(0)" }],
        { duration: 480, delay: Math.min(entering++, 8) * 45, easing: "cubic-bezier(.2, .9, .3, 1.1)", fill: "backwards" });
      continue;
    }
    // a card moves by its own shift minus its group's shift, since the group glides too
    const parentOld = parent && before.get(parent.dataset.key), parentNew = parent && placed.get(parent.dataset.key);
    const dx = old.rect.left - rect.left - (parentOld ? parentOld.rect.left - parentNew.left : 0), dy = old.rect.top - rect.top - (parentOld ? parentOld.rect.top - parentNew.top : 0);
    if (Math.abs(dx) + Math.abs(dy) > 1) node.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 460, easing: "cubic-bezier(.2, .9, .3, 1.05)" });
    if (old.label !== label(node)) node.animate([{ opacity: .45, filter: "brightness(1.3) saturate(1.3)", boxShadow: "0 0 0 2px #fff, 0 0 30px rgba(95, 230, 255, .9)" }, { opacity: 1, filter: "none", boxShadow: "0 0 0 0 transparent, 0 0 0 rgba(95, 230, 255, 0)" }], { duration: 700, easing: "ease-out" });
    before.delete(node.dataset.key);
  }
  // what left: a ghost copy fades out where it was (only the outermost gone element)
  for (const [key, old] of before) {
    const parent = old.node.parentElement && old.node.parentElement.closest("[data-key]");
    if (!placed.has(key) && parent && before.has(parent.dataset.key)) continue;
    const ghost = old.node.cloneNode(true);
    ghost.removeAttribute("data-key"); ghost.querySelectorAll("[data-key]").forEach((inner) => inner.removeAttribute("data-key")); ghost.inert = true;
    Object.assign(ghost.style, { position: "absolute", margin: 0, left: old.rect.left - box.left + list.scrollLeft + "px", top: old.rect.top - box.top + list.scrollTop + "px", width: old.rect.width + "px", pointerEvents: "none", zIndex: 0 });
    list.append(ghost);
    ghost.animate([{ opacity: 1, transform: "none", filter: "blur(0)" }, { opacity: 0, transform: "scale(.96) translateY(-10px)", filter: "blur(6px)" }], { duration: 380, easing: "ease-in", fill: "forwards" }).finished.then(() => ghost.remove(), () => ghost.remove());
  }
}

function render(still) {
  if (document.activeElement && document.activeElement.tagName === "TEXTAREA") { pendingRender = true; return; }
  pendingRender = false;
  renderRun();
  const shown = prs.filter((pr) => listOf(pr) === view), states = view === "mine" ? MINE_STATES : STATES;
  for (const side of ["assigned", "mine"]) setText(document.getElementById("count-" + side), prs.filter((pr) => listOf(pr) === side).length, true);
  const byState = Object.fromEntries(states.map(([key]) => [key, []]));
  for (const pr of shown) (byState[pr.state] || byState.skipped).push(pr);
  const groups = states.filter(([key]) => byState[key].length).map(([key, label, , glyph]) =>
    el("section", { class: "group", id: "g-" + key, "data-key": "g-" + key },
      el("h2", {}, el("span", { class: "orb", "data-tone": key, "aria-hidden": "true" }, glyph), el("span", { class: "ink" }, label)),
      byState[key].sort((first, second) => second.updatedAt.localeCompare(first.updatedAt)).map(prCard)));
  morph(document.getElementById("list"), groups.length ? groups : [el("p", { class: "glass empty", "data-key": "empty-" + view }, scanning ? "Scan in progress" : scanError ? "Couldn’t confirm the full list of PRs." : view === "mine" ? "You have no open pull requests." : "No open assignments or review requests.")], still);
}


document.getElementById("wordmark").src = new URL("../../assets/kosmos.svg", import.meta.url).href;
document.getElementById("welcome-icon").src = new URL("../../assets/icon.png", import.meta.url).href;
mountStage();
let scope = "", scanError = false;
initDesktop((snapshot) => {
  const next = snapshot.account;
  if (scope !== next) {
    scope = next;
    drafts.clear();
    approving.clear();
    open.clear();
    document.getElementById("list").replaceChildren();
  }
  const firstResult = !run || !db;
  scanError = !!snapshot.error;
  db = Boolean(snapshot.account);
  prs = snapshot.prs;
  actions = snapshot.actions;
  run = snapshot.ranAt ? { ranAt: snapshot.ranAt } : null;
  scanning = snapshot.scanning;
  if (firstResult && run && !scanError && !scanning && prs.length && prs.every(pr => listOf(pr) === "mine") && !localStorage.getItem("prView")) setView("mine", false, false);
  showScan(scanning);
  say(snapshot.error || "");
  render();
});
setInterval(renderRun, 60000);
