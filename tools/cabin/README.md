# Cabin atlas authoring

The runtime only needs the KTX2 and trim files in `public/textures`. The tools here
are an offline authoring pipeline. Run them again after changing the topology,
part names, model simplification, or the order of the batched fittings.
`node --test tests/cabin-maps.test.mjs` exercises both car models and both
versions of the vertex stream.

## Rebuild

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

Inspect the PNG sheets and review the in-game checker before copying the four
`build/*-trim*.bin` files and twelve `build/*.ktx2` files into `public/textures`.
A fresh visibility bake can vary slightly with the ray samples.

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
