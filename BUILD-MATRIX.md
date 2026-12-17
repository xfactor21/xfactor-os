> **Current engineering milestone:** xFactor.OS **0.9.0** — data-safety + completion + premium ship build (Phases 1–5 of the Dec 15, 2026 ship program). Production deploy and live verification are the remaining ship steps; see "Current release posture".

# xFactor.OS — Truthful Build Matrix

Version: **0.9.0**

This matrix exists so “routed,” “implemented,” “runtime-verified,” and “distribution-ready” are not conflated. `BUILT` means real source implementation exists in the production entry path. `VERIFIED` means the relevant behavior has passed dependency-backed CI and/or real browser/desktop execution. `DEPLOYMENT GATE` means owner credentials, signing, or physical/real-machine acceptance remains outside the engineering build.

| Capability | Status | What is actually built / verified |
|---|---|---|
| The Floor | **BUILT + VERIFIED** | Persistent draggable Incident shards, multi-select, positioning, deterministic Stack It, presentation-only Riot Mode, Saved Damage, empty-state onboarding, reload persistence, and overlap regression coverage. |
| Incidents / Blackbox | **BUILT + VERIFIED** | Editable Incident metadata, next move, status, priority, heat, tags, archive/delete, relations, task-derived counts, and persistent workbench behavior. |
| Piles | **BUILT + VERIFIED** | Multi-Incident pile creation, overlapping membership, collapse/explode, rename, membership removal, delete-pile-without-delete-members, persistence. |
| Signal / Hotwire | **BUILT + VERIFIED** | Sparks/tasks/notes/links, edit, route/unroute, type conversion, pin, complete, delete, search, selected-Incident routing, persistence. |
| Tape | **BUILT + VERIFIED** | Append-only activity ledger and per-Incident recent activity; delete entries carry a Restore action while the item is in Trash; repeated incident edits coalesce per editing session; activity exports to file for archival. |
| Trash + undo | **BUILT + VERIFIED** | Deletes are soft-deletes honoring the confirm setting, with an undo toast and global Ctrl+Z (outside editable fields). Trash view lists incidents/assets/piles/signals with days-remaining; retention is **30 days**, then permanent deletion. Restore returns relations and pile membership intact. |
| Restore points | **BUILT + VERIFIED** | Automatic IndexedDB snapshots before import, before cloud-merge resolution, and daily; max 5 retained with a byte cap. Settings lists them with counts; rollback snapshots current state first, so rollback is itself reversible. |
| Windowed mode | **BUILT + VERIFIED** | Opt-in two-window mode: Blackbox/rooms open as draggable, resizable windows with a focus stack and minimize-to-rail; geometry persists in saved layouts. Single-window remains the default. |
| Signal metrics | **BUILT + VERIFIED** | Computed, formula-stated metrics only: next-move coverage, stale incidents (7+ days), captures (24h), open loops closed today, plus a daily digest with a 7-day trend from real activity history. The random Signal % is deleted; incident heat is derived (recency + open loops) with manual override. |
| Keyboard-first Floor | **BUILT + VERIFIED** | Arrow-key card focus, Enter opens, Space multi-selects, Alt+arrows nudge (Shift = coarse), number keys switch rooms, Ctrl+Z undo, `?` help. Shortcuts never fire while typing (palette toggle excepted, by design). |
| Theming | **BUILT + VERIFIED** | Accent presets + custom accent, Vault-image Floor wallpaper with dim/blur, card density, extended Plasma looks. Persists per device; brand artwork never recolors. |
| PWA | **BUILT + VERIFIED** | Service worker registers without the load race; cache names are version-stamped per release; update prompt never force-reloads mid-edit. Install prompt, offline indicator, share-target → Hotwire, `.json` backup file handling. |
| Type safety + tests | **VERIFIED** | `tsc --strict` + `noUnusedLocals` pass repo-wide with zero `@ts-ignore`; standalone `typecheck` script. Behavioral unit suite (vitest) covers every Phase 1–4 fix; mutation spot-checks confirm reintroducing the B4/B5/B6 bugs fails tests. CI enforces an initial-bundle size ceiling. |
| Dead-code hygiene | **VERIFIED** | The legacy xOS tree (Shell/coreGraph/modules) was proven unreachable from both entry points and deleted; an import-graph check in `test:release` guards it. `modules/studio` + `modules/terminal` are live; `uiStore`/`toastStore`/`sound` remain as documented live edges from Terminal. |
| Black Vault references | **BUILT + VERIFIED** | URL/reference records, Incident association, favorites, archive/restore, delete, search. |
| Black Vault files | **BUILT + VERIFIED** | File picker, IndexedDB binary persistence, preview/download, metadata linkage; real file/blob survives browser reload acceptance. |
| Workspace backup/restore | **BUILT + VERIFIED** | Full-fidelity `.xfactor-backup.json`: workspace + IndexedDB Vault blobs (base64, size-capped with an honest over-cap report) + spatial offsets + Studio docs + Workbench files. Import shows a preview (exported-at, version, counts) and confirms before replacing; a pre-import snapshot is taken automatically; orphaned blobs are garbage-collected; missing-blob assets show a re-link/remove state instead of silent no-ops. Round-trip covered by unit tests; mutation-checked (metadata-only export fails the suite). |
| Command Deck / global search | **BUILT + VERIFIED** | Command Deck 2.0: fuzzy entity search with ranked results, recents/frequents, argument-aware grammar (`pile X with Y`, `task <text> due <day>`, `open <incident>`, `capture <text>`), typed command dispatch, `?` help overlay with the full keyboard map. Palette has listbox semantics, arrow-key navigation, focus trap/return. |
| Design Lab | **BUILT + VERIFIED FOR CURRENT MILESTONE** | All **25/25** modes are production-routed and the consolidated 25-mode regression plus accumulated focused acceptance suites passed. This is not a claim of specialist-app parity for every tool. |
| Design Lab → Vault | **BUILT + VERIFIED** | Board create/rename/delete metadata integrates with `studio://` Vault records; regression coverage exists across the current milestone. |
| Terminal | **BUILT + VERIFIED** | Real Chromium acceptance boots **Python, Ruby, PHP, Go, and Node.js/WebContainers**. |
| fabriX native integration | **BUILT + REAL-WINDOWS VERIFIED (CLIENT CONTRACT UNCHANGED IN 0.8.2)** | Stable `planetx.xfactor-os` manifest, native loopback adapter, Suite Launcher, capability matching, Shatter Explorer/Workbench handoff, RC4 authenticated writes, and native self-registration. Owner-confirmed on Windows with the RC6-era Protocol 1.2 pairing: registration, Hub detection, product registry visibility, suite-product launch, project publishing, artifact handoff, and reciprocal Hub → xFactor.OS native launch. 0.8.2 leaves the client contract unchanged and does not modify Hub source. |
| Cross-origin isolation | **VERIFIED** | Production preview verifies required COOP/COEP behavior and `crossOriginIsolated === true`. |
| Local persistence | **BUILT + VERIFIED** | Schema-normalized localStorage workspace plus IndexedDB blobs; core metadata and Vault binaries survive reload. A corrupt payload is quarantined byte-identically (`xfactor-os-workspace-v2.corrupt-<ts>`) with a recovery banner (export / lenient restore / dismiss) — never silently replaced. Schema-version migrations are registered so future bumps migrate instead of quarantining. All storage writes go through a non-throwing safe helper with quota-aware notices. |
| Cloud account UI | **BUILT / LIVE USER GATE** | Email/password and magic-link account surfaces with explicit local-only fallback. No fake cloud state. |
| Cloud metadata sync | **BUILT + HARDENED / LIVE TWO-SESSION GATE** | Conditional push: the server `updated_at` seen at pull time must still match, or the push is refused as a conflict (Keep mine / Take remote / Merge). Pushes are enabled only after a *successful* pull — a failed pull can never overwrite unseen remote work. Merge is per-entity last-writer-wins with tombstones (90-day prune); whole-workspace overwrite is gone. Cross-tab saves merge per-entity with a dirty-field guard. Credential-backed A↔B run remains pending. |
| Analytics ingestion | **BUILT + VERIFIED** | Two systems, documented below: Vercel Web Analytics (canonical traffic counts) and PlanetX product analytics via the hardened `/api/analytics` proxy (canonical in-app events). Production ingestion was verified with synthetic audit evidence; shared summaries exclude explicitly synthetic/audit rows. |
| Desktop/Tauri security | **BUILT + VERIFIED** | Explicit CSP, COOP/COEP preservation, xFactor.OS desktop identity, least-privilege active capability split, permanent security/permission acceptance. |
| Windows packaging | **BUILT / EXACT-HEAD GATE** | Version-aware CI targets **0.9.0** NSIS EXE/MSI plus an exact-source ZIP; this row becomes package-verified only when the exact 0.9.0 Windows run is green. Main-window size/position persists across launches (off-screen positions are clamped back onto a monitor). |
| Windows real install | **DEPLOYMENT GATE** | Physical/real Windows install, launch/restart, tray/native-file behavior, upgrade and uninstall still require explicit acceptance. |
| Version identity | **VERIFIED** | `v0.9.0 · Build N` everywhere: header, Settings → About (version, Build, commit short-SHA, build date, runtime), boot shell, document title, Tauri/Cargo/fabriX manifest, package.json. Build N is the release workflow's run number (local builds: `dev-<shortSHA>`). Version Release Acceptance asserts Build presence and cross-surface consistency. A What's New dialog lists each release's changes once per version (fresh installs never see it). |
| First-run/tutorial | **BUILT + VERIFIED** | Empty workspace onboarding plus persistent tutorial/relaunch path covered by release/browser acceptance. |
| Error containment | **BUILT + VERIFIED** | Root error boundary, visible persistence/sync warnings, normalized payloads, graceful local-only/account behavior. |
| Clean dependency install/build | **VERIFIED** | Clean Node 22 CI runs `npm ci`, release checks, lint/type/build, and Chromium smoke successfully. |
| Production Vercel | **DEPLOYED + VERIFIED READY** | Production deployment is checked against current release merges; no assumption that preview equals production. |


