# Kosmos desktop

Kosmos runs the existing PR dashboard and camera ride in Electron, with a TypeScript renderer and plain Three.js. The app process maintains the queue, SQLite data, and GitHub session while the window is closed. Quit from the tray or application menu to stop scans.

## Run from source

Install Node.js 22.12 or newer, then run:

```sh
npm install
npm run dev
```

The development launcher starts the local Vite server and opens Electron with a separate **Kosmos Dev** data directory. Renderer changes reload automatically, and main or preload edits rebuild and restart the dev app. Run `npm start` for a one-off production build in Electron.

The build uses Three.js r160. This is the locally available version used for the port. The desktop build bundles the renderer and assets.

## GitHub sign-in

Sign in with GitHub and enter the device code on GitHub. Select **Manage GitHub access** to install [Kosmos-Review](https://github.com/apps/kosmos-review) on the repositories you choose. Return to Kosmos, click **Refresh**, and open a repository. Click the repository name in the dock to switch or disconnect.

The desktop build includes the public device-flow client ID. Each user authorizes their own account. The repository list comes from their active GitHub App installations. Kosmos remembers one selected repository per user and checks access again at launch. Review history, pending actions and queues are scoped to the repository and user.

GitHub calls run in Electron's main process using user access tokens. On Linux, session persistence requires an available secure credential store. If one is unavailable, the login stays in memory until the process exits. Use **Disconnect GitHub** to clear the locally stored login.

## Codex and review chat

Install and sign in to the Codex CLI. Kosmos finds it on PATH or uses the bundled CLI from the macOS ChatGPT installation when present. Set `KOSMOS_CODEX_PATH` to choose a different executable. If the agent cannot connect, the PR card shows the error and the next scan retries.

Kosmos runs the Codex App Server locally. It invokes enabled matching skills reported by the server (`code-review`, `dumbdown`, and `socratic-review`). For installations without those skills, it uses the review and drafting behavior from the runbook as its prompt. The original Claude-specific orchestration and artifact DB instructions do not travel to the app.

Reviews and follow-up conversations are saved per PR commit. The app supplies the reviewed diff, findings, summary, drafts, and recent conversation to each follow-up turn. GitHub posting is an explicit button action and checks the current PR head. Comment publication is immediate after the click, so the artifact's polling-based Undo is absent. A network interruption during a write shows an uncertain result so it can be checked on GitHub before another attempt.

## Packaging

Run `npm test` to build and test. Use `npm run build:mac` on a Mac for a local ad-hoc universal DMG or `npm run build:linux` on Linux for the x64 AppImage and Debian package. Installers are written to `release/`.

The Release workflow checks main at 05:00 UTC and supports manual dispatch. It skips unchanged builds, uses the package version for the first release and bumps the previous patch version unless the package version is higher. It builds the Linux installers, signs the macOS app for Intel and Apple Silicon, notarizes it, checks both the app and its copy in the DMG and publishes all three installers with SHA256SUMS.

The repository must have its own Actions secrets for Apple signing. Store the base64 Developer ID Application PKCS#12 bundle in `MAC_CERT_P12` and its password in `MAC_CERT_PASSWORD`. Configure `APPLE_TEAM_ID`, `APPLE_ID` and a dedicated `APPLE_APP_SPECIFIC_PASSWORD` for notarization. The release workflow stops if signing or notarization fails. Keep all private signing material outside the repository.
