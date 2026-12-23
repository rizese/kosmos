import "./fonts.css";

const finishes = new Map([
  ["04", "Sea glass"],
  ["05", "Electric ice"],
  ["07", "Aurora"],
  ["09", "Citrus"],
]);

export function showFonts() {
  const key = "kosmos.fonts.favorites";
  const saved = new Set((localStorage.getItem(key) || "").split(",").filter(id => finishes.has(id)));
  const page = document.createElement("main");
  page.className = "type-page";
  page.dataset.light = "Sky";
  page.innerHTML = `
    <header class="type-heading">
      <div class="type-logo" aria-hidden="true"><i></i></div>
      <div><h1 class="ink">Aero type</h1><p id="face">02.10ital &nbsp; / &nbsp; Fenotype</p></div>
      <p class="hint">Select a sample to see it in the inbox.</p>
    </header>
    <div class="type-tools">
      <label><span aria-hidden="true">Aa</span><input aria-label="Sample text" maxlength="36" value="Kosmos" placeholder="Kosmos"></label>
      <div role="group" aria-label="Background">${["Sky","Pearl","Orbit"].map(light =>
        `<button data-light="${light}" aria-pressed="${light === "Sky"}"><i></i>${light}</button>`).join("")}</div>
      <button id="shortlist" aria-pressed="false"></button>
    </div>
    <div class="samples"></div>
    <p id="no-picks" hidden>Tap a heart to save a style here.</p>
    <dialog aria-label="Inbox preview"><div><b></b><button>Back to styles</button></div></dialog>`;
  document.body.replaceChildren(page);
  if (![...document.fonts].some(font => font.family.includes("02.10ital"))) {
    page.querySelector("#face")!.textContent = "Fallback font · 02.10ita.ttf is unavailable";
  }
  const input = page.querySelector("input")!;
  const dialog = page.querySelector("dialog")!;
  const shortlist = page.querySelector<HTMLButtonElement>("#shortlist")!;
  const grid = page.querySelector<HTMLElement>(".samples")!;
  const heart = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 21 3.5 12.5C-3 5.5 6 -1 12 6c6-7 15 0 8.5 6.5Z" stroke="currentColor" stroke-linejoin="round" stroke-width="1.8"/></svg>`;
  let filtering = false;
  function update() {
    shortlist.innerHTML = heart + " Favorites · " + saved.size;
    shortlist.setAttribute("aria-pressed", String(filtering));
    page.querySelector<HTMLElement>("#no-picks")!.hidden = !filtering || saved.size > 0;
    for (const card of grid.querySelectorAll<HTMLElement>("article")) {
      const picked = saved.has(card.dataset.finish!);
      card.hidden = filtering && !picked;
      card.querySelector(".pick")!.setAttribute("aria-pressed", String(picked));
    }
  }
  finishes.forEach((name, id) => {
    const card = document.createElement("article");
    card.dataset.finish = id;
    card.innerHTML = `
      <button class="specimen" aria-label="Preview ${name} in the inbox">
        <span class="word ink">Kosmos</span><span class="phrase ink">Ready to approve</span>
      </button>
      <footer><span>${id}</span>${name}<button class="pick" aria-label="Favorite ${name}">${heart}</button></footer>`;
    card.querySelector(".pick")!.addEventListener("click", () => {
      if (saved.has(id)) saved.delete(id);
      else saved.add(id);
      localStorage.setItem(key, [...saved].join(","));
      update();
    });
    card.querySelector(".specimen")!.addEventListener("click", () => {
      const frame = document.createElement("iframe");
      frame.src = "./index.html?scene=assigned&finish=" + id;
      frame.title = name + " inbox";
      dialog.querySelector("b")!.textContent = id + "   " + name;
      dialog.append(frame);
      dialog.showModal();
    });
    grid.append(card);
  });
  dialog.querySelector("button")!.onclick = () => dialog.close();
  dialog.onclose = () => dialog.querySelector("iframe")?.remove();
  shortlist.onclick = () => { filtering = !filtering; update(); };
  for (const button of page.querySelectorAll<HTMLButtonElement>("button[data-light]")) {
    button.onclick = () => {
      page.dataset.light = button.dataset.light;
      for (const other of page.querySelectorAll("button[data-light]"))
        other.setAttribute("aria-pressed", String(other === button));
    };
  }
  input.oninput = () => {
    const sample = input.value.trim() || "Kosmos";
    for (const word of grid.querySelectorAll<HTMLElement>(".word")) word.textContent = sample;
    grid.style.setProperty("--size", Math.min(14, 60 / sample.length) + "cqw");
  };
  update();
}
