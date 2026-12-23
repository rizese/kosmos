import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const renderer = new URL("../src/renderer/", import.meta.url);

export function withFonts(html: string, base: string) {
  return html.replace("</head>", `<link rel="preload" as="font" type="font/ttf" crossorigin href="${base}fonts/02.10ita.ttf">
<link rel="stylesheet" href="${base}italic.css">
</head>`);
}

export function fonts(base: string): Plugin {
  return {
    name: "kosmos-fonts",
    transformIndexHtml: {
      // Let Vite fingerprint both the preload and the stylesheet's font URL.
      order: "pre",
      handler(html, ctx) {
        const outsideRoot = ctx.server && base.startsWith("../");
        return withFonts(html, outsideRoot ? "/@fs/" + fileURLToPath(renderer) : base);
      },
    },
  };
}
