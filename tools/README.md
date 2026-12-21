# tools

`bake.mjs` turns NASA's free 3D models into the `SPACECRAFT` string embedded in `src/renderer/stage.ts`:
the ISS, Mir, TDRS, three satellites from NASA's Satellite Kit, and the Space Shuttle.

It reads each Draco-compressed GLB, flattens its nodes, maps its materials onto the page palette (panels blue,
foil gold, red to peach, greys to white), welds and quantizes the vertices (int16 positions, int8 normals,
uint8 colours), centres each model in a unit box (ships turned nose-first along +z), and gzips the lot.
The page unpacks it with the browser's `DecompressionStream`, so it needs no Draco decoder.

Source: [NASA 3D Resources](https://github.com/nasa/NASA-3D-Resources), free to use under NASA's media guidelines.

```bash
mkdir -p models && cd models
# download the GLBs named in MODELS (see the URLs in nasa3d.arc.nasa.gov / the GitHub repo) into this folder, e.g. iss.glb, mir.glb, body-1.glb ...
npm install @gltf-transform/core@4 @gltf-transform/extensions@4 @gltf-transform/functions@4 draco3dgltf
node ../bake.mjs . baked.b64
```

Then replace the `SPACECRAFT` string in `src/renderer/stage.ts` with the contents of `baked.b64`.