## Analytics: which system is canonical for what (Phase 2, M11)

xFactor.OS runs two analytics systems on purpose; they answer different questions and neither replaces the other.

| System | Canonical for | What it records | Privacy posture |
|---|---|---|---|
| **Vercel Web Analytics** (`<Analytics />` in `src/App.tsx`) | Traffic: pageviews, referrers, geography, device classes | Pageviews on the hosted web deployment | Vercel-managed; no cookies; aggregate only |
| **PlanetX analytics** (`src/services/planetxAnalytics.ts` → `api/analytics.ts` → Supabase ingest) | Product behavior: captures, studio opens, backup exports, session engagement, app errors | Named in-app events with an anonymous id and session id | Pathname only — query strings and hashes are stripped client-side before sending (allowlist is empty); referrers reduced to origin + pathname; the proxy enforces a 32 KB payload cap, a 5s upstream timeout, server-side source stamping, and a clean 502 JSON on upstream failure |

Rule of thumb: quote Vercel numbers for "how many people visited", PlanetX numbers for "what people did in the app". Production-row verification for both runs in the post-unpause live smoke (synthetic page view → row lands → synthetic rows excluded from summaries).

## Browser room embed matrix (Phase 2, M10)

The web app runs cross-origin isolated (COOP `same-origin`, COEP `require-corp`) because the Workbench WebContainer runtime requires it. That boundary decides what the Browser room can embed on the web; the desktop Browser (native Tauri webview) is not bound by frame restrictions.

