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

When GitHub CLI is installed, **Continue with GitHub CLI** uses its active github.com account. Kosmos reads the credential through [gh auth token](https://cli.github.com/manual/gh_auth_token) in the main process and saves only the CLI account identity. Each operation verifies the numeric account ID. If you switch accounts in Terminal, switch back and scan again. Disconnecting Kosmos leaves the CLI signed in.

If an existing browser connection misses organization PRs, open your username and choose **Use GitHub CLI** with the same account. Newly visible Inbox PRs follow that account’s review preference.

Without a usable CLI, sign in with GitHub and enter the device code to authorize **Kosmos Desktop**. The public OAuth client ID ships with the app. Each user signs in independently, including users upgrading from the GitHub App. To disconnect, click your username in the dock.

Kosmos searches open PRs assigned to you, requesting your review, or authored by you. Your own PRs appear once under **Mine**. The remaining PRs appear in **Inbox**. GitHub’s `repo` scope includes write access and is needed for private PRs. Organization OAuth policies and SSO can restrict results. Review history and posting receipts are scoped to your account, repository, PR and commit.

GitHub calls run in Electron's main process using user access tokens. On Linux, browser session persistence requires an available secure credential store. If one is unavailable, the login stays in memory until the process exits. Use **Disconnect GitHub** to clear the locally stored login.

## Reviewers and chat

After connecting GitHub, choose Codex or Claude Code, or continue with GitHub only. Kosmos remembers the choice per GitHub login. To switch or turn reviews off, click your username and open reviewer settings. Kosmos never switches providers automatically.

Kosmos checks the local CLI sign-in and required command options during setup, at launch for configured users, and before each review or chat request. These checks do not send PR content or guarantee that the service will accept a request. If a session expires, open **Check reviewer** from the PR or **Fix reviewer** from chat. Run `codex login` or `claude auth login` in Terminal and select **Check again**. Retry the request yourself. Chat restores a failed question while its dialog stays open.

Install the [Codex CLI](https://developers.openai.com/codex/cli/) or [Claude Code](https://code.claude.com/docs/en/setup). Kosmos checks the macOS ChatGPT and Codex bundles for Codex, then PATH and standard local installation folders. Set `KOSMOS_CODEX_PATH` or `KOSMOS_CLAUDE_PATH` to override the executable. Kosmos stores the selection, not provider credentials.

Claude Code runs in print mode with restricted settings, no built-in tools, no external MCP servers, and no session persistence. Kosmos passes the request over standard input. Chat displays the completed reply. Switching providers means the next chat request sends the saved review and recent chat to the newly selected provider.

Kosmos runs Codex App Server from a dedicated application data directory. It supplies review instructions directly and disables apps, plugins, shell tools and shell snapshots. Both providers run with macOS restrictions on personal folders. See [Mac encryption](MAC_ENCRYPTION.md).

Choosing a reviewer queues assignments and review requests one at a time after scanning. This includes private repos and uses the provider’s quota. Authored PRs stay manual. Existing manual selections stay manual until the user chooses Inbox review. Turning off reviews stops new dispatches. Work already sent can finish. Existing reviews are reused for the same account, repo, PR and commit.

Reviews and follow-up conversations are saved per PR commit. The app supplies the reviewed diff, findings, summary, drafts, and recent conversation to each follow-up turn. GitHub posting is an explicit button action and checks the current PR head. Comment publication is immediate after the click, so the artifact's polling-based Undo is absent. A network interruption during a write shows an uncertain result so it can be checked on GitHub before another attempt.

## Packaging

Run `npm test` to build and test. Use `npm run build:mac` on a Mac for a local ad-hoc universal DMG or `npm run build:linux` on Linux for the x64 AppImage and Debian package. Installers are written to `release/`.

The Release workflow checks main at 05:00 UTC and supports manual dispatch. It skips unchanged builds, uses the package version for the first release and bumps the previous patch version unless the package version is higher. It builds the Linux installers, signs the macOS app for Intel and Apple Silicon, notarizes it, checks both the app and its copy in the DMG and publishes all three installers with SHA256SUMS.

The repository must have its own Actions secrets for Apple signing. Store the base64 Developer ID Application PKCS#12 bundle in `MAC_CERT_P12` and its password in `MAC_CERT_PASSWORD`. Configure `APPLE_TEAM_ID`, `APPLE_ID` and a dedicated `APPLE_APP_SPECIFIC_PASSWORD` for notarization. The release workflow stops if signing or notarization fails. Keep all private signing material outside the repository.
