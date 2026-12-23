import "../src/renderer/dashboard.css";
import "./parts.css";

const scene = new URLSearchParams(location.search).get("scene") ?? "assigned";

if (scene === "text") {
  const { showText } = await import("./text");
  showText();
} else if (scene === "palette" || scene === "buttons") {
  const { showReference } = await import("./reference");
  showReference(scene);
} else if (scene === "fonts") {
  const { showFonts } = await import("./fonts");
  showFonts();
} else if (scene === "sky" || scene === "orbit") {
  const { showSky } = await import("./sky");
  showSky(scene === "orbit");
} else if (scene !== "gradient") {
  const finish = new URLSearchParams(location.search).get("finish");
  if (finish) document.body.dataset.finish = finish;
  const { showDashboard } = await import("./dashboard");
  await showDashboard(scene);
}
