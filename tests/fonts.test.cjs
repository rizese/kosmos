const test = require("node:test");
const assert = require("node:assert/strict");
const { existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");

test("the optional display font is preloaded from the same asset used by CSS", () => {
  const dir = join(__dirname, "../dist/renderer");
  const html = readFileSync(join(dir, "index.html"), "utf8");
  const fonts = html.match(/<link\b[^>]*as="font"[^>]*>/g) ?? [];
  const installed = existsSync(join(__dirname, "../src/renderer/02.10ita.ttf"));
  assert.equal(fonts.length, installed ? 1 : 0);
  if (!installed) return;

  const [link] = fonts;
  assert.match(link, /rel="preload"/);
  assert.match(link, /crossorigin/);
  const base = new URL("file:///renderer/");
  const font = new URL(link.match(/href="([^"]+)"/)[1], base);
  const sheet = html.match(/<link rel="stylesheet"[^>]*href="([^"]+)"/)[1];
  const css = readFileSync(join(dir, sheet), "utf8");
  const source = css.match(/url\(["']?([^"')]+\.ttf)/)[1];
  assert.equal(new URL(source, new URL(sheet, base)).href, font.href);
});
