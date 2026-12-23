import { withFonts } from "../scripts/fonts.mts";
import { readFileSync } from "node:fs";
import type { StorybookConfig } from "@storybook/html-vite";

export default {
  framework: "@storybook/html-vite",
  storySorts: [{
    includeNames: true,
    order: ["Overview",
      "Key Experiences", ["Onboarding", "GitHub", "Inbox", "Review", "Chat", "World"],
      "Experience Parts", "Global Components", ["Text", "Fonts", "Palette", "Buttons", "Scan Button", "Modal", "Signals"]],
  }],
  stories: ["../stories/**/*.stories.ts"],
  core: { disableTelemetry: true, builder: { name: "@storybook/builder-vite", options: { viteConfigPath: null } } },
  features: { sidebarOnboardingChecklist: false },
  staticDirs: [{ from: "../assets", to: "/brand" }],
  viteFinal(config) {
    // Storybook handles HTML itself. Serve the isolated dashboard entry through
    // its Vite server so that edits to the app are picked up during development.
    config.plugins!.push({
      name: "kosmos-dashboard",
      configureServer(server) {
        server.middlewares.use("/stories/index.html", (_req, res) => {
          res.setHeader("Content-Type", "text/html");
          res.end(withFonts(readFileSync("stories/index.html", "utf8"), "/src/renderer/"));
        });
      },
    });
    return config;
  },
} satisfies StorybookConfig;
