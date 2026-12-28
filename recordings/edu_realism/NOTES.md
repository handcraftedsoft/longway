# How Endless Road draws the Southern Alps

[Film](endless-road-realism.mp4) · [Contact sheet](contact-sheet.jpg) · [Ten stills](stills/)

**06:49 · 1920 × 1080 · 30 fps · 16:9 · H.264 High 4.1 · stereo AAC-LC, 48 kHz.** No narration or subtitle track. The explanations, diagrams and readouts are part of the picture.

The game and assets come from `d9a53af84fdfa7207aee4890dce7df218113956b`. The supplied notes on [@firtoz’s video](https://x.com/firtoz/status/2137466079899463801) inspired the teaching format. All explanations, diagrams and captures are original to this film. The corner mark is `public/mark.svg`.

## Chapters and evidence

Game paths start at the repository root. Capture scripts below are in [tools/edu](../../tools/edu/). `evidence.mjs --all` derives the plots and checks the measurements against the assets, code and captured state.

### 00:00 · The Southern Alps in a browser

- **00:00** `src/world.js` creates the Three.js WebGPU renderer. `browser.mjs` confirmed Metal 3, Desktop High and 1920 × 1080. The live camera distance to the car’s origin goes from 14.754 to 9.794 m.
- **00:13** Same pose, paused at station 304.397 m. `plates.mjs` reads reversed depth. `evidence.mjs` uses `near / (near/far + (1 − near/far) × D)` from `src/temporal.js` with 0.059 and 41,000 m planes. Forward depth measures **7.59 m** at the rear plate (769, 839) and **10.83 km** on the ridge (1145, 138). Colours show log depth.

### 00:23 · Survey, road and chip seal

- **00:30** `tools/relief.py` reshapes the LINZ New Zealand LiDAR 1 m DEM around a fictional road. The 1 m spacing describes the input survey. Glacier Pass also uses an Italian survey. See [landscape credits](../../public/CREDITS.txt).
- **00:40 / 00:51** `src/mountain-grid.js` decodes 33 × 65 = 2,145 heights per valley patch from `public/terrain/massif.bin`. The inset locates patch 853 in the opening view. Cell (20, 40) has model heights 2,856.00, 2,851.75, 2,854.00 and 2,855.25 m. Verified the `ridgeLines` bit selects the **0.75 m** gap over 2.25 m. Stitched edges can use the default diagonal.
- **01:03** `src/route.js` supplies all five names, bends and climbs. The plan plots `route(s).x` every 30 m with lateral scale compressed. **32.4 km** is the station interval. Actual distance varies with the path.
- **01:14** `src/tiles.js` and `src/stance.js` both use `sealHeight` from `src/road-profile.js`. A 1.2% slope drops 39 mm over 3.25 m, from 64 to 25 mm. Height exaggerated.
- **01:24** Matched crops of `public/textures/seal.webp` (2,048 × 2,048 RGB). `tools/chipseal.py` and `src/materials.js` encode and read brightness in red and X/Y slopes in green and blue.

### 01:34 · Air, light and the hidden sun

- **01:40** `src/light.js` and `src/massif.js` add scattered light along the view. Both the haze and reflection sliders in `experiments.mjs` use live shader settings at every whole percent, with 12 samples per setting.
- **01:51** `browser.mjs` replayed just the mountain mist and material expressions from `ffcb947`, parent of fix `1207128`. At station 29,680 m the 32 × 24 window around the projected sun (451, 455) peaked at **67.625 → 1.057617** in linear HDR red. The clear-sky control at 29,840 m gave 90 in both versions.
- **02:03** `sightline.mjs` slices the wrapped, stitched mountain triangles through that pixel, including its subpixel offset. First hit on patch 228 measured **3,981.634 m**. Depth readback along the ray gave **3,981.645 m**, coverage 1. Height exaggerated. `seaMist` and `mountainWeights` in `src/massif.js` colour the ridge with mist while blocking direct sun.
- **02:15** The same meter follows the moving disc and halo from station 29,670 m. Peak red rises from 1.04 to 89.94 as the sun clears the ridge.

### 02:27 · The 912, reflections and instruments

- **02:33** `src/hud.js` names the 1969 Porsche 912 Targa. Counted **557,590 base triangles** in `public/models/targa.glb` and independently in the wire and shaded studies in `mesh.js`. Runtime additions excluded. `src/coachwork.json` gives a 2,268 mm wheelbase.
- **02:43** `src/finish.js` sets paint and chrome base roughness to 0.305 and 0.117. Lower roughness sharpens highlights.
- **02:53** `src/world.js` hides the car for the reflection probe. Read all six cube faces in Three.js WebGPU order. `src/picture.js` sets 512 × 512 on Desktop High and 256 × 256 on Mobile High. Updates can be staggered.
- **03:04 / 03:15** `light.specular` controls cube reflections on paint, chrome and glass, plus clear coat. `src/finish.js` gives one paint reflection weight as `0.079 + 0.83 × (1 − |N·V|)⁵`. The 0–90° plot sweeps that term independently of the camera move.
- **03:25** `src/cabin.js` and `src/rearview.js` define distinct mirror cameras. Actual same-frame rear (619 × 170) and wing (220 × 220) buffers are flipped for mirror orientation. HDR mirror and cube insets use a fixed 2.3× Reinhard curve and sRGB transfer for display.
- **03:36** `src/instruments.js` provides the 3,072 × 512 `dialFaces()` strip, VDO-style printing, seven independent pointers and curved covers. The moving detail is a cockpit capture.

### 03:46 · Pine needles, pixels and the shutter

- **03:52 / 04:02** Two curved surfaces per bough in `src/pine.js`. The mask is a 768 × 768 alpha tile from `public/textures/sprays.webp`, threshold 0.32 in `src/conifers.js`. Counting the two index arrays of `pineModel(2)` gives **2,000 / 536 triangles**. `src/instances.js` selects detail by projected size.
- **04:12** On High, `src/game.js` takes 16 samples when paused. `src/realtime.js`, `src/temporal.js` and `src/develop.js` drive Halton (2, 3) offsets and accumulation. Matched 6× crops show 1, 2, 4, 8 and 16 samples.
- **04:24** Matched 300-frame pans, magnified 4×. `browser.mjs` forces only the temporal reset flag for “History off”. `src/temporal.js` uses motion, depth and nearby colours to test previous-frame samples. Other filtering stays active.
- **04:34 / 04:45** At cruise speed (`src/route.js`), 18 m/s × 1/48 s exposure (`src/optics.js`) = 0.375 m. Dividing by the 0.314 m rolling radius (`src/coachwork.json`) gives 1.194 rad or 68.4°. `src/temporal.js` clamps the integer part of 27 × that angle in radians to 6–43, giving **32** here. The arc illustrates the count. Shutter strengths 0 and 1 were captured at station 1,065 m.

### 04:55 · Gears, the driver and the flat-four

- **05:01** `src/gearbox.js` uses fourth 25/26, third 28/23 and final drive 29/6. At 18 m/s, `shaftRPM` gives **2,544 → 3,221 rpm**. The five-speed blips the throttle before clutch engagement. Diagram rotation slowed.
- **05:12** `src/selector.js`, `src/grip.js` and `src/shifter.js` link hand and lever. The gate traces `knobPosition` through fourth, neutral and third. One 240 Hz simulation step per frame gives ⅛ speed. Downshift time is 1.04 s. R is a marking on a forward-only model.
- **05:23** `mounts` in `src/gearbox.js` models vibration and damped recoil. `src/drive.js` moves the body. `src/director.js` offsets the cockpit by `surge`. The graph reads clutch engagement and displacement (−1.21 to +1.78 mm). These are game tuning values.
- **05:34** `src/engine.js` mixes eight loops by revs and load. The four 1.96 s excerpts use `public/sound/flat-four.flac` and `src/engine-cuts.json` at 1,500, 2,400, 3,000 and 4,200 rpm. Plots show each excerpt’s central 80 ms. See `README.md`, `src/hud.js` and [engine sources](../../tools/ASSETS.md#engine-and-transmission).
- **05:44** Real-time inputs at +3 and +7 s. Checked all 330 hand, gauge and sound states against Drive. Gears change at frames 104, 110, 223 and 229. The graph shows stereo RMS every 400 sample frames from `Sound.update` in offline Web Audio.

### 05:55 · Rebuilding the opening frame

The map and eight reveals use a teaching order. `mesh.js` draws culled terrain, road indices and posed rigid car geometry with diagnostic edges. Skinned parts are omitted. `plates.mjs` then renders lit surfaces and vegetation, enabling reflections, shadows, aerial perspective and grade with grain in sequence. See `src/light.js` and `src/develop.js`. These controls interact. No unlit or albedo pass is claimed.

### 06:12 · Back on the road

Tasman Valley cockpit at **06:12**, Lake Pūkaki chase at **06:21**, drone at **06:29**, West Coast and end card at **06:39**. See `src/director.js` and `src/route.js`. The independent fan-project notice follows `README.md` and `src/hud.js`.

## Capture and sound

`tools/edu/shots.mjs` uses the existing game lab, Drive, Director and car-relative camera moves for inserts. Motion was stepped offline at 30 fps, usually eight simulation steps per frame. The film makes no real-time performance claim. Moving frames came from the WebGPU canvas at JPEG quality 0.96. Paused studies used PNG and direct GPU readbacks. The graphics use Canvas 2D, with a separate WebGPU viewer for diagnostic geometry.

The edit uses the project’s own radio masters *Slow Water*, *Through the Pines*, *Above the Pass* and *Afterglow*, plus the game’s engine, mechanical sounds and ambience. `src/audio.js` names the tracks. These assets were originally generated with Sound for Endless Road. The engine is a simulation, with no claim of a physical 912 recording. Full [project credits](../../public/CREDITS.txt) are also embedded in the MP4 comment.

## Reproduction

Run from the repository root with project dependencies, the game assets, Git history through `1207128^`, Google Chrome with WebGPU, Node.js, FFmpeg with libx264, and ffprobe. This edit used macOS, Node 26 and FFmpeg 9. Typography and GPU output can vary by platform. Allow about 10 GB working space for captures and encoding.

In one terminal run `node tools/edu/server.mjs`. It binds to loopback on 4296 using a worktree-local Vite cache. To use another port, set `PORT` in both terminals. In the other terminal run the following.

```sh
node tools/edu/capture.mjs
node tools/edu/plates.mjs
node tools/edu/plates.mjs --prior
node tools/edu/experiments.mjs
node tools/edu/sightline.mjs
node tools/edu/evidence.mjs --all
node tools/edu/render.mjs --proof
node tools/edu/render.mjs --encode
node tools/edu/mix.mjs
node tools/edu/assemble.mjs
node tools/edu/verify.mjs --compare
node tools/edu/stills.mjs
npm test
```

Stop the capture server after `sightline.mjs`. Intermediates go in `.cache/edu/`. The render command accepts scene names from `timeline.mjs`. Use `--encode --resume` only for an interrupted, unchanged edit.

The full render above includes the finished title timing. For this export I adjusted the entrances from `mapLand` through `stack` with `render.mjs --encode --intros` and `assemble.mjs --intros`. This replaces just the first two seconds of each specified scene up to the next independent keyframe. Use it only for changes confined to that interval.

The contact sheet samples 40 frames from the finished MP4 starting at frame 234, then every 305 frames. The ten full-resolution PNGs are also decoded from that MP4.

## Delivery checks

- FFmpeg decoded all 12,270 frames. Timestamps were continuous, with no black frames or unintended silence detected. Across 360 proof frames, the largest mean difference in downsampled luma was 0.974 on a 0–255 scale. I checked the typography, crops and transitions in the encoded picture. All ten PNGs matched independent frame decodes pixel for pixel.
- The stereo mix measured −17.5 LUFS integrated and −1.6 dBTP. Correlation between the decoded AAC and the original mix at the same sample times during the two shifts was 0.99984.
- Local Chrome played and sought to nine points at an 844 × 390 mobile viewport. Physical phones and X delivery were outside this local check. `npm test` passed all 299 tests.
- `endless-road-realism.mp4` is 460,150,017 bytes. Its SHA-256 is `1bdcf32b137f22aee64acdcc980cd994ee4438738f9e622eb5571a09ebe35620`.
