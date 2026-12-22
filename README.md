# Kosmos

Kosmos is an Electron app for reviewing GitHub pull requests. It shows assigned and authored PRs, summarizes changes with the Codex CLI, and lets you review and edit draft comments before posting them. A Three.js camera ride travels from a glass city into orbit behind the dashboard.

## Install

Download the universal macOS DMG, Linux x64 AppImage or Debian package from [Releases](https://github.com/rizese/kosmos/releases). Sign in to GitHub, install Kosmos-Review on the repositories you choose, then refresh and open a repository. Use the repository button to switch.

Automated reviews send pull request content to Codex through the locally installed Codex CLI. Install and sign in to Codex before opening a repository. Comments and approvals require your action.

## Run locally

With Node.js 22.12 or newer installed, run:

```sh
npm install
npm run dev
```

See [DESKTOP.md](DESKTOP.md) for GitHub App setup, Codex review, and macOS or Linux packaging. See [CAMERA.md](CAMERA.md) and [CITY.md](CITY.md) for notes on the 3D scene.

## License and credits

The project code is MIT licensed. The dolphin comes from the [Quaternius Animated Fish Pack](https://quaternius.com/packs/animatedfish.html) (CC0). The spacecraft models come from [NASA 3D Resources](https://science.nasa.gov/3d-resources/) and are subject to the [NASA media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/).
