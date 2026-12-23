import { fonts } from "./scripts/fonts.mts";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  assetsInclude: ["**/*.glb"],
  cacheDir: fileURLToPath(new URL("./.vite-kosmos", import.meta.url)),
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
  plugins: [fonts("./"), {
    name: "kosmos-dev-csp",
    apply: "serve",
    transformIndexHtml: {
      order: "pre",
      handler: (html) => html.replace("connect-src 'self'", "connect-src 'self' ws://127.0.0.1:5173")
    }
  }]
});
