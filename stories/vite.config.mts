import { fonts } from "../scripts/fonts.mts";
import { defineConfig } from "vite";
export default defineConfig({
  plugins: [fonts("../src/renderer/")],
  server: { host: "127.0.0.1", port: 6007, strictPort: true, fs: { allow: [".."] } },
});
