import { copyFileSync, mkdirSync } from "node:fs";

const desktop = new URL("../dist/desktop/", import.meta.url);
mkdirSync(desktop, { recursive: true });
copyFileSync(new URL("../assets/icon.png", import.meta.url), new URL("app-icon.png", desktop));
