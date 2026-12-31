# Drop Zone build log

## FX — Grok 4.7 pre-build

- 2026-12-31 12:19 HST — Grok 4.7 pre-build — FX stream start on `dz-fx` at e4331f2. Implementing particles, air traffic, parachute, suit flap and audio against the shared CORE contract, with a documented mock until CORE lands.
- 2026-12-31 12:39 HST — Grok 4.7 pre-build — FX modules run end to end on the mock: compute/CPU particles, altitude-band traffic, ram-air canopy, suit flaps, wind/Doppler audio, and the standalone demo at `/src/dropzone/fx/demo.html`. Optional `context.sampleState` lets seek replay the same flybys as a live descent. CORE `contract.js` is still absent on this branch.
- 2026-12-31 12:39 HST — Grok 4.7 pre-build — Interface extension: `createFx` accepts optional `sampleState(time)` for deterministic seek. Traffic emits the shared `traffic` event. Released chute stays in the FX scene after cutaway so a later car mirror can see it.
- 2026-12-31 12:47 HST — Grok 4.7 pre-build — Local gates: `npm test` 811/811, `npm run build` exit 0. Standalone demo on preview port 4321 loaded unmarked airliner, fighter, helicopter and supersonic GLBs, compute particles, canopy and cutaway chute. CORE `contract.js` is still absent on this branch.
- 2026-12-31 12:49 HST — Grok 4.7 pre-build — Preview deploy `https://endlessroad-grwgcfl3d-handcraftedsofts-projects.vercel.app` (`--target=preview`, commit 1926192). Authenticated `vercel curl` returned demo HTML, `dz-fx-demo` JS, CREDITS and all four `dz-fx-*.glb` files with HTTP 200. Unauthenticated browser hits Vercel login. Production aliases were not promoted.