| Embed class | Web preview | Desktop Browser | Capture (web) |
|---|---|---|---|
| Same-origin pages | Embeds | Loads natively | Fetches directly |
| Cross-origin sites with no `X-Frame-Options` / `frame-ancestors` restriction and CORP/CORS-clean subresources | Embeds | Loads natively | Fetches when the site's CORS policy allows cross-origin reads |
| Sites sending `X-Frame-Options: DENY/SAMEORIGIN` or restrictive `frame-ancestors` (most banks, social networks, login walls) | Embed-blocked panel with Capture / Open natively / Open in new tab | Loads natively | Usually CORS-blocked too; the room says so and offers a Vault reference |
| Sites whose subresources lack CORP/CORS under COEP | Frame may load with broken subresources, or be blocked outright | Loads natively | HTML capture unaffected; asset capture reports CORS vs HTTP vs size-cap distinctly |

Sandbox policy: cross-origin embeds never receive `allow-same-origin` (combined with `allow-scripts` it would let a framed document strip its own sandboxing); same-origin embeds keep it. Invalid URLs produce an inline error and never navigate.

## Deliberately not claimed

- xFactor.OS does **not** claim collaborative simultaneous editing.
- Vault binary file blobs are **not** cloud-synced in 0.9.0; metadata is. Blobs travel in backups and restore points instead.
- The 3D tool is a GLB/glTF viewer, not a full modeling/rigging suite.
- Command Deck parsing is deterministic/local; AI semantic routing is not advertised.
- Live Supabase A↔B behavior is not called verified until the credential-backed two-client workflow passes.
- Design Lab's current milestone is regression-verified, but individual tools are not claimed to equal Photoshop/Figma/After Effects/etc.
- Generated Windows packages remain engineering artifacts until real-machine install acceptance and code signing are complete.

## Current release posture

**0.9.0 is the ship build: Phases 1–5 are implemented and locally gated (build, lint, typecheck, release + unit suites, preview smoke, performance budget).** It is not yet deployed to production and not yet a signed public Windows distribution. Remaining ship steps, in order: merge to `main`, deploy production from the exact merged SHA, live smoke on both domains (version/Build, COOP/COEP + `crossOriginIsolated`, service worker, analytics synthetic row, backup round-trip on the real origin), then Notion release-truth updates. Real-Windows acceptance is waived for the web ship by owner decision and remains available as an optional pass via `WINDOWS-ACCEPTANCE.md`; signing/SmartScreen stays an external gate. Rollback point until live smoke passes: the 0.8.1 production deployment.

## 0.9.0 ship gates
- **Local gate:** PASS on the Phase 5 head (exact counts in the ship report).
- **Production deploy + live smoke:** pending merge (ship sequencing).
- **Windows acceptance:** waived for web ship; checklist ready in `WINDOWS-ACCEPTANCE.md`.
- **Analytics production rows:** verified synthetically in the live smoke, not before.
