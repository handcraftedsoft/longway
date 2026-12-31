# Drop Zone build log

## CORE — Grok 4.7 pre-build

- 2026-12-31 12:17 HST — Grok 4.7 — CORE stream started on worktree `endless_ride_dz_core`, branch `dz-core`, from `e4331f2`. Ports 4310/4311. Baseline tests 788/788.
- 2026-12-31 12:22 HST — Grok 4.7 — Shared `src/dropzone/contract.js` event bus and state snapshot committed first so FX and HUD can consume a stable contract.
- 2026-12-31 12:29 HST — Grok 4.7 — Pinned Takram/astronomy/postprocessing, applied the r188 compatibility patch, self-hosted LUTs, and wired capsule-first Drop Zone startup with a shared renderer.
- 2026-12-31 12:47 HST — Grok 4.7 — CORE chapter path is playable: destination pick, compressed freefall, cloud-hidden terrain swap, canopy landing, and in-place car handoff. Tests 805/805. Desktop High gate passed.

## HUD — Grok 4.7 pre-build

- 2026-12-31 12:19 HST — Grok 4.7 pre-build — HUD stream started on branch `dz-hud` in `/Users/digital_den_agent/src/endless_ride_dz_hud`. CORE contract is not merged yet; HUD will code against a documented mock in `src/dropzone/hud/mock-contract.js`. Baseline at start: `npm test` 788/788 passing. Model: Grok 4.7.
- 2026-12-31 12:32 HST — Grok 4.7 pre-build — Mock bus, share/challenge parsing, separated look/steer controls, telemetry formatters, callout director and HUD tests landed. `createHud(context)` is the integration entry. Share params: `dzSpot`, `dzCar`, `dzTime`, `dzWeather`, optional `dzChallenge`.
- 2026-12-31 12:41 HST — Grok 4.7 pre-build — Visor overlay, globe-screen destination UI, landing-ring marker, capsule still, end card, fallback MP3 callouts and live-voice hook (`POST /api/dropzone/voice`, no client keys) implemented. Car labels stay `912 Targa` / `Valdora Spyder`.
- 2026-12-31 12:46 HST — Grok 4.7 pre-build — Standalone demo at `/src/dropzone/hud/demo.html` runs against the mock at a locked 24 fps. Clip export seeks/steps at 1/24 s and muxes WebCodecs H.264 into MP4, with a MediaRecorder fallback.
- 2026-12-31 12:49 HST — Grok 4.7 pre-build — Clip capture now waits for the GPU, composites the visor, and retries blank WebGPU readbacks so the first exported frame is not black. A 1 s verify clip decoded as 1920×1080 / 24 fps / 24 frames.
- 2026-12-31 12:54 HST — Grok 4.7 pre-build — MACH 1.25 flash is keyed to chapter time and clears after seek; telemetry graphs draw a seeded sample after seek. Full suite 817/817, `npm run build` succeeded. Demo verified: capsule pick, freefall graphs, Mach flash, end card. Driving-game preview on port 4331 still loads. CORE is not merged on this branch.
- 2026-12-31 12:56 HST — Grok 4.7 pre-build — Branch `dz-hud` pushed (`da564f8`, `04c23d8`). Vercel preview (not production): https://endlessroad-i0yequ9d1-handcraftedsofts-projects.vercel.app — deployment `dpl_8v9kkZtbnsfPhC3VL3NgRkkpRXEp`, target preview, status Ready. Preview serves the driving game plus fingerprinted HUD still/voice assets. Unauthenticated browser hits Vercel login; `vercel curl` confirmed `/`, `CREDITS.txt`, capsule still and Mach MP3.
