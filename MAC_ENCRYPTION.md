# macOS encryption and permission prompts

A user who sees two password dialogs on first launch has to decide whether to trust software they have barely used. Design storage and test upgrades so the app can explain any prompt it causes.

## Identify the request

| What macOS displays | What to inspect |
| --- | --- |
| An app wants to use confidential information or access a named Safe Storage key | Check the service name, profile, signer and which process first created the item. Two dialogs naming the same item do not prove the app stores two secrets. |
| An app wants to access Documents, Desktop or Downloads | Check the working directory, file probes, shell startup, tool discovery and child processes. A remote PR review has no reason to read personal folders. |
| A CLI asks to unlock its own credentials | Identify the provider and the action that started it. Keep provider authorization separate from GitHub authorization. |

A screenshot identifies the request. It cannot identify the call stack or prove which build wrote the original item. Do not ask users to delete Keychain items, reset their login keychain, grant Full Disk Access or select Always Allow as a routine workaround. See [Apple’s guidance on file access](https://support.apple.com/guide/mac-help/control-access-to-files-and-folders-on-mac-mchld5a35146/mac).

## How collisions happen

[Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) protects application secrets with operating system storage. On macOS the [Electron 44.9.3 startup code](https://github.com/electron/electron/blob/v44.9.3/shell/browser/electron_browser_main_parts.cc#L651-L694) derives the Keychain account and service from the app name. The service ends in ` Safe Storage`. A separate SQLite file or `userData` folder alone does not isolate that service.

A development run and a signed release can therefore request the same item under different code identities. A new signature or access policy can trigger a prompt. Verify the actual signature and identity before diagnosing the cause. [Apple’s code signing guide](https://developer.apple.com/library/archive/technotes/tn2206/_index.html) explains how different macOS subsystems evaluate code identity.

## Rules for every Electron app

1. Pick a stable release bundle identifier, application name and Developer ID signing identity. Treat changes as storage migrations. Record them in release review.
2. Set the storage identity before Electron becomes ready. Isolate development, local packaged builds, automated profiles and signed releases. Keep UI branding separate where practical.
3. Use OS encryption for persistent grants. Keep decrypted credentials in the main process. Never log passwords, tokens, raw credential errors or provider output. If secure persistence fails, use memory for that session and explain when sign-in will be needed again.
4. Read a credential only when the stored account, client and storage identity match. Never retry a denied unlock in a loop. A failed decrypt is a recovery state. Never infer that all user data should be erased.
5. Use synthetic credentials for automated tests. Keep mock Keychains confined to disposable tests and skip persistent secret writes when mock encryption is active. A passing test with mock storage cannot establish that a signed upgrade is prompt-free.
6. Give subprocesses a dedicated working directory. Pass the review material over standard input. Avoid personal directories, shell startup and local skill discovery. Test actual access denial with temporary fixtures.

## Kosmos implementation

The macOS release workflow adds `kosmosChannel=release` during signed packaging. This selects a storage namespace. The marker is not a signature check. The workflow separately verifies Developer ID signatures and notarization.

| Launch | Electron name | Grant handling |
| --- | --- | --- |
| Signed release with normal profile | Kosmos Desktop | Keep the existing user data path and store encrypted grants under the dedicated service. |
| Development or local package | Kosmos Dev | Use a separate development profile and service. |
| Explicit temporary profile on macOS | Kosmos Test | Keep the GitHub grant in memory. |

Older builds used the shared Kosmos service. The new release skips unmarked Mac grants instead of attempting to unlock them. Users sign in once again. Reviews and preferences remain in the existing database. The old Keychain entry is left alone. Disconnect clears the local grant and identity. It does not revoke GitHub authorization remotely.

The grant is encrypted separately. The SQLite review cache can contain private descriptions, diffs, drafts and chat. Protect the user profile accordingly. Do not describe the entire database as encrypted.

## Release checklist

Use a disposable Mac account and synthetic data. Record app versions, macOS version, architecture, bundle ID, signer, service name and prompt timing. Keep secrets out of logs and screenshots.

- **Clean install.** Verify the signed app in the downloaded DMG, launch normally, sign in, quit and relaunch. Expect one restored session and no repeated permission requests.
- **Development first.** Run the development build, then the signed app. Confirm that they use different Keychain services and profiles. Repeat in reverse.
- **Upgrade.** Install the prior signed release, create a session and upgrade in place. Test the legacy transition separately from subsequent same-service upgrades. Confirm review history survives.
- **Denial.** Decline an unlock and check that the app remains usable, does not store plaintext and does not keep asking.
- **Folder isolation.** Deny personal-folder access. Exercise reviewer detection, an automatic review and a follow-up. Confirm that no workflow requires Documents, Desktop or Downloads.
- **CI.** Run `npm test` and the packaged launch test. Check both architectures in the signed universal binary. Also perform the normal-profile tests above on a real Mac before claiming an upgrade is prompt-free.
