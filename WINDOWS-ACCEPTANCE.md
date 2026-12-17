# xFactor.OS 0.9.0 — Windows Acceptance Checklist

For Chris's optional real-Windows pass. Windows testing is waived for
the 0.9.0 web ship (owner decision, Dec 15, 2026); this checklist is
the pass to run when a Windows machine is in hand. It covers the
original 0.8.2 acceptance scope plus everything Phases 1–5 changed.

**Artifact:** the NSIS EXE or MSI from the Windows release workflow run
for the 0.9.0 release commit (the run number is the Build number —
check it matches Settings → About → Build after install).

Record each item PASS / FAIL / N-A with a note. A FAIL on any
**[gate]** item blocks calling the Windows build accepted; other FAILs
become fix-forward issues.

## Install + first launch

- [ ] **[gate]** Installer runs without SmartScreen hard-block (unsigned build: "More info → Run anyway" is expected until signing lands; note the exact prompt).
- [ ] **[gate]** App launches to the branded boot shell (mask art, `v0.9.0 · BUILD N`), then the Floor — no black window, no hang.
- [ ] Cold start feels immediate; warm start (relaunch) is faster. Note rough seconds for each.
- [ ] Header shows `v0.9.0 · Build N`; Settings → About shows the same version/Build, a commit SHA, build date, and Runtime = Desktop app.
- [ ] Fresh profile: no What's New dialog on first launch. (Upgrade path: install over a 0.8.x profile with an existing workspace → What's New appears once, dismisses, never returns.)

## Window + tray behavior

- [ ] **[gate]** Resize and move the window, quit fully (tray → Quit), relaunch: size and position are restored.
- [ ] Maximize, quit, relaunch: window returns maximized. Un-maximize returns to the pre-maximize size.
- [ ] Move the window to a second monitor (if available), quit, unplug/disable that monitor, relaunch: window reappears on the remaining monitor, not off-screen.
- [ ] Close button hides to tray (app keeps running); tray menu Show / Hotwire Capture / Quit all work; tray icon tooltip reads correctly.
- [ ] Hotwire Capture widget opens, captures text into Signal, and refocuses instead of duplicating on second invoke.
- [ ] Single-instance check: launch the app again while it is running. **Known state:** no single-instance plugin is bundled, so a second process may start — record what actually happens; if two instances run, note it as a fix-forward item (tray + data safety make this low-risk but untidy).
- [ ] Minimum window size (900×600): shrink to minimum and confirm the topbar, rail, and Floor remain usable; note any cramped/overlapping chrome.

## Core flows (data safety first)

- [ ] **[gate]** Create an incident, edit its Blackbox fields, drag it on the Floor; quit and relaunch: everything persists.
- [ ] **[gate]** Export a backup (Tape room), add a Vault file first; wipe the profile (or use a second machine/profile), import: preview counts match, Vault file opens, Floor positions restored.
- [ ] Delete an incident → undo toast restores it; delete again → Trash shows it with days-remaining → Restore from Trash and (separately) from its Tape entry.
- [ ] Settings → Restore points: create one, make edits, roll back; workspace matches the snapshot and a pre-rollback snapshot exists.
- [ ] Corrupt-workspace drill (optional, test profile only): truncate the workspace in storage, relaunch → recovery banner offers export/restore; quarantined data exports intact.
- [ ] Cloud sync (only if a test account is available): sign in on two machines, edit both offline, reconnect → conflict prompt appears; no silent overwrite either way.

## Spatial + premium

- [ ] Normal → Plasma → Matter → Normal switching repeatedly: no mega-blob, no stuck transitions, drag/stretch/fuse/separate/bundle behavior persists across reload.
- [ ] Windowed mode: open Blackbox window over Floor, drag/resize/minimize/restore; reload restores layout; Plasma recast with a window open does not strand it.
- [ ] Workbench: open, run code in the Terminal (Node/Python), confirm the Workbench window does not fuse into spatial bundles; sandbox files persist across relaunch.
- [ ] Design Lab: open several tools (Draw, Model Viewer, PDF Markup) — each loads on demand; draw something, leave with unsaved work → Save/Discard/Stay prompt; drafts autosave.
- [ ] Keyboard loop without the mouse: Floor arrows → Space select two → pile → Enter opens → add task → back to Floor. Ctrl+Z restores a delete; Ctrl+K palette arrows/Enter/Escape behave; `?` opens help.
- [ ] Signal room numbers match the workspace by hand (coverage %, stale list, captures 24h); digest shows the honest empty state on a fresh profile.
- [ ] Theme: switch accent + wallpaper + density; reload persists; brand artwork unchanged.

## Files / Browser / fabriX (desktop surfaces)

- [ ] Files room shows the native explorer on desktop (not the web capability card); open a real folder; no destructive affordances misfire.
- [ ] Browser room: load a normal site natively; an embed-blocked site (e.g. a bank) loads in the native surface; capture a page to the Vault.
- [ ] fabriX room: Hub detection, product registry, launch a suite product, publish a project + artifact (Protocol 1.2 pairing, unchanged in 0.9.0).

## Upgrade + uninstall

- [ ] Install 0.9.0 over an existing 0.8.x install: workspace, Vault files, and settings survive; version identity updates everywhere.
- [ ] Uninstall removes the app; note what user data remains (expected: app config/data dirs remain unless manually deleted — record paths).

## Sign-off

- Tester / date / Windows version / machine:
- Build tested (from About):
- Gate failures:
- Verdict: ACCEPT / ACCEPT WITH FIX-FORWARDS / REJECT
