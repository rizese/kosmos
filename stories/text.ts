import "./fonts.css";
import "./text.css";

// Render the dashboard selectors so the scale follows the app at every width.
const headings = [
  ["Queue heading", '<div data-finish="09"><h2><span class="ink">Ready to approve</span></h2></div>'],
  ["Dialog title", '<div><h2 class="ink">Sign in with GitHub</h2></div>'],
  ["Review subhead", '<div><h3 class="ink">How it works</h3></div>'],
  ["Inbox tab", '<div><span class="tab" aria-selected="true"><span class="ink">Inbox</span></span></div>'],
  ["Pull request title", '<div><div class="title">Respect reduced motion</div></div>'],
];

const details = [
  ["Body", "<span>Review the latest changes.</span>"],
  ["Review concept", '<span class="chip">Reduced motion</span>'],
  ["PR metadata", '<span class="metaRow">Updated 4 minutes ago</span>'],
  ["File location", '<span class="loc">dashboard.ts:42</span>'],
  ["Device code", '<output id="device-code">DEMO-1234</output>'],
  ["Text field", '<textarea rows="1" readonly>Ask about this review</textarea>'],
  ["Sign in", '<div class="welcome-card"><button class="gel send">Sign in with GitHub</button></div>'],
  ["Approval", '<button class="approve">Approve PR</button>'],
  ["Standard button", '<button class="gel">Copy code</button>'],
  ["XS account button", '<button class="gel xs">@river</button>'],
  ["Last scan", '<span id="runAgo">Last scan 4m ago</span>'],
  ["Scan · 128 px control", '<div class="orbBtn scan-sample"><span class="ink" data-text="Scan">Scan</span></div>'],
  ["Scanning · 128 px control", '<div class="orbBtn scan-sample"><span class="ink" data-text="Scanning">Scanning</span></div>'],
  ["Status badge", '<span class="badge" data-tone="good">CI passing</span>'],
];

export function showText() {
  const page = document.createElement("main");
  page.className = "text-scale";
  page.innerHTML = `
    <header class="type-page"><div class="type-heading">
      <div class="type-logo" aria-hidden="true"><i></i></div>
      <div><h1 class="ink">Text</h1><p>Live sizes at <span id="viewport"></span> px wide</p></div>
    </div></header>
    <div class="scale-tools">
      <strong>Headings</strong>
      <label>Preview <input type="range" min="0" max="8" value="4" step="1"><output>+4 px</output></label>
    </div>
    <div class="comparisons">${headings.map(([role, sample]) => `
      <section><b>${role}</b>
        <div class="current"><small>Current <code></code></small>${sample}</div>
        <div class="larger"><small>Preview <code></code></small>${sample}</div>
      </section>`).join("")}</div>
    <div class="scale-tools"><strong>Body and controls</strong></div>
    <div class="details">${details.map(([role, sample]) => `
      <section><small>${role} <code></code></small><div>${sample}</div></section>`).join("")}</div>`;
  document.body.replaceChildren(page);
  page.querySelectorAll(".details button, .details textarea").forEach(node => node.setAttribute("inert", ""));
  const slider = page.querySelector("input")!;
  const size = (node: Element) => parseFloat(getComputedStyle(node).fontSize);
  function update() {
    page.querySelector("#viewport")!.textContent = String(innerWidth);
    page.querySelector(".scale-tools output")!.textContent = "+" + slider.value + " px";
    for (const row of page.querySelectorAll(".comparisons section")) {
      const current = row.querySelector(".current > div > *")!;
      const preview = row.querySelector<HTMLElement>(".larger > div > *")!;
      preview.style.fontSize = size(current) + slider.valueAsNumber + "px";
    }
    for (const label of page.querySelectorAll("small")) {
      const sample = label.nextElementSibling!;
      const text = sample.querySelector(".ink, button") ?? sample.firstElementChild!;
      label.querySelector("code")!.textContent = +size(text).toFixed(2) + " px";
    }
  }
  slider.oninput = update;
  window.addEventListener("resize", update);
  update();
}
