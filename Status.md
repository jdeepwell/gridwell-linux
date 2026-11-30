# Status — GridWell for Linux

Working log for handing over between sessions. Spec, architecture and decisions are in `Description.md`, working rules in `AGENTS.md`. Keep this file short: what is in progress, what is next, and dated decisions. Details of finished work belong in git history, not here.

## In progress

### Stage 8: release 1.0.1 for extensions.gnome.org (2026-11-30)

- 1.0.0 released on GitHub (one fresh public commit; the full local history is kept in the local-only branch `history`).
- Checked against the EGO review guidelines: compliant. Cleanup for 1.0.1: comments no longer refer to macOS files, Description.md or stages; unused `withoutGrid`/`serializeTriggerShortcut` removed; indicator comment fixed. No behaviour change.
- 1.0.1 released on GitHub with `scripts/release.sh 1.0.1 --github`.

**Next step:** the owner uploads `dist/gridwell-1.0.1.shell-extension.zip` on https://extensions.gnome.org/upload/ and adds `assets/screenshot.png` as the screenshot. Then wait for the review and handle any reviewer feedback.

## To do

- [ ] Untested on GNOME 49: tiled/fullscreen windows, a real second monitor, fractional scaling (`scripts/nested.sh --scale 1.5` covers part of it).
- [ ] Optional: ESLint with the GNOME Shell config (`eslint`/`node` not installed).
- [ ] Deferred (owner, 2026-11-28): older GNOME versions, X11 sessions, Xwayland clients.
- [ ] Open question: KDE Plasma (KWin script) support.
- [ ] Not blocking: one nested-shell segfault on 2026-11-30 with no GridWell activity in the log; not seen again. If it recurs, get a backtrace with gdb and debuginfo and retry with GridWell disabled.

## Done (decisions and milestones)

- **2026-11-30** 1.0.0 and 1.0.1 released on GitHub; 1.0.1 is the first EGO submission. Public repo starts from one fresh commit.
- **2026-11-30** Stage 8 decisions: 1.0.0, public GitHub repo, EGO + GitHub releases, onboarding notification, README emphasises resizing (GNOME already moves windows with Super+drag).
- **2026-11-30** Stages 4–7 passed in the nested shell and the real session. Settings menu raises an already open prefs window.
- **2026-11-30** Stage 7: edge shrink and bottom minimize. The bottom zone minimizes, it does not shrink (as on macOS).
- **2026-11-30** Stage 6: trigger fixed to Super; key trigger and mouse button trigger dropped (schema keys removed); `trigger-shortcut` kept as a hidden developer setting; disabled features show an **Enable** button.
- **2026-11-30** Stage 5: snapping. Window snap never pushes a window off the outer screen edges; one re-request when a window grows onto another monitor.
- **2026-11-30** Stage 4: per-monitor grid preferences; reset button dropped.
- **2026-11-29** Stages 1–3 done and tested in the real session. Keys during a drag reach no app (accepted).
- **2026-11-28** Stage 0: input works only with the catcher overlay + stage grab; hover loss while Super is held accepted; no `overlay-key` handling needed.
- **2026-11-28** GNOME 49 / Wayland only for now.
- **2026-11-27** Platform: GNOME Shell extension. Trigger Super, grid on the work area, GPL-2.0-or-later, UUID `gridwell@jdeepwell.github.io`.
