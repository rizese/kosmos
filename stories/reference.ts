import "./fonts.css";
import "./reference.css";

export function showReference(scene: "palette" | "buttons") {
  const page = document.createElement("main");
  page.className = "type-page reference";
  const palette = scene === "palette";
  page.innerHTML = `
    <header class="type-heading">
      <div class="type-logo" aria-hidden="true"><i></i></div>
      <div><h1 class="ink">${palette ? "Palette" : "Buttons"}</h1>
      <p>${palette ? "Kosmos color library" : "Dashboard controls"}</p></div>
      <p class="hint">${palette ? "Select a swatch to copy its hex value." : "Try the controls here without sending anything to GitHub."}</p>
    </header>`;
  document.body.replaceChildren(page);
  if (palette) showPalette(page);
  else showButtons(page);
}

function showPalette(page: HTMLElement) {
  const root = getComputedStyle(document.documentElement);
  const colors = (names: string[]) => names.map(name => {
    const hex = root.getPropertyValue("--" + name).trim().toUpperCase();
    return `<button class="swatch" data-hex="${hex}" title="Copy ${hex}">
      <span style="--paint:${hex}"></span><b>${name}</b><code>${hex}</code></button>`;
  }).join("");
  const options = { Lagoon: "#00939F", Spruce: "#209968", Graphite: "#708799", Azure: "#118ADD" };
  page.insertAdjacentHTML("beforeend", `
    <h2>Core colors</h2>
    <div class="swatches">${colors(["sky","aqua","cyan","mint","teal","leaf","pearl","silver","peach"])}</div>
    <h2>Text on glass</h2>
    <div class="ink-lab">
      <div class="choices">${Object.entries(options).map(([name, hex], i) =>
        `<button aria-pressed="${i === 0}" data-color="${hex}"><i style="background:${hex}"></i>${name}<code>${hex}</code></button>`).join("")}</div>
      ${["Pearl","Sky"].map(light => `<div class="paint-preview" data-light="${light}"><section>
        <b class="ink">Ready to approve</b><p>Respect reduced motion in the inbox</p><small>CI passing · 18 lines added</small>
      </section></div>`).join("")}
    </div>
    <output aria-live="polite"></output>`);
  const status = page.querySelector("output")!;
  let timer: number;
  for (const button of page.querySelectorAll<HTMLButtonElement>(".swatch")) {
    button.onclick = async () => {
      const hex = button.dataset.hex!;
      try {
        await navigator.clipboard.writeText(hex);
        status.textContent = "Copied " + hex;
      } catch {
        const selection = window.getSelection()!;
        selection.selectAllChildren(button.querySelector("code")!);
        status.textContent = "Selected " + hex + " · Copy with ⌘C or Ctrl+C";
      }
      clearTimeout(timer);
      timer = window.setTimeout(() => status.textContent = "", 2200);
    };
  }
  const buttons = page.querySelectorAll<HTMLButtonElement>(".choices button");
  page.style.setProperty("--sample-ink", options.Lagoon);
  for (const button of buttons) {
    button.onclick = () => {
      page.style.setProperty("--sample-ink", button.dataset.color!);
      for (const other of buttons) other.setAttribute("aria-pressed", String(other === button));
    };
  }
}

function showButtons(page: HTMLElement) {
  const states = ["Idle", "Hover", "Pressed", "Disabled"];
  const variants = [
    ["Primary", "gel send", "Ask Codex"],
    ["Secondary", "gel", "Close"],
    ["Approval", "approve", "Approve PR"],
  ];
  page.insertAdjacentHTML("beforeend", `
    <h2>Action states</h2>
    <div class="state-table">
      <table><thead><tr><th>Action</th>${states.map(s => `<th>${s}</th>`).join("")}</tr></thead>
      <tbody>${variants.map(([name, style, label]) => `<tr><th scope="row">${name}</th>${states.map(state =>
        `<td><button class="${style}" data-state="${state}" ${state === "Disabled" ? "disabled" : ""}>${label}</button></td>`).join("")}</tr>`).join("")}</tbody></table>
    </div>
    <div class="button-examples">
      <div><h2>Scan control</h2><iframe class="orbs" title="Interactive scan button" src="?scene=scanner"></iframe></div>
      <div><h2>In context</h2><div class="examples">
        <section><button class="gel send">Sign in with GitHub</button><button class="gel">Copy code</button></section>
        <section><button class="gel">Ask about this review</button><button class="gel send">Send comment to GitHub</button></section>
      </div></div>
    </div>
    <p class="response" role="status">Press a button to preview its response.</p>`);
  const feedback = page.querySelector<HTMLElement>(".response")!;
  for (const button of page.querySelectorAll<HTMLButtonElement>("button:enabled")) {
    button.onclick = () => {
      feedback.textContent = button.textContent!.trim() + " · Preview only";
      if (button.classList.contains("approve")) {
        button.classList.remove("hit");
        void button.offsetWidth;
        button.classList.add("hit");
      }
    };
  }
}
