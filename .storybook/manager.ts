import { addons } from "storybook/manager-api";
import { create } from "storybook/theming";

addons.setConfig({
  layoutCustomisations: {
    showPanel: (state, visible) => state.storyId?.match(/^(overview--|global-components--|key-experiences-onboarding--)/) ? false : visible,
  },
  theme: create({
    base: "light", brandTitle: "Kosmos", brandImage: "./brand/icon.png",
    brandUrl: "./", brandTarget: "_self", colorPrimary: "#0562cc", colorSecondary: "#007ca3",
    appBg: "#eff8ff", textColor: "#0f9a7a",
  }),
  sidebar: { collapsedRoots: ["global-components"] },
});
