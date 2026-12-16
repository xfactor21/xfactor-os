> **Current engineering milestone:** xFactor.OS **0.8.2** — startup/spatial desktop-quality candidate on the verified 0.8.1 integration line.

# xFactor.OS — Truthful Build Matrix

Version: **0.8.2**

This matrix exists so “routed,” “implemented,” “runtime-verified,” and “distribution-ready” are not conflated. `BUILT` means real source implementation exists in the production entry path. `VERIFIED` means the relevant behavior has passed dependency-backed CI and/or real browser/desktop execution. `DEPLOYMENT GATE` means owner credentials, signing, or physical/real-machine acceptance remains outside the engineering build.

| Capability | Status | What is actually built / verified |
|---|---|---|
| The Floor | **BUILT + VERIFIED** | Persistent draggable Incident shards, multi-select, positioning, deterministic Stack It, presentation-only Riot Mode, Saved Damage, empty-state onboarding, reload persistence, and overlap regression coverage. |
| Incidents / Blackbox | **BUILT + VERIFIED** | Editable Incident metadata, next move, status, priority, heat, tags, archive/delete, relations, task-derived counts, and persistent workbench behavior. |
| Piles | **BUILT + VERIFIED** | Multi-Incident pile creation, overlapping membership, collapse/explode, rename, membership removal, delete-pile-without-delete-members, persistence. |
| Signal / Hotwire | **BUILT + VERIFIED** | Sparks/tasks/notes/links, edit, route/unroute, type conversion, pin, complete, delete, search, selected-Incident routing, persistence. |
| Tape | **BUILT + VERIFIED** | Append-only activity ledger and per-Incident recent activity; delete entries carry a Restore action while the item is in Trash; repeated incident edits coalesce per editing session; activity exports to file for archival. |
| Black Vault references | **BUILT + VERIFIED** | URL/reference records, Incident association, favorites, archive/restore, delete, search. |
| Black Vault files | **BUILT + VERIFIED** | File picker, IndexedDB binary persistence, preview/download, metadata linkage; real file/blob survives browser reload acceptance. |
| Workspace backup/restore | **BUILT + VERIFIED** | Branded JSON export/import with schema normalization; core browser regression verifies restore replaces damaged state correctly. |
| Command Deck / global search | **BUILT + VERIFIED** | Keyboard palette, entity search, navigation/actions, deterministic natural grammar; real browser navigation acceptance. |
| Design Lab | **BUILT + VERIFIED FOR CURRENT MILESTONE** | All **25/25** modes are production-routed and the consolidated 25-mode regression plus accumulated focused acceptance suites passed. This is not a claim of specialist-app parity for every tool. |
| Design Lab → Vault | **BUILT + VERIFIED** | Board create/rename/delete metadata integrates with `studio://` Vault records; regression coverage exists across the current milestone. |
| Terminal | **BUILT + VERIFIED** | Real Chromium acceptance boots **Python, Ruby, PHP, Go, and Node.js/WebContainers**. |
| fabriX native integration | **BUILT + REAL-WINDOWS VERIFIED (CLIENT CONTRACT UNCHANGED IN 0.8.2)** | Stable `planetx.xfactor-os` manifest, native loopback adapter, Suite Launcher, capability matching, Shatter Explorer/Workbench handoff, RC4 authenticated writes, and native self-registration. Owner-confirmed on Windows with the RC6-era Protocol 1.2 pairing: registration, Hub detection, product registry visibility, suite-product launch, project publishing, artifact handoff, and reciprocal Hub → xFactor.OS native launch. 0.8.2 leaves the client contract unchanged and does not modify Hub source. |
| Cross-origin isolation | **VERIFIED** | Production preview verifies required COOP/COEP behavior and `crossOriginIsolated === true`. |
| Local persistence | **BUILT + VERIFIED** | Schema-normalized localStorage workspace plus IndexedDB blobs; core metadata and Vault binaries survive reload. |
| Cloud account UI | **BUILT / LIVE USER GATE** | Email/password and magic-link account surfaces with explicit local-only fallback. No fake cloud state. |
| Cloud metadata sync | **BUILT + HARDENED / LIVE TWO-SESSION GATE** | Owner-scoped workspace mirror, whole-workspace freshness clock, stale-auth-generation isolation, nonfatal offline behavior, and a merged two-client live acceptance harness. Credential-backed A↔B run remains pending. |
| Analytics ingestion | **BUILT + VERIFIED** | Two systems, documented below: Vercel Web Analytics (canonical traffic counts) and PlanetX product analytics via the hardened `/api/analytics` proxy (canonical in-app events). Production ingestion was verified with synthetic audit evidence; shared summaries exclude explicitly synthetic/audit rows. |
| Desktop/Tauri security | **BUILT + VERIFIED** | Explicit CSP, COOP/COEP preservation, xFactor.OS desktop identity, least-privilege active capability split, permanent security/permission acceptance. |
| Windows packaging | **BUILT / EXACT-HEAD GATE** | Version-aware CI targets **0.8.2** NSIS EXE/MSI plus an exact-source ZIP; this row becomes package-verified only when the exact 0.8.2 Windows run is green. |
| Windows real install | **DEPLOYMENT GATE** | Physical/real Windows install, launch/restart, tray/native-file behavior, upgrade and uninstall still require explicit acceptance. |
| Version identity | **VERIFIED** | Package metadata, npm lock, Tauri, Cargo, Windows artifact naming, document title, and the small header version are guarded by Version Release Acceptance. The obsolete lower-right version badge was removed in M6. |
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
- Vault binary file blobs are **not** cloud-synced in 0.8.2; metadata is.
- The 3D tool is a GLB/glTF viewer, not a full modeling/rigging suite.
- Command Deck parsing is deterministic/local; AI semantic routing is not advertised.
- Live Supabase A↔B behavior is not called verified until the credential-backed two-client workflow passes.
- Design Lab's current milestone is regression-verified, but individual tools are not claimed to equal Photoshop/Figma/After Effects/etc.
- Generated Windows packages remain engineering artifacts until real-machine install acceptance and code signing are complete.

## Current release posture

**0.8.2 is the current engineering release candidate once the exact-head gates are green; it is not yet a signed public Windows distribution.** The remaining explicit gates are live-user cloud acceptance (only if cloud sync is enabled), real-machine Windows installer acceptance, and signing/SmartScreen readiness.


## 0.8.2 candidate gates
- **Startup shell:** BUILT / exact-head browser + Windows timing acceptance pending.
- **Lazy heavy rooms:** BUILT / production build chunking verification pending.
- **Idle WebGL prewarm:** BUILT / real transition stability acceptance pending.
- **Direct Plasma↔Matter recast:** BUILT / repeated Windows interaction acceptance pending.
