# RepoRadar

RepoRadar brings GitHub review requests, failing workflows, deployment approvals and mentions into one ranked queue on macOS. The application is written in TypeScript and TSX and runs directly on [Native Shell (NSH)](https://nsh.dev/docs/macos/).

The toolbar and menu bar panel use the system Liquid Glass material on macOS 26 and later, with a blur fallback on earlier systems.

## Using RepoRadar

- **Now** ranks items across repositories. A review request and its related notification share one entry. Use Done, Snooze or the four-second Undo window to manage your queue.
- **Inbox** shows notification threads, conversations and persistent reply drafts. Group by repository or time, filter mentions, and mark threads read, done or muted.
- **Pull Requests** shows requests for review, your own PRs and mentions. Inspect checks, reviewers and diffs, mark files viewed, submit reviews, update branches and merge.
- **Actions** groups workflow runs by status. Inspect job dependencies, expand matrices, open or search logs in a separate window, retry jobs and approve pending deployments.
- Pin repositories in the sidebar or exclude repositories and owners. Use the menu bar to see running jobs and queue counts when the main window is closed. Clicking a system notification opens its item in RepoRadar.
- Open Settings to manage your GitHub account, refresh cadence, notifications, fonts and update preferences.

## Install and sign in

Download the macOS DMG from [GitHub Releases](https://github.com/passion729/RepoRadar/releases) and drag RepoRadar to Applications. For releases distributed without notarization, macOS offers **Open Anyway** under **System Settings → Privacy & Security** after the first launch attempt.

Under **Settings → Account**, use your active GitHub CLI account, sign in through GitHub's device flow, or paste a personal access token. Device sign-in requests the `repo`, `notifications` and `read:org` scopes. Device-flow and pasted tokens use macOS Keychain. CLI sign-in uses your local `gh` installation. On first launch the app imports supported settings from previous releases, including pinned repositories, snoozes and reply drafts.

## Build and test

On a Mac with Command Line Tools installed, run:

```sh
./test.sh
./build.sh
open RepoRadar.app
```

The scripts use NSH 0.7.2 and its prebuilt macOS runtime. They can download and checksum-verify the official distribution for the current Mac. Build output is a standalone app. Use `./script/build_and_run.sh` to rebuild and launch this checkout, or `./script/nsh check app` for a type check. Set `SIGN_IDENTITY` to a local code-signing identity, or `SIGN_IDENTITY=-` to use ad hoc signing.

## Shortcuts

| Shortcut | Action |
|---|---|
| ⌘1 – ⌘4 | Now, Inbox, Pull Requests, Actions |
| ⌘K / ⌘F | Search or jump using words, `repo:`, `author:`, `reason:` and `#123` |
| ⌥⌘I | Toggle the running jobs and repository health inspector |
| ⌘R / ⌘Z | Refresh / undo a queued action |
| ⌘0 / ⌘, | Open the dashboard / settings |
| ⌘O / ⇧⌘C | Open on GitHub / copy link |
| ⇧⌘U / ⌃⌘A | Mark read / done |
| ⇧⌘R / ⌥⌘R / ⌘. | Re-run failed jobs / re-run all / cancel run |
| ⌘↵ | Submit the current reply or review |

## Source layout

The desktop entry is `app/App.tsx`. It owns the dashboard, settings, log windows, menus and tray. `Workspace.tsx`, `Pull.tsx`, `Run.tsx`, `Conversation.tsx` and `Settings.tsx` implement the screens. `store.ts` handles polling and undo. `domain.ts` and `workflow.ts` model the queue, runs and logs. `services.ts` talks to GitHub. `macOS.ts` uses NSH's process API for Keychain, GitHub CLI, system fonts and legacy preferences. The app manifest in `app/nsh.json` declares the network and system capabilities.

## Releasing

From a clean checkout synced with `origin/main`, the maintainer runs `./release.sh <version>` on a Mac with the signing certificate, GitHub CLI and Infisical access. The script tests and signs the app, then publishes the DMG, platform archive and NSH update manifest together. It also signs the legacy Sparkle feed with `SPARKLE_ED_PRIVATE_KEY` so existing installations can find the migration release. Sparkle's release helper is used only during publishing.

The static landing page in `site/` reads the version and DMG from `appcast.xml`. Run `pnpm install` and `pnpm build` inside `site/` to generate `site/out/`.
