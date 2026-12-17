> **Current engineering milestone:** xFactor.OS **0.9.0** — data-safety + completion + premium ship build. See `BUILD-MATRIX.md` for release posture and `WINDOWS-ACCEPTANCE.md` for the optional real-Windows pass.

# xFactor.OS

**The studio after an explosion — except every piece knows exactly where it belongs.**

xFactor.OS is a local-first controlled-chaos operating workspace for builders, creators, developers, and people whose real work refuses to fit inside a tidy dashboard.

## What 0.9.0 contains

0.9.0 is the data-safety + premium ship build. Cloud sync can no longer silently overwrite newer work (conditional push + conflict prompt + per-entity merge), a corrupt workspace is quarantined with a recovery path instead of wiped, and backups are full-fidelity (Vault files, spatial layout, Studio docs, Workbench files) with an import preview and automatic pre-import snapshots. Deletes are undoable (Trash, 30-day retention, Ctrl+Z), restore points snapshot automatically, and Signal shows computed metrics with stated formulas instead of a decorative percentage. On top of that foundation: windowed multi-room mode, Command Deck 2.0 (fuzzy search, recents, `task <text> due <day>` grammar), a keyboard-first Floor, theming, a real Signal digest, and PWA install/share-target support. Every surface identifies the exact build (`v0.9.0 · Build N`, Settings → About), and a What's New dialog explains each release once.

## What the 0.8.2 test candidate contained

The product entry path includes the verified 0.7 controlled-chaos core: persistent spatial Floor, editable Incidents, overlapping Piles, Signal/Hotwire, Blackbox, Tape, Black Vault, backup/restore, Command Deck, optional Supabase metadata sync, the 25-tool Design Lab, multi-runtime Terminal, Spatial Organizer, Project Cockpit/Workbench, scoped Files, bounded Browser, and Settings. **0.8.2 keeps the verified native fabriX client contract unchanged and focuses on desktop quality:** immediate branded boot feedback, post-paint/idle startup staging, lazy heavy rooms, idle-only WebGL prewarm, and direct Plasma↔Matter recast. The existing native bridge remains intact: a stable `planetx.xfactor-os` manifest, loopback Hub health/product registry, Suite Launcher, capability matching, authenticated project/artifact handoff, Shatter Explorer actions, Workbench publishing, and external-native self-registration while preserving xFactor.OS licensing and privilege boundaries.

See **`BUILD-MATRIX.md`** for the precise BUILT vs VERIFICATION GATE status of every major capability. That file is the source of truth; do not infer completeness merely because a route exists.

## Development

```bash
npm ci
npm run test:release
npm run test:unit
npm run typecheck
npm run lint
npm run build
npm run dev
```

Node 22 is the CI target. Production hosting must preserve the COOP/COEP headers in `vercel.json` or `public/_headers` because WebContainer execution requires cross-origin isolation.

## Data model

Workspace metadata is normalized before local persistence, import, or cloud synchronization. Visual Floor coordinates remain presentation metadata, so Riot Mode cannot corrupt Incident content. Local file blobs are kept in IndexedDB (`xfactor-os-assets`) and are deliberately separate from the JSON workspace envelope; full-fidelity backups (`.xfactor-backup.json`) reunite them with base64-encoded blobs under a documented size cap. Deletes are soft-deletes into a 30-day Trash; restore points snapshot the workspace (metadata + blobs) into IndexedDB before imports, merges, and daily.

## Cloud sync

Cloud accounts are optional. Without environment variables, xFactor.OS operates fully local-first and the account panel explicitly reports local-only mode. When sync is configured, pushes are conditional on the server version seen at pull time and enabled only after a successful pull; a moved remote produces a Keep mine / Take remote / Merge conflict prompt, and merges are per-entity with tombstones — a failed pull can never overwrite unseen remote work.

To enable cloud metadata sync:

```text
VITE_SUPABASE_URL=...
VITE_SUPABASE_ANON_KEY=...
```

Apply `supabase/migrations/20260815_xfactor_workspace.sql` before live testing. Binary Vault file blobs remain local to the device in 0.9.0 (they travel in backups and restore points, not cloud sync); links, file metadata, Studio documents, Incidents, Signal, Piles, layouts, and Tape metadata are in the workspace envelope.

## Desktop

Tauri configuration lives in `src-tauri/`. The desktop route shares the same React product and preserves tray Hotwire capture. Windows EXE/MSI packaging is verified in CI. Public distribution still requires code signing and real-machine install/upgrade/uninstall acceptance.

## Verification

The verified 0.8.1 baseline passed dependency install, release checks, lint/build, real Chromium acceptance, core-product regression, cloud freshness/account-isolation contracts, Tauri permission checks, and Windows Tauri packaging. The 0.9.0 ship build passes the local gate on its Phase 5 head (build, lint, strict typecheck, release + unit suites, preview smoke, performance budget); production deploys from the exact merged `main` SHA at ship time, followed by the live smoke in `BUILD-MATRIX.md`. Live credential-backed two-session Supabase acceptance, code signing, and real-machine installer acceptance remain explicit external gates.
