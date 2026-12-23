# Friction

A reviewer opens Kosmos with twelve pull requests waiting. They choose Codex, then open twelve cards and press **Review with Codex** twelve times. The last eleven clicks teach the app nothing. Tomorrow the same work starts again.

**Ask once for a decision that holds over time. Ask again when the consequences change.**

This is a design standard for Kosmos. The examples below describe the intended experience and the checks we should run before shipping it.

## General rules

1. **Count decisions across a week.** A single extra click can look harmless in a demo. Follow a returning user through a full queue. Count how often they repeat a choice, hunt for a control, wait without feedback, or switch apps to finish a task. The [UK Government Digital Service design principles](https://www.gov.uk/guidance/government-design-principles) put the work of simplifying a complex service on its designers.
2. **Start independent work immediately.** Once a user connects GitHub, fetch the inbox. A decision about a reviewer can happen in parallel. If the user skips that decision, the inbox still works.
3. **Tell the truth about state.** Loading, empty, partial and failed mean different things. Never claim there is nothing to do while a request is unresolved. Keep usable results visible during refresh. [Jakob Nielsen’s usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/) connect timely feedback with user control and recovery.
4. **Remember choices at the right scope.** Keep preferences per account. Show the current choice where it matters. Make it easy to pause, switch or turn off automation. Explain what happens to queued and in-flight work.
5. **Keep meaningful stops.** Sending private code to a provider, spending a limited quota and speaking publicly as a user carry different consequences. Explain the data, destination and scope before enabling automatic work. Leave posting and approval to the user. [Google PAIR’s feedback and control worksheet](https://pair.withgoogle.com/worksheet/feedback-control.pdf) helps identify where people need control.
6. **Make recovery shorter than starting over.** If a provider session expires, pause affected work, keep the queue and point to one repair action. Preserve a drafted comment or question. Never silently fall back to another provider.
7. **Test what people download.** A missing font, repeated Keychain dialog or blank screen can undo a carefully designed flow. Start with the release artifact, a clean profile and no developer assets. Repeat after an upgrade.

## Why onboarding matters

Onboarding is when people decide whether the app is useful and whether they trust it to act for them. A password prompt before any explanation spends trust. An empty inbox during a scan teaches people that the app missed their work. A hidden provider choice makes a core feature look unavailable.

[Apple’s onboarding guidance](https://developer.apple.com/design/human-interface-guidelines/onboarding) favors brief, optional learning through use. [Saleema Amershi and colleagues’ human-AI interaction guidelines](https://www.microsoft.com/en-us/research/project/guidelines-for-human-ai-interaction/) emphasize setting expectations and giving people control as the system works over time.

For Kosmos, the first useful result is a trustworthy answer to “What needs my attention?” The first review should already be in progress if the user opted into automatic review.

| Moment | What the user should experience |
| --- | --- |
| Open | One clear GitHub sign-in action. No unrelated credential requests. |
| Finish GitHub authorization | Scanning starts immediately. An empty active tab says **Scan in progress**. |
| Choose a reviewer | Offer Codex, Claude Code and GitHub only. Explain which PRs will be sent, what leaves the device and that usage may count toward provider limits. Let people keep scanning without choosing AI. |
| Return tomorrow | Restore the account preference. Queue newly eligible work once per commit. Show progress and keep completed results readable. |
| Change course | Switch or pause from the account menu. Stop dispatching queued work to the previous provider. Explain that data already sent cannot be recalled. |
| Publish | Let the user inspect and edit the exact comment or choose approval on the current commit. Never publish automatically. |

## Decide what can run automatically

A scan uses the GitHub access the user just granted. A review shares additional information. Give that decision its own clear wording, for example **Automatically review my inbox with Claude Code**. Explain that this covers eligible assignments and review requests across accessible repositories, including private ones. Offer manual review for people who want narrower control. Keep a user’s own authored changes out of automatic review unless they explicitly include them.

Deduplicate by account, repository, PR and head commit. If ten cards share one provider error, show one repair path. A background retry must never duplicate a public action.

## How to evaluate a change

Walk through a fresh install, a busy return visit and a failure. Record time to the first useful result, repeated decisions per session, unexpected permission prompts and recovery steps. Use synthetic data for tests. Avoid collecting private PR content for UX measurement.

- With zero results, can the user distinguish a running scan from a completed scan, a failure and limited access?
- With twelve eligible PRs and automatic review enabled, how many individual start clicks are required? The target is zero.
- On a second scan of the same commits, how many duplicate provider requests occur? The target is zero.
- Can someone tell which provider receives their code, stop future sends and continue with GitHub alone?
- After a failed send, can they determine whether GitHub received it before trying again?
- Can a keyboard user complete the flow with reduced motion, bundled fonts and a small window?

If removing a step makes the consequences harder to predict, improve the explanation or the scope of the choice. If a step just asks people to repeat themselves, remove it.
