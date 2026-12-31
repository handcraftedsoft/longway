# Endless Road

Drive from a glacial valley to the ocean in a late-sixties 912-style Targa or the open Valdora Spyder. Stay on the main road or follow the signs to a lakeside village and a snowy mountain pass. Take as long as you like.

[![Endless Road in Tasman Valley](film/opening.jpg)](https://endlessroad-alps.vercel.app/)

[Play the production release](https://endlessroad-alps.vercel.app/) · [Browse the gallery](REVIEW.md) · [Credits](public/CREDITS.txt)

[v2 picture sequence](film/evolution.jpg) · [Inside the Targa](film/reveal.jpg) · [Body study](film/studio.jpg)

Endless Road is a fan-made, non-commercial tribute to nature and classic cars. This independent project has no affiliation, sponsorship, or business relationship with any vehicle manufacturer. You can also read this notice under **Settings → About Endless Road**.

## On the v3 branch

Choose a car under **Settings → Garage**. The Targa carries two cases on the roof. Open it and a cream case rides on a chrome rack above the rear grille. The Spyder has a 4.7-litre V8, a walnut wheel, a saddle leather cockpit and a five-speed manual. Changing cars reloads the drive at your location and keeps your camera, picture quality and pause state. Only the selected car loads.

**You drive from the first frame after the intro.** The car waits in first. Hold **W** to pull away, steer with **A** and **D**, brake with **S** and shift with **Q** and **E**. Speed is in km/h. The rev strip turns orange near the redline.

The main road winds through S-bends and descends to seven one-lane crossings. At the **GIVE WAY** signs, ease off and follow the converging white lines. The deck follows the right lane. Leave room for the mirrors and expect a small bump at each expansion joint.

Start above the braided river with `?intro=0&view=1&s=2634` or try the inlet at `s=8060`. Three stone viaducts have vaulted arches and low parapets. Approach them from `s=1980`, `s=11450` or `s=16725`. Use **C** to switch to Drone for a view of the channels and gravel bars.

Two optional roads leave and rejoin the main route. Tap a sign, signal right or press **T** to signal your intention. Steer right onto the slip road yourself. Only **Scenic Cruise** takes a selected fork for you.

* **Porto Lario** follows the lakeside cafés and stone quays below a hillside village. With the radio on, *Caffè sul lago* fades in as you arrive.
* **Passo delle Torri** climbs four hairpins to the refuge. Look for the turnout on the right at the top. The arrangement of *Le Torri* grows fuller with elevation.

Tap the anchor or summit flag on the route ribbon to preview a side road. The ribbon traces your elevation while you follow it. Tune the radio to keep your own selection through a detour. Otherwise, the original song resumes as you rejoin the main road.

The turn signals work from the dashboard, keyboard or touch arrows. Watch for droplets near the falls and wet snow on the pass. The wipers sweep automatically. Hard braking can leave a trail on the road, and a tyre on the gravel shoulder throws up dust.

## Take the wheel

Use a browser with WebGPU and hardware acceleration. Desktop Chrome is recommended. Phones and tablets start on Low unless you have saved a preference or set one in the URL.

The opening film begins at a green disk prompt. After 2.5 seconds, a single white point becomes a road. Watch the same lakeside bend evolve through eight eras of racing graphics while the Alps load. Tap **Sound on/off** or press **M** if the browser needs a gesture to play sound.

The film takes under a minute on a normal connection. Fast loads shorten the early scenes. On a slow connection the road keeps moving and the eras last longer. The percentage tracks the first playable view. The countdown estimates the time until the film hands you the wheel, including the lens changes and the ignition sequence.

As soon as the car and road are ready, choose **Skip intro** or press Space, Enter or Escape. Watching through the end starts you in the driver's seat beside Lake Pūkaki. Skipping takes you to the start of the trip in Tasman Valley.

Use **Replay intro** in Settings or press **I** during a drive to watch the full 57-second cut. The car waits at the same position, with the same camera and pause state, until you skip or finish the film. A direct link to a camera or location and the system's reduced-motion setting open the illustrated route notes instead. You can also set `?intro=0` or `?intro=1` explicitly.

The radio plays when you enter the drive if sound is enabled. Tap the song to pause or use the next-track button to change it. During the route notes, tap **Listen while loading** to start the radio early. You can also tune by tapping either end of the radio scale in Driver view.

A few rare roadside encounters appear along the way. Turn **Settings → Roadside encounters** off at any time to have the road to yourself. On touchscreens, a small horn or headlight button appears when you can interact. The wheel centre also sounds the horn. On a gamepad press the left stick to flash or the right stick to honk. For a closer view of the luggage, leave the camera on Cinema when parking with the roof open.

Turn on **Settings → Denis's Daughter's Wishes** to take Sofia and her Labradoodle along. In Driver view, drag right to look across the cabin. Once you're moving, watch the puppy climb up to the open passenger window. For a close look, switch to Portrait and drag left and down from the upper half of the screen. The puppy's occasional barks follow the Road and Master sliders. This switch starts off and remembers your choice.

The same switch unlocks **Rubystone Red (Ruby Star) 82N** and **Ultraviolet M4A**. The first time you switch it on in a tab, the car turns pink unless you've already picked a colour. Switching it off brings back your last ordinary paint and rolls up the window.

The passenger models download only when the switch is on. On return visits, they load after the opening film or Skip, so you can drive while they arrive. The bark recording waits until the passengers are aboard and the Road mix is audible.

At station zero the engine cranks before the car can move. Hold the accelerator and it will pull away as soon as it catches. Press **J** to hear the engine on its own.

On a touchscreen, **drag above the line to look around**. Slide the wheel marked **Steer** left or right below the line. Use your other thumb on **Gas** or **Brake** and slide up for more pressure or down for less. A single diagonal drag on the open lower half also works, with up to accelerate and down to brake. Tap **−** or **+** to shift, the gear number to switch to automatic, and the circular arrow to reset. Tap **?** for the guide.

To run a local copy, use a recent Node.js release and npm from the project directory.

```sh
npm ci
npm run build
npm run preview -- --host 127.0.0.1 --strictPort
```

Open [the local preview](http://localhost:4180/). The repository includes all driving assets and music. For live development use `npm run dev` and [port 4178](http://localhost:4178/).

The full intro leaves you in Driver view. Skip it to start in Chase. All seven views work while driving. Press **C** to change views or **M** to toggle sound. The settings panel includes paint, a gearbox switch, three graphics presets and independent master, road and radio volume.

| Control | Action |
| --- | --- |
| W / S or ↑ / ↓ | Accelerate and brake |
| A / D or ← / → | Steer |
| R | Toggle Scenic Cruise |
| V | Toggle automatic shifting while retaining steering and pedal control |
| Z | Hold the handbrake to lock the rear wheels |
| Backspace | Return to the right lane on the same road, stopped in first |
| Q / E | Shift down or up and take manual control |
| 1–5 / 0 | Select a gear directly or coast in neutral |
| X | Hold the clutch pedal down |
| C | Cycle Cinema, Chase, Driver, Bonnet, Touring, Portrait and Drone |
| Mouse drag | Orbit the car or turn your head. Release to centre the view |
| Shift + drag | Steer sideways, accelerate up, brake down |
| G | Open or close the Targa roof |
| T | Signal for the side road or cancel before the fork |
| Comma / Period | Signal left or right. Press again to cancel |
| U | Sweep the windscreen |
| Y | Wave |
| K / Shift + K | Point to the right or left |
| I | Replay the opening film |
| Space or P | Pause and resume |
| [ and ] | Go to the previous or next chapter |
| M, J, N | Toggle sound, toggle the radio, skip a track |
| Shift + N | Tune back one station |
| L, B | Flash the headlights, sound the horn |
| H, F, ? | Hide or show controls, full screen, keyboard help |
| Backtick | Frame rate, rendering time and streaming diagnostics |

**Gearbox.** The driver works the clutch and matches revs. Hold **X** for clutch control. To reverse, stop, press **0** for neutral, then **Q** to select **R**. Use **W** to back up. Stop and press **1** to go forward. An unsafe downshift or reversal stays out of gear. A shift exits automatic or cruise mode. Automatic shifting remembers your preference.

**Steering and recovery.** The car follows its heading as the road bends away. Lift before the bend and brake in a straight line to leave front grip for turning. The rear can step out under the handbrake. Gravel and slush reduce grip, raised kerbs displace individual wheels, and the body can strike a guardrail. Drive beyond an open shoulder to explore the terrain. There is no lateral limit or automatic return. To get back to the road, steer onto it or ask for a reset with **Backspace**, **View** on a gamepad or the circular arrow on touch. A reset takes you back to the last road or turn-off you left. If you were accelerating, release the pedal before pulling away. Steering and both brakes still work while you release it.

**One-lane bridges.** Slow before the priority sign, steer between the converging edge lines and cross in single file. The rails follow the taper all the way to the deck. From the riverbed, check your clearance under the stone arches and steel beams. If the roof or rack would hit the bridge, move clear before closing it or changing cars.

**Standing start.** With either car stopped in manual, select **0** for neutral. Hold **W** until the rev strip fills, then press **1** while holding the throttle. The rear wheels spin as the clutch bites, leaving rubber on asphalt and throwing dust on loose ground. On a gamepad, press **D-pad Down** from first, hold **RT** to full revs and tap **D-pad Up**. On touch, tap **−** from first and slide up on **Gas** to full throttle, then tap **+**. In landscape, drag up beside the wheel with your left thumb to leave your right thumb free to shift.

**Scenic Cruise** is optional. Press **R** or tap the steering wheel while facing forward on the road below 100 km/h. Cruise handles steering, speed and shifts, and resumes after a brief steering or pedal input. Press **R** again to drive manually. With cruise off, releasing the controls leaves the car coasting.

**Standard gamepad.** Steer with the left stick. RT accelerates and LT brakes. A holds the handbrake and B the clutch. Use the D-pad up and down to shift, left for automatic and right to signal for a fork. LB and RB signal, the right stick click honks, and the left stick click flashes the lights. X cycles cameras, Y toggles cruise, View resets and Start pauses.

To hold a composition, pause and drag. Press **Esc** or choose the view again to reset it.

## The drive

The [Drone camera](https://endlessroad-alps.vercel.app/?s=5400&view=6) sweeps across the valley and lake, then descends below the forest canopy and through the tunnels. The orbit narrows in tight spaces to keep the car in view.

At cruise speed the first 32.4 km take about half an hour. The road continues at the coast with another trip through the valleys. Later laps vary the bends, planting and camera choices. This is an imagined route. It combines surveyed terrain and places that are far apart in real life.

| At cruise | Chapter | Try this view |
| --- | --- | --- |
| 0–5 min | [Tasman Valley](https://endlessroad-alps.vercel.app/?s=0) | [Bonnet view on the approach](https://endlessroad-alps.vercel.app/?s=305&view=3) |
| 5–10 min | [Lake Pūkaki](https://endlessroad-alps.vercel.app/?s=5400) | [Waterfall from inside](https://endlessroad-alps.vercel.app/?s=6880&view=2) · [River mouth](https://endlessroad-alps.vercel.app/?s=9620) |
| 10–15 min | [Glacier Pass](https://endlessroad-alps.vercel.app/?s=10800) | [Snow on the switch into the pass](https://endlessroad-alps.vercel.app/?s=13840) |
| 15–20 min | [Silver Forest](https://endlessroad-alps.vercel.app/?s=16200) | [The gorge crossing](https://endlessroad-alps.vercel.app/?s=17684) |
| 20–30 min | [West Coast](https://endlessroad-alps.vercel.app/?s=21600) | [Estuary and evening light](https://endlessroad-alps.vercel.app/?s=25208) |

The URL accepts `s` in metres, `view` from 0 to 6 in camera order, and `quality=high`, `medium` or `low`. Add `paused`, `clean` or `debug` for a paused start, a hidden HUD or performance readouts. Use `auto=1` for automatic gears or `cruise=1` for Scenic Cruise. Add `rolling` for a moving start. Later stations and chapter jumps have a running engine and normally wait for the accelerator.

For a local tour, try [the Spyder on the quay](http://localhost:4180/?car=spyder&branch=harbour&u=454&view=1&intro=0), [the cafés from the driver’s seat](http://localhost:4180/?car=spyder&branch=harbour&u=525&view=2&intro=0) and [the summit from above](http://localhost:4180/?car=targa&branch=pass&u=1302&view=6&intro=0). The branch distance `u` follows the bends in metres. A highway station alone can correspond to multiple places on a hairpin.

## Startup and repeat visits

The first half of the loading meter follows the bytes and decodes needed for the selected stretch of road. Music loads independently. The second half covers scene assembly, the opening camera, reflections and the first rendered frame. A Driver start includes both mirrors. If a Cinema cut or a new landmark is seconds away, the loader also prepares that transition. **Skip intro** becomes available when the drive is playable.

At the opening, the terrain worker builds 16 road sections and the nearby coastline. The survey posts use lossless delta encoding. Desktop starts with intermediate mountain maps and replaces them a layer at a time during the film or drive. Phones keep a smaller set of maps for the entire trip. A worker decodes the larger images in strips. The renderer keeps each compact layer until all levels of its replacement are available. On a failed download it keeps the working map. If the GPU runs short of memory it stops the optional upgrades.

As you travel, the game requests upcoming terrain, forest, tunnels and waterfalls ahead of their visibility limits. It prepares new shaders in small batches for the main view and reflections. During an early switch to Driver view the current camera continues to follow the car until the cockpit is ready. The film and chapter jumps share the same regional downloads. Skipping the film can leave a pending lake download in the background. A failed jump keeps the current road playable.

Production builds place each file from `public/{terrain,models,textures,sound}`, the generated variants and the cover under `/media/<content hash>/`. Vercel caches these files and Vite’s hashed bundles as immutable for one year. Both `/` and `/index.html` use `no-store` so a recovering tab requests the current HTML. The game also keeps successfully decoded media in Cache Storage and drops obsolete versions. If storage is unavailable it falls back to HTTP caching. No service worker intercepts navigation or scripts. A repeat visit still prepares the GPU and terrain.

## Rendering and checks

Both renderers share the same world, lenses and film development. The offline path integrates jittered exposures across a 1/48 second shutter. The live path aims for 24 presentations per second, steps the drive at 240 Hz and resolves a jittered image using depth and motion. Desktop High keeps native sampling at 1920×1080. Other presets can adapt their sampling resolution while preserving the displayed dimensions. The vehicle, water and mirrors have separate motion and reflection handling.

Low, Medium and High have different moving resolution limits even on a 1× display. When the GPU falls behind, the renderer reduces sampling in proportion to each limit. Paused photos resolve at full display size. Changing quality preserves roadside sightlines and plant sizes.

Phones and tablets share compact textures and a smaller mountain grid across quality changes. The build resizes surface maps and embedded model textures before download. Secondary cameras share the main camera’s shader layout. The HD intro keeps its geometry on the GPU and moves each roadside object with a small translation table. Mobile Low, Medium and High target up to 0.36, 0.90 and 1.44 million display pixels respectively. Low draws up to 184,000 new samples per moving frame. Higher presets also increase shadow, reflection and cloud detail. The game lets outstanding frames finish before resizing.

On phones, 100% unlocks **Skip intro**. The loader gives the player 1.8 seconds to skip before starting any outstanding lake and waterfall preparation. Optional camera shaders wait for the first two seconds of driving or an idle camera. Pending GPU frames block those batches even after a long stall.

If the page reloads during the film or the first 48 completed driving frames, the same tab resumes on Low with the current disk prompt. An interrupted film rejoins the cockpit just before the key turn. The game remembers an explicit Skip or a running engine and avoids starting it again. A second interruption during recovery offers a manual retry. The handoff marker lives in the history entry and tab storage. It clears once the drive settles. **Replay intro** remains available in Settings.

The game asks for a high-performance adapter, then low power, then the browser default. Each request uses that adapter’s own capabilities. [Chrome on Windows can ignore these hints](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips#windows-specific_limitations), so a graphics failure during startup gets one fresh load on Low. It tries the failed preference last, uses the compact image and rendering budgets, and requests no optional WebGPU features. The fallback shaders fit the default 16 sampled textures per stage. The normal terrain shader uses 21.

Open `?quality=low&gpuRetry=1` to start directly with this reduced budget. The game removes the retry marker once the drive starts.

**WebGPU needed** means the page has no WebGPU API. If the browser exposes WebGPU but graphics setup still fails, the loader shows the error and **Try again**. A driver message from the first attempt can survive one restart in tab storage. During a drive, **Resume in Low quality** restarts at the same point on the road. If a mobile tab closes unexpectedly while applying High, the next load in that tab tries Low.

See [the opening film](tools/INTRO.md) for the timeline, camera and grip controls, capture commands and verification steps. The [Targa study](tools/coachwork/README.md) documents the body dimensions and photo comparisons.

The [roadside notes](tools/ENCOUNTERS.md) give away all four secrets and include locations and playback checks.

Run `npm test` for the deterministic tests. The browser checks need the development server at port 4178 and an installed copy of Chrome. Run GPU benchmarks one at a time. Use the preview build at 4180 for performance measurements.

```sh
# Against a production build on a separate preview port, run in two terminals
npx vite preview --host 127.0.0.1 --port 4192 --strictPort
URL_BASE=http://127.0.0.1:4192/ node tools/startup.mjs
URL_BASE=http://127.0.0.1:4192/ MBPS=64 LATENCY=45 OUT=.cache/startup-network node tools/startup.mjs
URL_BASE=http://127.0.0.1:4192/ WEBKIT=1 PHONE=1 OUT=.cache/startup-mobile node tools/startup.mjs
URL_BASE=http://127.0.0.1:4192/ node tools/check-streaming.mjs
URL_BASE=http://127.0.0.1:4192/ WEBKIT=1 PHONE=1 node tools/check-streaming.mjs
node tools/check-loader.mjs
node tools/check-intro-pacing.mjs   # cold Chrome at 300, 64 and 4 Mbps
PHONE=1 node tools/check-intro-pacing.mjs # compact phone assets at 300, 64, 4 and 1.6 Mbps
PROFILES=recover,drop node tools/check-intro-pacing.mjs # change bandwidth during the transfer
URL_BASE=http://127.0.0.1:4192/ node tools/check-intro.mjs --watch
ONLY=mobile THROTTLE=3 node tools/check-loader.mjs  # 3 MB/s with 70 ms delay
WEBKIT=1 node tools/check-loader.mjs  # optional, requires Playwright WebKit with WebGPU
node tools/check-graphics.mjs        # Chrome adapter failures, 67% device loss, recovery and all five regions
WEBKIT=1 PHONE=1 node tools/check-graphics.mjs
node tools/check-mobile-startup.mjs  # fresh iPhone WebKit contexts, early and lens Skip, full film and interrupted startup
WISHES=1 ONLY=early,preflight,full node tools/check-mobile-startup.mjs # saved opt-in through Skip, recovery and the full film
FIREFOX=1 node tools/check-graphics.mjs  # desktop Firefox with a display and WebGPU
URL_BASE=http://127.0.0.1:4192/ node tools/check-load-errors.mjs  # failed terrain survey or shader
node tools/check-touch.mjs           # mobile gestures, High, rotation and device recovery
WEBKIT=1 node tools/check-touch.mjs
URL_BASE=http://127.0.0.1:4192/ node tools/check-encounters.mjs
URL_BASE=http://127.0.0.1:4192/ PHONE=1 node tools/check-encounters.mjs
URL_BASE=http://127.0.0.1:4192/ WEBKIT=1 node tools/check-encounters.mjs
node tools/check-visitor-targets.mjs  # resize while roadside actors compile on a phone
WEBKIT=1 node tools/check-visitor-targets.mjs
node tools/check-journey.mjs         # homepage, manual gears, paused replay and cruise
WEBKIT=1 node tools/check-journey.mjs --watch  # full film and the same checks on a touch layout
node tools/check-wishes.mjs          # local stills in recordings/daughter-wishes/
PHONE=1 node tools/check-wishes.mjs  # phone controls in both orientations
WEBKIT=1 node tools/check-wishes.mjs # Low quality, iPhone touch layout
NATIVE=1 PHONE=1 node tools/check-wishes.mjs # fallback without worker image transfers
node tools/check-wishes-stream.mjs   # held and damaged downloads, cancellation and retry
WEBKIT=1 node tools/check-wishes-stream.mjs
WISHES=1 node tools/check-journey.mjs # verify the pair through a gear change, 1984 and replay
node tools/wishes/clearance.mjs --full # 2,093 poses against the cabin and window trim
node tools/check-camera.mjs          # free look, roof, lane, presets and About
WEBKIT=1 node tools/check-camera.mjs
WEBKIT=1 PHONE= node tools/check-camera.mjs   # WebKit desktop
PHONE=1 node tools/check-camera.mjs          # Chrome touch
node tools/check-scenery.mjs         # moving bonnet frames on all three presets
WEBKIT=1 STRIDE=1 node tools/check-scenery.mjs
VIEW=6 OPEN=1 POSITIONS=305,5400,12124 OUT=.cache/drone node tools/check-scenery.mjs
node tools/check-sun.mjs             # check the solar disc against near and distant terrain
WEBKIT=1 node tools/check-sun.mjs

# Offline engine takes use the dev server and FFmpeg. Live shifts use the preview.
URL_BASE=http://127.0.0.1:4178/ node tools/check-engine.mjs
URL_BASE=http://127.0.0.1:4192/ node tools/check-shift.mjs
URL_BASE=http://127.0.0.1:4192/ TOUCH=1 node tools/check-shift.mjs
# Prefix any of the three commands above with WEBKIT=1 to test that engine.

# Check the HTTP cache across a full Chrome restart on the deployed build
URL_BASE=https://endlessroad-alps.vercel.app/ node tools/check-http-cache.mjs

# Matched 1080p film stills and moving-camera live samples
W=1920 N=48 PASS=film npm run film
W=1920 N=24 PASS=live node tools/lab.mjs --all
W=1920 N=24 SCALE=.5 PASS=reduced node tools/lab.mjs --sampling
node tools/sampling-study.mjs film live reduced --gallery

# Private comparisons require the study photographs on the development Mac
node tools/compare.mjs film live
node tools/south-island.mjs film live

# Survey masks, visibility, motion, resizing and frame pacing
node tools/check-ready.mjs
URL_BASE=http://localhost:4180/ node tools/check-load-errors.mjs
node tools/check-controls.mjs
node tools/check-manual.mjs                            # desktop controls and all seven cameras
node tools/check-return.mjs                            # parked far from the pass, then manual reset
node tools/check-launch.mjs                            # neutral, full revs, first and rear slip
CAR=spyder GL=1 DIRT=1 node tools/check-launch.mjs      # drive off road and launch on gravel
PHONE=1 node tools/check-manual.mjs                    # multitouch and rotation
PHONE=1 GL=1 CAR=spyder node tools/check-manual.mjs    # WebGL2 input parity
node tools/check-surfaces.mjs
RAW=1 node tools/check-surfaces.mjs
node tools/check-spray.mjs
URL_BASE=http://localhost:4180/ node tools/check-mirrors.mjs
URL_BASE=http://localhost:4180/ node tools/check-audio-clock.mjs
W=1920 N=324 node tools/check-sightlines.mjs
node tools/motion.mjs
node tools/resize.mjs
URL_BASE=http://localhost:4180/ N=109 NAME=inlet AUDIO=1 QUERY='s=8620&view=0&cruise=1' node tools/performance.mjs
node tools/cadence-report.mjs inlet
```

The film command updates the JPEG gallery in [film/](film/). The PNGs, timings and local comparisons go under `.cache/`. The game runs independently of the study photos and terrain generation tools. To reproduce the review movie, install FFmpeg and run `npm run reel` with the development server running.

The startup benchmark opens a fresh browser profile per run. It records time from navigation to 100% readiness, scene media bytes, terrain jobs, render and compute pipeline requests, and frame gaps after an immediate skip. Set `N` for the number of runs and `DRIVE` for the seconds to observe after each start. `MBPS` uses Chrome network emulation in megabits per second. `PHONE=1` uses a touch viewport on the host GPU.

The streaming check holds a lake download during Skip, blocks a required forest asset on a direct link and holds a shader during a camera switch. It also interrupts the film and chapter jumps, and simulates a failed detail upgrade on desktop. The readiness check resizes the window while a required shader compiles. The load error check simulates a missing height survey and a failed shader. Both errors should leave the cover in place with a message and stop the workers.

For a full lap use `N=1870 NAME=lap AUDIO=1 PIPELINES=1 QUERY='s=0&rolling&cruise=1&quality=high' node tools/performance.mjs`. The trace records where the browser requested each pipeline after startup, whether the request was asynchronous, and any long main-thread tasks. Run `node tools/cadence-report.mjs lap` for timing percentiles, distinct WebGPU canvas textures per second, overwrites, changes of sampling width, the minimum continuous road ahead and the radio tracks used. Physical display timings depend on the compositor and monitor.

With sound enabled, the game can also use audio device callbacks to wake the frame timer between browser updates. This is optional and does not change the mix, vehicle speed or shutter timing. The browser check runs with speaker output muted and exercises both this path and its fallback.

See [asset preparation](tools/ASSETS.md), [data and model credits](public/CREDITS.txt) and [third-party notices](public/THIRD-PARTY.txt).
