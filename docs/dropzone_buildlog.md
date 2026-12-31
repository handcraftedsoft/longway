# Drop Zone build log

## CORE — Grok 4.7 pre-build

- 2026-12-31 12:17 HST — Grok 4.7 — CORE stream started on worktree `endless_ride_dz_core`, branch `dz-core`, from `e4331f2`. Ports 4310/4311. Baseline tests 788/788.
- 2026-12-31 12:22 HST — Grok 4.7 — Shared `src/dropzone/contract.js` event bus and state snapshot committed first so FX and HUD can consume a stable contract.
- 2026-12-31 12:29 HST — Grok 4.7 — Pinned Takram/astronomy/postprocessing, applied the r188 compatibility patch, self-hosted LUTs, and wired capsule-first Drop Zone startup with a shared renderer.
- 2026-12-31 12:47 HST — Grok 4.7 — CORE chapter path is playable: destination pick, compressed freefall, cloud-hidden terrain swap, canopy landing, and in-place car handoff. Tests 805/805. Desktop High gate passed.

## FX — Grok 4.7 pre-build

- 2026-12-31 12:19 HST — Grok 4.7 pre-build — FX stream start on `dz-fx` at e4331f2. Implementing particles, air traffic, parachute, suit flap and audio against the shared CORE contract, with a documented mock until CORE lands.
- 2026-12-31 12:39 HST — Grok 4.7 pre-build — FX modules run end to end on the mock: compute/CPU particles, altitude-band traffic, ram-air canopy, suit flaps, wind/Doppler audio, and the standalone demo at `/src/dropzone/fx/demo.html`. Optional `context.sampleState` lets seek replay the same flybys as a live descent. CORE `contract.js` is still absent on this branch.
- 2026-12-31 12:39 HST — Grok 4.7 pre-build — Interface extension: `createFx` accepts optional `sampleState(time)` for deterministic seek. Traffic emits the shared `traffic` event. Released chute stays in the FX scene after cutaway so a later car mirror can see it.
- 2026-12-31 12:47 HST — Grok 4.7 pre-build — Local gates: `npm test` 811/811, `npm run build` exit 0. Standalone demo on preview port 4321 loaded unmarked airliner, fighter, helicopter and supersonic GLBs, compute particles, canopy and cutaway chute. CORE `contract.js` is still absent on this branch.
- 2026-12-31 12:49 HST — Grok 4.7 pre-build — Preview deploy `https://endlessroad-grwgcfl3d-handcraftedsofts-projects.vercel.app` (`--target=preview`, commit 1926192). Authenticated `vercel curl` returned demo HTML, `dz-fx-demo` JS, CREDITS and all four `dz-fx-*.glb` files with HTTP 200. Unauthenticated browser hits Vercel login. Production aliases were not promoted.
- 2026-12-31 13:02 HST — Grok 4.7 pre-build — Fetched `origin/dz-core` at a3b3ed9 and started the merge into `dz-fx`. CORE chapter plays from capsule pick through landing and driving; capsule camera is still being fixed on the CORE branch.
- 2026-12-31 13:10 HST — Grok 4.7 pre-build — Merged `origin/dz-core` at a3b3ed9 into `dz-fx` (merge commit 58f7539). Real `createFx` now loads from CORE `modules.js` against the shared bus. Integration points: FX parents to the persistent `dz-core-persistent` group; planet-mode positions stay in chapter space because CORE rebases that group; terrain-mode positions use CORE `toRender`; CORE hides the placeholder chute when FX loads; `dzSeek` and bus `seek` rebuild FX; FX updates after each CORE sim step; released chute is reparented into the driving world at handoff. Chapter traffic uses AGL bands so helicopter, balloon and eagles appear before the canopy near 2.6 km. Mock demo and unit tests still use the mock contract.
