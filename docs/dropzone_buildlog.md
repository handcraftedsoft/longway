# Drop Zone build log

## CORE — Grok 4.7 pre-build

- 2026-12-31 12:17 HST — Grok 4.7 — CORE stream started on worktree `endless_ride_dz_core`, branch `dz-core`, from `e4331f2`. Ports 4310/4311. Baseline tests 788/788.
- 2026-12-31 12:22 HST — Grok 4.7 — Shared `src/dropzone/contract.js` event bus and state snapshot committed first so FX and HUD can consume a stable contract.
- 2026-12-31 12:29 HST — Grok 4.7 — Pinned Takram/astronomy/postprocessing, applied the r188 compatibility patch, self-hosted LUTs, and wired capsule-first Drop Zone startup with a shared renderer.
- 2026-12-31 12:47 HST — Grok 4.7 — CORE chapter path is playable: destination pick, compressed freefall, cloud-hidden terrain swap, canopy landing, and in-place car handoff. Tests 805/805. Desktop High gate passed.
- 2026-12-31 14:40 HST — Grok 4.7 — CORE readability pass: sRGB chapter output, reversed-Z terrain camera, Earth day map and hatch view, sun/moon disks, canopy probe capture, sun jitter `[0,0]`, 62° canopy lens with the lot under the player, and the Varenna lot moved off the lake slope onto the roadside. Tests 813/813.
- 2026-12-31 14:50 HST — Grok 4.7 — Preview deploy of `cbc5a68` verified on Desktop High: capsule destination pick, NZ freefall, canopy over Tasman Valley, landing fade, and in-place driving handoff. Normal `/` and `/?s=5400&view=2&quality=high` still load. Tests 813/813.
- 2026-12-31 14:51 HST — Grok 4.7 — Follow-up preview deploy of `bf5bd0f` verified: capsule destination pick on `quality=high`, and normal `/` still opens the driving intro.
- 2026-12-31 14:57 HST — **Grok 4.7 pre-build** — Hid the empty CORE fallback hint so hatch and freefall no longer show a dark square at the bottom center. Capsule still shows “Choose a destination”; canopy still shows the landing-ring hint. Tests 814/814.
- 2026-12-31 15:00 HST — **Grok 4.7 pre-build** — Preview deploy of `4d813be` verified: capsule destination pick, hatch and freefall without the empty hint square, and normal `/` still opens the driving intro. Tests 814/814.
