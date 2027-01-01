# Cabin atlas authoring

The runtime only needs the KTX2 and trim files in `public/textures`. The tools here
are an offline authoring pipeline. Run them again after changing the topology,
part names, model simplification, or the order of the batched fittings.
`node --test tests/cabin-maps.test.mjs` exercises both car models and both
versions of the vertex stream.

## Targa lighting and materials

The baked Targa reuses the two existing UV0 streams and instrument plates.
Use the following recipe for this car. The source pack below is only needed
to reconstruct the older artwork. See [LICENSES.md](LICENSES.md) for the
CC0 surface sources and the two material approximations.

On the Mac authoring host, start at the repository root. The build uses
Python 3.12, Blender 5.3.1 and its bundled Open Image Denoise library.
Use a new scratch directory. Preserve the unmodified game assets as inputs.

```sh
set -eu
root="$PWD"
tools="$root/tools/cabin"
mkdir -p .cache/v3
cd "$(mktemp -d "$root/.cache/v3/light.XXXXXXXX")"
npm install --prefix "$PWD" --no-save @napi-rs/canvas@1.2.1 @gpu-tex-enc/basis@1.16.4
uv venv --python 3.12 env
uv pip install --python env/bin/python -r "$tools/requirements.txt"
env/bin/python "$tools/stock.py"
node "$tools/targa-export.mjs"
env/bin/python "$tools/clearance.py"
env/bin/python "$tools/lightmap.py"
blender="$(realpath "$HOME/.local/bin/blender")"
bash "$HOME/bb_prompts/gates/gpu-lock.sh" "Targa Cycles" -- "$blender" \
  -b --factory-startup --python-exit-code 1 -P "$tools/cycles.py" -- 2048 512
env/bin/python "$tools/tailor.py"
DYLD_LIBRARY_PATH="$(dirname "$blender")/../Resources/lib" \
  env/bin/python "$tools/transfer.py" scenes/sky-2048-512 1024
env/bin/python "$tools/scans.py"
export BASISU="$PWD/node_modules/@gpu-tex-enc/basis/bin/darwin-arm64/basisu"
bash "$tools/compress.sh" targa "light grain dye nap"
```

Review the 16-bit AO, cavity, curvature and indirect images, UV coverage and
surface plates. Copy only `build/targa-light.bin`, the light and grain KTX2s
and both sizes of the Targa dye and nap KTX2s into `public/textures/`.
Test with `node --test tests/targa-bake.test.mjs tests/cabin-maps.test.mjs`.
Reassemble and rebake when the shell, rear return, seat profile, door furniture,
trim consolidation order or neutral positions change.

* The exporter assembles the game meshes in car metres. Wheels, lever and
  cushions use the actual game pivots. The fixed return uses the upright
  wheel and neutral boot as a reference pose. It travels with each part.
* The clearance check counts intersecting triangle pairs between each
  seat and the adjacent trim, door fittings and inner sill. It also
  estimates the gap from vertices to opposing faces in both directions.
  Recheck the selection if the upholstery topology changes.
* The original dye and nap cuts are pinned. UV1 uses a separate 2048 atlas
  with ten pixels of padding per side. A smaller set of UV2 cuts improves
  grain and stress seams on the close bolsters. The integer-triangle check
  runs on both streams. The transfer and bolster plates reduce to 1024.
* Cycles sees a unit sky, occluding body, fittings, floor and road. It
  integrates only indirect diffuse energy with matte material proxies,
  plus two visibility distances (470 and 18 mm) and mesh pointiness.
  Neither the direct sun nor moving people cast a baked shadow. The
  fixed open-roof model receives less sky return with the panel installed.
* OIDN cleans the floating-point maps with extended island edges. Padding
  is refilled before reduction. Linear light RG stores broad visibility
  and short-range cavity with a concavity correction. BA stores the square
  roots of red and blue diffuse return. Green is interpolated from them.
  Three applies these via indirect AO and irradiance only. Moving sun,
  specular response, glass and reflections are live.
* The close leather map stores normal XY in the UV0 tangent frame, dye
  modulation and local roughness. The scan crop follows the original
  grain direction, while compression and saddler's seams follow the actual
  cushion coordinates. There is no repeat projection.
* Compact, WebGL2 and uncompressed fallback paths use the 512 dye and nap
  plates, with reduced visibility in nap alpha. They omit the additional
  streams and close-up lighting maps. Only the selected car loads.

## Original UV0 and instrument authoring

Use the archived `20261231-2139-uv-sources` pack of nine unbranded Imagine plates.
Its manifest records the source artwork. Keep it outside the public build.
The cabin photos were visual references only. The example uses Apple Silicon,
the repo's installed Node dependencies, Python 3.12 and uv. Set PLATES to the
absolute path of the source pack before running from the repo root.

```sh
set -eu
tools="$PWD/tools/cabin"
mkdir -p .cache/v3
scratch="$(mktemp -d "$PWD/.cache/v3/trim.XXXXXXXX")"
cd "$scratch"
ln -s "${PLATES:?set PLATES to the source pack}" raw
npm install --prefix "$PWD" --no-save @napi-rs/canvas@1.2.1 @gpu-tex-enc/basis@1.16.4
uv venv --python 3.12 env
uv pip install --python env/bin/python -r "$tools/requirements.txt"
node "$tools/scan.mjs"
for step in layout verify bake paint enamel
do
  env/bin/python "$tools/$step.py"
done
BASISU="$PWD/node_modules/@gpu-tex-enc/basis/bin/darwin-arm64/basisu" bash "$tools/compress.sh"
```

Inspect the PNG sheets and review the in-game checker. Keep the baked Targa
dye, nap and additional streams together. The original dye and nap outputs of
this recipe apply only to the other car. A fresh visibility bake can vary
slightly with the ray samples.

## Data and coordinate conventions

* The scan assembles the real cabin parts and the reduced WebGL2 shell. Chart
  cuts follow panel edges. Curved and drilled pieces are relaxed before packing.
  The trim stream stores two normalized unsigned 16-bit coordinates per vertex,
  in geometry order. The origin is at the top left. WebGL2 has a separate
  vertex stream because simplification changes indexing.
* The layout reserves seven pixels per side at 2048 square. The verifier checks
  the quantized triangles for collapse and positive-area intersections on
  both meshes. The painter crops the appropriate source panel into each cut,
  follows its grain direction, and extends the border into the gutter.
* Dye is sRGB. Nap is linear and uses RG for tangent-space normal XY, B for
  roughness and A for occlusion. The bake casts 64 rays per vertex, with
  fittings assembled and the soft top and steering details handled separately.
  The shader reconstructs normal Z after filtering. Keep alpha when transcoding.
* The dials use a dedicated sRGB sheet. The enamel base is combined with the
  instrument print offline. Needles, mileage counters and signal lights still
  use the live instrument code. The phone versions share the normalized cuts
  and downsample the art before mip generation.
* Only the selected car is fetched. The compact and WebGL2 paths use the small
  atlases. Without a usable GPU block format the Basis worker decodes those
  small maps to RGBA with their authored mip chains.
