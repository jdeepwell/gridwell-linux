# Status — GridWell for Linux

Working log for handing over between sessions. Spec, architecture and decisions are in `Description.md`, working rules in `AGENTS.md`. Keep this file short: what is in progress, what is next, and dated decisions. Details of finished work belong in git history, not here.

## In progress

### Stage 8: EGO review of 1.0.1 (2026-11-30)

- 1.0.0 and 1.0.1 released on GitHub (one fresh public commit; the full local history is kept in the local-only branch `history`).
- 1.0.1 (cleanup for the EGO review guidelines, clean Shexli run, no behaviour change) uploaded to extensions.gnome.org by the owner on 2026-11-30.

**Next step:** wait for the EGO review and handle reviewer feedback (fix, bump to 1.0.2 with `scripts/release.sh`, re-upload). Once approved, add the EGO link to `README.md`.

## To do

- [ ] Untested on GNOME 49: tiled/fullscreen windows, a real second monitor, fractional scaling (`scripts/nested.sh --scale 1.5` covers part of it).
- [ ] Optional: ESLint with the GNOME Shell config (`eslint`/`node` not installed).
- [ ] Deferred (owner, 2026-11-28): older GNOME versions, X11 sessions, Xwayland clients.
- [ ] Open question: KDE Plasma (KWin script) support.
- [ ] Optional: README tip for remapping Caps Lock to Super (`xkb-options ['caps:super']`, GNOME Tweaks → Additional Layout Options; needs a logout/login on GNOME 49). Owner confirmed it works as GridWell trigger.
- [ ] Not blocking: one nested-shell segfault on 2026-11-30 with no GridWell activity in the log; not seen again. If it recurs, get a backtrace with gdb and debuginfo and retry with GridWell disabled.

## Done (decisions and milestones)

- **2026-11-30** 1.0.0 and 1.0.1 released on GitHub; 1.0.1 uploaded to EGO (review pending). Public repo starts from one fresh commit.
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
