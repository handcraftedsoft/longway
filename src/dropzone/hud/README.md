# Drop Zone HUD stream

Standalone demo (Vite): `/src/dropzone/hud/demo.html`

CORE is not merged on this branch. The HUD talks to the documented mock in
`mock-contract.js`, which implements `createDropZoneBus` with the shared
`getState` / `subscribe` / `on` / `emit` surface plus a compressed chapter
simulation.

`createHud(context)` is the integration entry. CORE should call it after the
bus exists and disable its fallback controls once the module loads.

Share parameters: `dzSpot`, `dzCar`, `dzTime`, `dzWeather`, optional
`dzChallenge=YYYY-MM-DD`.

Live voice hook: `POST /api/dropzone/voice` with `{lineId, text}`. No client
API keys. Cached MP3s in `public/sound/dz-hud-voice-*.mp3` play immediately
when the hook is missing or slower than 400 ms.

Clip export seeks and steps at 1/24 s, encodes 1920×1080 H.264 with
WebCodecs when the browser supports it, and muxes a playable MP4. If
WebCodecs is missing, MediaRecorder writes MP4 or WebM and the end card
keeps the format label. Capture waits for the GPU and composites the
visor over the world canvas so the first frame is not blank.
