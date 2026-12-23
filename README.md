# Kosmos

Kosmos is an Electron app for reviewing GitHub pull requests. It shows assignments, review requests and authored PRs, summarizes changes with the Codex CLI, and lets you review and edit draft comments before posting them. A Three.js camera ride travels from a glass city into orbit behind the dashboard.

## Install

Download the universal macOS DMG, Linux x64 AppImage or Debian package from [Releases](https://github.com/rizese/kosmos/releases). Sign in with GitHub and enter the device code. **Inbox** shows open assignments and review requests across repositories. **Mine** shows your open PRs, including any you assigned to yourself.

GitHub OAuth’s `repo` scope includes read and write access to private repositories. Organization policies and SSO can limit access. No repository selection or GitHub App installation is required.

To request a review, install and sign in to the Codex CLI and choose **Review with Codex** on a PR. This sends its description and diff to Codex. Comments and approvals require separate clicks.

## Run locally

With Node.js 22.12 or newer installed, run:

```sh
npm install
npm run dev
```

See [DESKTOP.md](DESKTOP.md) for GitHub OAuth, Codex review, and macOS or Linux packaging. See [CAMERA.md](CAMERA.md) and [CITY.md](CITY.md) for notes on the 3D scene.

## Explore the interface

After `npm install`, run `npm run storybook` and open [Overview](http://127.0.0.1:6006/?path=/story/overview--overview). Follow the review flow under **Key Experiences**, inspect individual steps under **Experience Parts**, or compare shared dialogs and status indicators under **Global Components**.

Start with [Welcome](http://127.0.0.1:6006/?path=/story/key-experiences-onboarding--welcome) under Key Experiences → Onboarding. Select **Sign in with GitHub**, then **Simulate GitHub approval**. After the first scan, expand a PR and choose **Review with Codex**. Disconnect from the account menu to start over.

Find Text, Fonts, Palette and Buttons under **Global Components**. For the 02.10ital preview, place the local font at `src/renderer/02.10ita.ttf` before starting the server. Planet Kosmos is used only for the outlined wordmark in `assets/kosmos.svg`. The logo needs no installed font.

Run `npm run preview:web` for the [standalone dashboard](http://127.0.0.1:6007/). Both previews use the real renderer with an in-memory desktop bridge. Scans, comments, approvals and chat use sample data. Reload to reset. No GitHub or Codex setup is needed.

Run `npm run build-storybook` to generate `storybook-static/` for static hosting. Then run `node scripts/test-preview.mjs` to test sign-in, review, chat, Mine and disconnect in an isolated Electron profile. Add scenarios in `stories/desktop.ts` and expose them with `story(scene)` in the corresponding stories file.

## License and credits

The project code is MIT licensed. The dolphin comes from the [Quaternius Animated Fish Pack](https://quaternius.com/packs/animatedfish.html) (CC0). The spacecraft models come from [NASA 3D Resources](https://science.nasa.gov/3d-resources/) and are subject to the [NASA media usage guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/).
