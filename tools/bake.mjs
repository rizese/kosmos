// Bakes NASA GLBs into one gzipped blob of welded, quantized, palette-coloured meshes (unit size, centred).
// usage: node bake.mjs <model dir> <out.b64>
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { gzipSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const [dir, out] = process.argv.slice(2);
const MODELS = [
  { name: "iss", files: ["iss"] },
  { name: "mir", files: ["mir"] },
  { name: "tdrs", files: ["tdrs"] },
  { name: "kitA", files: ["body-1", "radio-1", "wings-1"] },
  { name: "kitB", files: ["body-2", "radio-2", "wings-3"] },
  { name: "kitC", files: ["body-3", "radio-3", "wings-2"] },
  { name: "shuttle", files: ["shuttle-b"], ship: true, flip: true },
];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "draco3d.decoder": await draco3d.createDecoderModule() });

// glTF colours are linear; judge them in sRGB, then map onto the page's palette so they read against lavender space
const toS = (c) => Math.pow(Math.max(0, c), 1 / 2.2);
function palette([r, g, b]) {
  [r, g, b] = [toS(r), toS(g), toS(b)];
  const max = Math.max(r, g, b), min = Math.min(r, g, b), light = (max + min) / 2, sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * light - 1));
  let hue = 0;
  if (max !== min) hue = max === r ? 60 * (((g - b) / (max - min)) % 6) : max === g ? 60 * ((b - r) / (max - min) + 2) : 60 * ((r - g) / (max - min) + 4);
  if (hue < 0) hue += 360;
  const hex = (h) => [(h >> 16) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
  if (sat > .25 && hue >= 190 && hue <= 270) return hex(0x1c63f0);   // solar panels
  if (sat > .25 && hue >= 25 && hue <= 70) return hex(0xffc46b);     // gold foil
  if (sat > .25 && (hue < 25 || hue > 330)) return hex(0xffb38f);    // red parts go peach
  if (sat > .25) return hex(0x7dffc0);
  if (light < .3) return hex(0x8a93c8);                               // near-black turns lavender grey
  const mix = Math.min(1, light);
  return [.87 + .13 * mix, .9 + .1 * mix, 1];
}

const apply = (m, [x, y, z], w) => [m[0] * x + m[4] * y + m[8] * z + w * m[12], m[1] * x + m[5] * y + m[9] * z + w * m[13], m[2] * x + m[6] * y + m[10] * z + w * m[14]];

const blobs = [], table = [];
for (const model of MODELS) {
  const pos = [], nor = [], col = [], idx = [];
  for (const file of model.files) {
    const doc = await io.read(`${dir}/${file}.glb`);
    for (const node of doc.getRoot().listNodes()) {
      const mesh = node.getMesh(); if (!mesh) continue;
      const world = node.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        if (prim.getMode() !== 4) continue;
        const P = prim.getAttribute("POSITION"), N = prim.getAttribute("NORMAL"), I = prim.getIndices(), mat = prim.getMaterial();
        const colour = palette(mat ? mat.getBaseColorFactor() : [1, 1, 1, 1]), base = pos.length / 3;
        for (let i = 0; i < P.getCount(); i++) {
          pos.push(...apply(world, P.getElement(i, []), 1));
          const n = N ? apply(world, N.getElement(i, []), 0) : [0, 1, 0], len = Math.hypot(...n) || 1;
          nor.push(n[0] / len, n[1] / len, n[2] / len); col.push(...colour);
        }
        // a mirrored node turns its triangles inside out; swap two corners to undo it
        const m = world, det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);
        const count = I ? I.getCount() : P.getCount(), corner = (i) => base + (I ? I.getScalar(i) : i);
        for (let i = 0; i < count; i += 3) det < 0 ? idx.push(corner(i), corner(i + 2), corner(i + 1)) : idx.push(corner(i), corner(i + 1), corner(i + 2));
      }
    }
  }
  // centre, scale to unit, and for ships turn the long axis onto +z
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]); }
  const size = hi.map((v, k) => v - lo[k]), mid = hi.map((v, k) => (v + lo[k]) / 2), big = Math.max(...size);
  let order = [0, 1, 2];
  if (model.ship) { const long = size.indexOf(big); order = long === 2 ? [0, 1, 2] : long === 1 ? [0, 2, 1] : [2, 1, 0]; }
  const flip = model.flip ? -1 : 1;
  const verts = new Map(), outPos = [], outNor = [], outCol = [], outIdx = [];
  const remap = idx.map((i) => {
    const p = order.map((k) => (pos[i * 3 + k] - mid[k]) / big), n = order.map((k) => nor[i * 3 + k]);
    if (order[0] !== 0 || order[1] !== 1) { p[0] *= -1; n[0] *= -1; }   // swapping two axes mirrors; negating one more makes it a rotation
    if (model.ship) { p[2] *= flip; n[2] *= flip; p[0] *= flip; n[0] *= flip; }
    const q = [...p.map((v) => Math.round(v * 65000)), ...n.map((v) => Math.round(v * 127)), ...col.slice(i * 3, i * 3 + 3).map((v) => Math.round(v * 255))];
    const key = q.join(",");
    if (!verts.has(key)) { verts.set(key, verts.size); outPos.push(...q.slice(0, 3)); outNor.push(...q.slice(3, 6)); outCol.push(...q.slice(6, 9)); }
    return verts.get(key);
  });
  const wide = verts.size > 65535;
  const parts = [new Int16Array(outPos), new Int8Array(outNor), new Uint8Array(outCol), wide ? new Uint32Array(remap) : new Uint16Array(remap)];
  const bytes = parts.map((part) => { const raw = Buffer.from(part.buffer, part.byteOffset, part.byteLength); const pad = (4 - raw.length % 4) % 4; return Buffer.concat([raw, Buffer.alloc(pad)]); });
  table.push({ name: model.name, ship: !!model.ship, verts: verts.size, indices: remap.length, wide, sizes: bytes.map((b) => b.length) });
  blobs.push(...bytes);
}
const head = Buffer.from(JSON.stringify(table)), pad = Buffer.alloc((4 - (head.length + 4) % 4) % 4, 32), len = Buffer.alloc(4);
len.writeUInt32LE(head.length + pad.length);
const raw = Buffer.concat([len, head, pad, ...blobs]), zipped = gzipSync(raw, { level: 9 });
writeFileSync(out, zipped.toString("base64"));
console.log(table.map((t) => `${t.name} ${t.verts}v ${t.indices / 3}t`).join(" | "), `raw ${raw.length} gz ${zipped.length} b64 ${Math.ceil(zipped.length * 4 / 3)}`);
