# Toolchain

The app needs only Xcode (iOS 26 SDK or later).
App Store Connect accepts only builds made with the iOS 27 SDK (Xcode 27) from April 2027, so `.xcode-version` and the runner image in both mobile workflows (`xcode-<major>`) move together.
There are no other tools to install.
The Android app is a separate native Kotlin app in `../android`; this folder is iOS only.

- Releases: `mise run release:ios` from `../` (see `../README.md#releases`).
  It sets the version (release date) and build number (commit count); do not edit `MARKETING_VERSION` or `CURRENT_PROJECT_VERSION` by hand.
- Model rules (sessions, requests, form state, formatting) get Swift Testing tests in `Tests/EnStorStarkModelTests`; write the failing test first.
  Run them with the `EnStorStarkModelTests` scheme (command in `README.md#tests`).
  Follow [the native TDD guide](../../docs/agents/mobile.md) for single-test runs, fixtures, and the `-only-testing` trap (a misspelled name runs 0 tests and still succeeds).

# Verifying the iOS app

The local server must run (`make dev` in the repository root).

- **Build and run:** XcodeBuildMCP `build_run_sim` (about 20 s).
  Defaults come from `../../.xcodebuildmcp/config.yaml`.
  Do not also build with your own `xcodebuild` arguments: each change of arguments starts the next build from the beginning.
- **Simulator:** "En Stor Stark (iPhone 18 Pro)".
  If it is missing, create it with the command in the config.
  Most other simulator names exist once per runtime, so they select the wrong device.
- **Read the screen:** XcodeBuildMCP `snapshot_ui` or `wait_for_ui`, or `scripts/axui` (one line per element, with the tap point in screen points).
- **Tap, type, swipe, long press:** use the `axe` CLI.
  XcodeBuildMCP `tap` uses AXe too.
  It maps tabs to `Tab`, but iOS 26 tabs are `RadioButton`, so it cannot tap tabs.
  Its other failed taps were possibly the input problem below, not a fault in XcodeBuildMCP.
  - `axe tap --label "Om" --element-type RadioButton --udid <id>`
  - `axe tap -x 201 -y 401 --udid <id>` (points from `axui`, not screenshot pixels)
  - `axe type "text" --udid <id>` (tap the field first)
  - `axe swipe --start-x 200 --start-y 700 --end-x 200 --end-y 150 --udid <id>`
  - `axe touch -x <x> -y <y> --down --up --delay 1.2 --udid <id>` (long press: hidden login on the version row in Om)
- **Known problem (not solved):** sometimes `axe` taps, swipes, and even `axe button home` report success but have no effect on any screen, also after a simulator reboot.
  The UI tree still reads correctly.
  The cause is in the simulator input or in AXe, not in XcodeBuildMCP.
  If this happens, ask the user to check the flow by hand.
- **Wizard identifiers:** controls in the review wizard have `wizard.*` accessibility identifiers (for example `wizard.next`, `wizard.rating.value.3`), so `axe tap --id` can find them.
- **Screenshots:** XcodeBuildMCP `screenshot`.
  Use it only to check the look; use the UI tree to check state.
- **Launch arguments:** see `README.md` (`-debugSignIn`, `-debugRoute`, …).
  Fresh-volume demo login: `test` / `test-dev-password`.
