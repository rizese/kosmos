import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";

const renderer = new URL("../src/renderer/", import.meta.url);

// The display font is optional and stays out of source control.
export function withFonts(html: string, base: string) {
  if (!existsSync(new URL("02.10ita.ttf", renderer))) return html;
  return html.replace("</head>", `<link rel="preload" as="font" type="font/ttf" crossorigin href="${base}02.10ita.ttf">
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
