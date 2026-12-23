import { copyFileSync, mkdirSync } from "node:fs";

const desktop = new URL("../dist/desktop/", import.meta.url);
mkdirSync(desktop, { recursive: true });
copyFileSync(new URL("../assets/icon.png", import.meta.url), new URL("app-icon.png", desktop));

for (const font of ["istok-web", "source-code-pro"]) {
  copyFileSync(new URL("../node_modules/@fontsource/" + font + "/LICENSE", import.meta.url),
    new URL("../dist/renderer/" + font + "-LICENSE.txt", import.meta.url));
}
