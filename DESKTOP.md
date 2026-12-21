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

Register a GitHub App with device flow enabled. Request read access to repository contents, checks, commit statuses and issues, and read/write access to pull requests. Install it for the repository you want to review. Set `KOSMOS_GITHUB_REPO` to its `owner/name` and `KOSMOS_GITHUB_CLIENT_ID` to the GitHub App’s public client ID before running the dev or build command. You can also put these values in a local `.env` file. Set `KOSMOS_GITHUB_IGNORED_APPROVER` to a GitHub login if that account's approval should leave assigned PRs in the queue. The build embeds the public ID and never needs the client secret. Click **Sign in with GitHub**, then paste the device code in the browser.

GitHub calls run in Electron's main process using user access tokens. On Linux, session persistence requires an available secure credential store. If one is unavailable, the login stays in memory until the process exits. Use **Disconnect GitHub** to clear the locally stored login.

## Codex and review chat

Install and sign in to the Codex CLI. Kosmos finds it on PATH or uses the bundled CLI from the macOS ChatGPT installation when present. Set `KOSMOS_CODEX_PATH` to choose a different executable. If the agent cannot connect, the PR card shows the error and the next scan retries.

Kosmos runs the Codex App Server locally. It invokes enabled matching skills reported by the server (`code-review`, `dumbdown`, and `socratic-review`). For installations without those skills, it uses the review and drafting behavior from the runbook as its prompt. The original Claude-specific orchestration and artifact DB instructions do not travel to the app.

Reviews and follow-up conversations are saved per PR commit. The app supplies the reviewed diff, findings, summary, drafts, and recent conversation to each follow-up turn. GitHub posting is an explicit button action and checks the current PR head. Comment publication is immediate after the click, so the artifact's polling-based Undo is absent. A network interruption during a write shows an uncertain result so it can be checked on GitHub before another attempt.

## Packaging

Run `npm run package:mac` on macOS or `npm run package:linux` on Linux. These target a DMG and AppImage/deb respectively. The minimum end-to-end check is to open the packaged window, compare the city and orbit ride to the artifact, connect GitHub, review a PR, ask a follow-up, then close the window and confirm Scan Now still works from the tray.
