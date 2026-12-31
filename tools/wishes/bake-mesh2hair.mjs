// Offline mesh-2-hair baking pipeline for Endless Road v3 (Hair & Interior track).
// Uses @vibegameengine/plugin-mesh2hair (MIT) headlessly to convert chroma-keyed character busts
// (existing sofia.glb / portrait.glb OR any drop-in Tripo .GLB bust via --input) into real-time
// V-cambered hair cards (.glb) + 8-column multi-fiber strandStripAtlas (.webp) fitted 1:1 to our
// in-game head rigs — with ZERO studio-engine or React runtime dependencies in src/.
//
// Usage:
//   node tools/wishes/bake-mesh2hair.mjs --role sofia
//   node tools/wishes/bake-mesh2hair.mjs --role driver
//   node tools/wishes/bake-mesh2hair.mjs --role sofia --input /path/to/tripo-bust.glb
import { registerHooks } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import sharp from 'sharp'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

// Enable seamless extensionless TypeScript imports from the external mesh-2-hair clone (Node 24+)
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') || specifier.startsWith('/')) {
      const parent = context.parentURL ? path.dirname(fileURLToPath(context.parentURL)) : process.cwd()
      const base = path.resolve(parent, specifier)
      for (const cand of [base + '.ts', base + '.tsx', path.join(base, 'index.ts')]) {
        if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
          return { url: pathToFileURL(cand).href, shortCircuit: true }
        }
      }
    }
    return nextResolve(specifier, context)
  }
})

const MESH2HAIR_ROOT = process.env.MESH2HAIR_ROOT || '/Users/digital_den_agent/src/mesh-2-hair'
const THREE = await import(pathToFileURL(path.join(MESH2HAIR_ROOT, 'node_modules/three/build/three.module.js')).href)
const { GLTFLoader } = await import(pathToFileURL(path.join(MESH2HAIR_ROOT, 'node_modules/three/examples/jsm/loaders/GLTFLoader.js')).href)
const {
  Mesh2HairPipeline,
  applyPresetToConfig,
  bakeStrandStripAtlasPack,
  createDefaultPipelineConfig,
  createGroomExportFilter,
  inspectHairCardsGlbBytes
} = await import(pathToFileURL(path.join(MESH2HAIR_ROOT, 'packages/plugin-mesh2hair/src/mesh2hair/index.ts')).href)

await MeshoptDecoder.ready

const args = process.argv.slice(2)
const arg = (name, fallback = null) => {
  const i = args.indexOf(name)
  return i >= 0 && i + 1 < args.length ? args[i + 1] : fallback
}
const ROLE = arg('--role', 'sofia')
const EXTERNAL_INPUT = arg('--input', null)
const DEBUG_DIR = path.resolve('.cache/mesh2hair-spike')
fs.mkdirSync(DEBUG_DIR, { recursive: true })

// Decode an existing in-repo meshopt+webp GLB (sofia.glb or portrait.glb) into raw geometry + RGBA pixels
async function decodeGameGlb(glbPath) {
  const buf = fs.readFileSync(glbPath)
  const jlen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.slice(20, 20 + jlen).toString('utf8'))
  const binOff = 20 + jlen + 8

  function readBv(bvi) {
    const bv = gltf.bufferViews[bvi]
    const ext = bv.extensions?.EXT_meshopt_compression
    if (!ext) return buf.slice(binOff + (bv.byteOffset || 0), binOff + (bv.byteOffset || 0) + bv.byteLength)
    const src = new Uint8Array(buf.buffer, buf.byteOffset + binOff + (ext.byteOffset || 0), ext.byteLength)
    const dst = new Uint8Array(ext.count * ext.byteStride)
    MeshoptDecoder.decodeGltfBuffer(dst, ext.count, ext.byteStride, src, ext.mode, ext.filter || 'NONE')
    return Buffer.from(dst.buffer)
  }

  function readAcc(ai) {
    const a = gltf.accessors[ai]
    const raw = readBv(a.bufferView)
    const bv = gltf.bufferViews[a.bufferView]
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength)
    const cSize = a.componentType === 5126 ? 4 : (a.componentType === 5123 || a.componentType === 5122 ? 2 : 1)
    const step = bv.byteStride || (comps * cSize)
    const off = a.byteOffset || 0
    const out = new Float32Array(a.count * comps)
    for (let i = 0; i < a.count; i++) {
      const b = off + i * step
      for (let c = 0; c < comps; c++) {
        let v
        if (a.componentType === 5126) v = dv.getFloat32(b + c * 4, true)
        else if (a.componentType === 5123) v = dv.getUint16(b + c * 2, true) / (a.normalized ? 65535 : 1)
        else if (a.componentType === 5122) v = dv.getInt16(b + c * 2, true) / (a.normalized ? 32767 : 1)
        else if (a.componentType === 5121) v = dv.getUint8(b + c) / (a.normalized ? 255 : 1)
        else v = dv.getInt8(b + c) / (a.normalized ? 127 : 1)
        out[i * comps + c] = v
      }
    }
    return { arr: out, count: a.count, comps }
  }

  const prim = gltf.meshes[0].primitives[0]
  const pos = readAcc(prim.attributes.POSITION)
  const nrm = prim.attributes.NORMAL != null ? readAcc(prim.attributes.NORMAL) : null
  const uv = readAcc(prim.attributes.TEXCOORD_0)
  const idxAcc = gltf.accessors[prim.indices]
  const idxRaw = readBv(idxAcc.bufferView)
  const fullIdx = idxAcc.componentType === 5123
    ? new Uint16Array(idxRaw.buffer, idxRaw.byteOffset, idxAcc.count)
    : new Uint32Array(idxRaw.buffer, idxRaw.byteOffset, idxAcc.count)
  const coarse = gltf.nodes?.[0]?.extras?.coarse || 0
  const idx = coarse > 0 && coarse < fullIdx.length ? fullIdx.slice(coarse) : fullIdx

  const texRef = gltf.materials[0].pbrMetallicRoughness.baseColorTexture.index
  const tex = gltf.textures[texRef]
  const imgIdx = tex.extensions?.EXT_texture_webp?.source ?? tex.source
  const imgBv = gltf.bufferViews[gltf.images[imgIdx].bufferView]
  const imgRaw = buf.slice(binOff + (imgBv.byteOffset || 0), binOff + (imgBv.byteOffset || 0) + imgBv.byteLength)
  const { data: rgba, info } = await sharp(imgRaw).resize(1024, 1024, { fit: 'fill' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { pos: pos.arr, nrm: nrm?.arr || null, uv: uv.arr, idx, rgba: new Uint8ClampedArray(rgba), w: info.width, h: info.height }
}

// Rasterize a triangle in UV space into a per-pixel flag buffer (1 = skin/chroma, 2 = hair)
function markUvTri(buf, w, h, u0, v0, u1, v1, u2, v2, val) {
  const x0 = u0 * (w - 1), y0 = v0 * (h - 1)
  const x1 = u1 * (w - 1), y1 = v1 * (h - 1)
  const x2 = u2 * (w - 1), y2 = v2 * (h - 1)
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)) - 1)
  const maxX = Math.min(w - 1, Math.ceil(Math.max(x0, x1, x2)) + 1)
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)) - 1)
  const maxY = Math.min(h - 1, Math.ceil(Math.max(y0, y1, y2)) + 1)
  const denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
  if (Math.abs(denom) < 1e-6) return
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / denom
      const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / denom
      const c = 1 - a - b
      if (a >= -0.02 && b >= -0.02 && c >= -0.02) {
        const o = y * w + x
        // Hair (2) stays intact if pixel is strictly hair; skin/clothing (1) wins over unset (0)
        if (val === 2 || buf[o] === 0) buf[o] = val
      }
    }
  }
}

// Build a clean chroma-keyed bust Group facing +Z for Mesh2HairPipeline from sofia.glb or portrait.glb
async function buildChromaKeyedGameBust(role) {
  const srcPath = role === 'sofia' ? 'public/models/sofia.glb' : 'public/models/portrait.glb'
  const { pos, uv, idx, rgba, w, h } = await decodeGameGlb(srcPath)
  const nVerts = pos.length / 3
  const rot180 = role === 'sofia' // sofia.glb faces -Z -> rotate +180 deg Y so she faces +Z for mesh-2-hair

  const outPos = new Float32Array(pos.length)
  for (let i = 0; i < nVerts; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
    outPos[i * 3] = rot180 ? -x : x
    outPos[i * 3 + 1] = y
    outPos[i * 3 + 2] = rot180 ? -z : z
  }

  function sampleSrgb(u, v) {
    const px = Math.min(w - 1, Math.max(0, Math.round(u * (w - 1))))
    const py = Math.min(h - 1, Math.max(0, Math.round(v * (h - 1))))
    const o = (py * w + px) * 4
    return [rgba[o], rgba[o + 1], rgba[o + 2]]
  }

  // Classify every triangle cleanly into HAIR (2) vs CHROMA-GREEN SKIN/CLOTHING (1)
  const pixelMask = new Uint8Array(w * h)
  let hairTris = 0, skinTris = 0
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2]
    // Centroid in ORIGINAL model coordinates (mm for sofia, m for portrait)
    const cx = (pos[a * 3] + pos[b * 3] + pos[c * 3]) / 3
    const cy = (pos[a * 3 + 1] + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3
    const cz = (pos[a * 3 + 2] + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3
    const cu = (uv[a * 2] + uv[b * 2] + uv[c * 2]) / 3
    const cv = (uv[a * 2 + 1] + uv[b * 2 + 1] + uv[c * 2 + 1]) / 3
    const [r, g, bl] = sampleSrgb(cu, cv)
    let isHair = false
    if (role === 'sofia') {
      const mx = cx * 1000, my = cy * 1000, mz = cz * 1000
      // Exclude crimson bow, cream cable-knit cardigan, blue denim overalls, face/eyes/lips/neck
      const isBow = mx > 28 && mx < 94 && my > 34 && my < 92 && mz > -76 && mz < 6 && (r - g > 28)
      const isCreamCardigan = r > 185 && g > 168 && bl > 145
      const isBlueDenim = bl > g - 6 && bl > 55 && r < 145
      const isSkinBright = r > 175 && g > 125 && bl > 98 && (r - bl > 18) && mz < -30 && my < 60 && Math.abs(mx) < 58
      const inFaceCore = Math.abs(mx) < 52 && my > -76 && my < 54 && mz < -34
      const inNeckFront = Math.abs(mx) < 38 && my < -56 && mz < -10
      // Hair zone: crown (y>54), sides (|x|>50), back (z>-16), down to shoulder curl tips (y>-158),
      // with brown/blonde hair pigment (warm r > bl + 12, not bright cream sweater or blue denim or red bow)
      const inHairGeo = my > -158 && (my > 54 || Math.abs(mx) > 49 || mz > -18)
      const isHairPigment = r > 52 && r < 192 && (r - bl > 14) && (g - bl > 4) && !isCreamCardigan && !isBlueDenim
      // Include the sculpted bow area as hair so mesh-2-hair builds a continuous curl bed UNDER SofiaRedBow!
      isHair = (inHairGeo && (isHairPigment || isBow)) && !inFaceCore && !isSkinBright && !inNeckFront
    } else {
      // Driver portrait.glb (+Z forward, y: 0..0.263 m): hair sits on crown (y>0.184) and back/sides (z<0.015 & y>0.105)
      // with dark brown hair pigment (r < 115, not pinkish skin r > 130)
      const inHairGeo = (cy > 0.182 && cz < 0.088) || (cz < 0.022 && cy > 0.108) || (Math.abs(cx) > 0.068 && cy > 0.135 && cz < 0.048)
      const inFaceCore = cz > 0.042 && cy < 0.184 && Math.abs(cx) < 0.072
      const isDarkHair = r < 120 && g < 98 && bl < 82 && (r + g + bl) > 20
      isHair = inHairGeo && isDarkHair && !inFaceCore
    }
    if (isHair) hairTris++
    else skinTris++
    markUvTri(pixelMask, w, h, uv[a * 2], uv[a * 2 + 1], uv[b * 2], uv[b * 2 + 1], uv[c * 2], uv[c * 2 + 1], isHair ? 2 : 1)
  }
  console.log(`[${role}] Classified triangles: hair=${hairTris}, chromaSkin=${skinTris} (${(100 * hairTris / (hairTris + skinTris)).toFixed(1)}% hair)`)

  // Paint all non-hair pixels to vivid chroma-key green (#16E038), and subtly lift Sofia's hair texture
  // toward warm honey-blonde matching 2026-12-30-girl-portrait-TARGET.png!
  const keyed = new Uint8ClampedArray(rgba.length)
  for (let i = 0; i < w * h; i++) {
    const o = i * 4
    if (pixelMask[i] === 2) {
      if (role === 'sofia') {
        // Warm golden honey-blonde lift preserving directional strand contrast (neutralize crimson bow dye into honey!)
        const isRedDye = (rgba[o] - rgba[o + 1]) > 26 && rgba[o] > 90
        if (isRedDye) {
          keyed[o] = 212; keyed[o + 1] = 172; keyed[o + 2] = 98; keyed[o + 3] = 255
        } else {
          keyed[o] = Math.min(255, Math.round(rgba[o] * 1.52 + 22))
          keyed[o + 1] = Math.min(255, Math.round(rgba[o + 1] * 1.42 + 16))
          keyed[o + 2] = Math.min(255, Math.round(rgba[o + 2] * 1.14 + 6))
          keyed[o + 3] = 255
        }
      } else {
        keyed[o] = rgba[o]
        keyed[o + 1] = rgba[o + 1]
        keyed[o + 2] = rgba[o + 2]
        keyed[o + 3] = 255
      }
    } else {
      keyed[o] = 22
      keyed[o + 1] = 224
      keyed[o + 2] = 56
      keyed[o + 3] = 255
    }
  }

  await sharp(Buffer.from(keyed), { raw: { width: w, height: h, channels: 4 } })
    .resize(512, 512)
    .jpeg({ quality: 88 })
    .toFile(path.join(DEBUG_DIR, `${role}_chromakey_tex.jpg`))

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(outPos, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2))
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1))
  geo.computeVertexNormals()

  const tex = new THREE.DataTexture(keyed, w, h, THREE.RGBAFormat)
  tex.flipY = false
  tex.colorSpace = THREE.SRGBColorSpace
  tex.needsUpdate = true

  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.7 })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.name = `${role}_chromakey`
  const group = new THREE.Group()
  group.add(mesh)
  group.updateMatrixWorld(true)
  return { group, rot180 }
}

// Load an external chroma-keyed GLB (e.g. a drop-in Tripo GLB) headlessly in Node via sharp
async function loadExternalGlb(glbPath) {
  const buf = fs.readFileSync(glbPath)
  const jlen = buf.readUInt32LE(12)
  const gltf = JSON.parse(buf.slice(20, 20 + jlen).toString('utf8'))
  const binOff = 20 + jlen + 8
  const decoded = []
  for (const img of (gltf.images || [])) {
    const bv = gltf.bufferViews[img.bufferView]
    const raw = buf.slice(binOff + (bv.byteOffset || 0), binOff + (bv.byteOffset || 0) + bv.byteLength)
    const { data, info } = await sharp(raw).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    decoded.push({ data: new Uint8ClampedArray(data), width: info.width, height: info.height })
  }
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.register(() => ({
    name: 'NodeSharpImageLoader',
    loadTexture(texIdx) {
      const t = gltf.textures[texIdx]
      const srcIdx = t.extensions?.EXT_texture_webp?.source ?? t.source
      const img = decoded[srcIdx]
      const tex = new THREE.DataTexture(img.data, img.width, img.height, THREE.RGBAFormat)
      tex.flipY = false
      tex.colorSpace = THREE.SRGBColorSpace
      tex.needsUpdate = true
      return Promise.resolve(tex)
    }
  }))
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  const res = await loader.parseAsync(ab, '')
  return { group: res.scene, rot180: false }
}

function align4(n) { return (n + 3) & ~3 }

// Write compact two-primitive binary glTF 2.0 (.glb) with core (Early-Z Pass A) + wisps (Pass B)
// sharing one vertex buffer (POSITION, NORMAL, TANGENT=strandTangent, TEXCOORD_0, _HAIR_DATA, COLOR_0)
function writeRuntimeHairGlb(outPath, payload) {
  const {
    positions, normals, tangents, uvs, hairData, colors,
    coreIndices, wispIndices, coarseCoreCount, coarseWispCount,
    boundsMin, boundsMax, meta
  } = payload

  const vertCount = positions.length / 3
  const IndexArray = vertCount > 65535 ? Uint32Array : Uint16Array
  const idxCompType = vertCount > 65535 ? 5125 : 5123
  const coreIdxArr = new IndexArray(coreIndices)
  const wispIdxArr = new IndexArray(wispIndices)

  const parts = [
    { bytes: new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength), target: 34962 },
    { bytes: new Uint8Array(normals.buffer, normals.byteOffset, normals.byteLength), target: 34962 },
    { bytes: new Uint8Array(tangents.buffer, tangents.byteOffset, tangents.byteLength), target: 34962 },
    { bytes: new Uint8Array(uvs.buffer, uvs.byteOffset, uvs.byteLength), target: 34962 },
    { bytes: new Uint8Array(hairData.buffer, hairData.byteOffset, hairData.byteLength), target: 34962 },
    { bytes: new Uint8Array(colors.buffer, colors.byteOffset, colors.byteLength), target: 34962 },
    { bytes: new Uint8Array(coreIdxArr.buffer, coreIdxArr.byteOffset, coreIdxArr.byteLength), target: 34963 },
    { bytes: new Uint8Array(wispIdxArr.buffer, wispIdxArr.byteOffset, wispIdxArr.byteLength), target: 34963 }
  ]
  let binLen = 0
  for (const p of parts) { p.offset = binLen; binLen = align4(binLen + p.bytes.byteLength) }
  const bin = new Uint8Array(binLen)
  for (const p of parts) bin.set(p.bytes, p.offset)

  const gltf = {
    asset: { version: '2.0', generator: 'EndlessRoad mesh-2-hair baker (MIT @vibegameengine/plugin-mesh2hair)' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{
      name: meta.role === 'sofia' ? 'SofiaHairMesh2Hair' : 'DriverHairMesh2Hair',
      mesh: 0,
      extras: { ...meta, coarseCoreCount, coarseWispCount }
    }],
    meshes: [{
      name: meta.role === 'sofia' ? 'SofiaHairCards' : 'DriverHairCards',
      extras: { ...meta, coarseCoreCount, coarseWispCount },
      primitives: [
        {
          attributes: { POSITION: 0, NORMAL: 1, TANGENT: 2, TEXCOORD_0: 3, _HAIR_DATA: 4, COLOR_0: 5 },
          indices: 6,
          mode: 4
        },
        {
          attributes: { POSITION: 0, NORMAL: 1, TANGENT: 2, TEXCOORD_0: 3, _HAIR_DATA: 4, COLOR_0: 5 },
          indices: 7,
          mode: 4
        }
      ]
    }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vertCount, type: 'VEC3', min: boundsMin, max: boundsMax },
      { bufferView: 1, componentType: 5126, count: vertCount, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: vertCount, type: 'VEC4' },
      { bufferView: 3, componentType: 5126, count: vertCount, type: 'VEC2' },
      { bufferView: 4, componentType: 5126, count: vertCount, type: 'VEC4' },
      { bufferView: 5, componentType: 5126, count: vertCount, type: 'VEC3' },
      { bufferView: 6, componentType: idxCompType, count: coreIdxArr.length, type: 'SCALAR' },
      { bufferView: 7, componentType: idxCompType, count: wispIdxArr.length, type: 'SCALAR' }
    ],
    bufferViews: parts.map((p) => ({
      buffer: 0, byteOffset: p.offset, byteLength: p.bytes.byteLength, target: p.target
    })),
    buffers: [{ byteLength: binLen }]
  }

  const jsonStr = JSON.stringify(gltf)
  const jsonBytesRaw = Buffer.from(jsonStr, 'utf8')
  const jsonPad = align4(jsonBytesRaw.length)
  const jsonBuf = Buffer.alloc(jsonPad, 0x20)
  jsonBytesRaw.copy(jsonBuf)

  const totalLen = 12 + 8 + jsonPad + 8 + binLen
  const out = Buffer.alloc(totalLen)
  out.writeUInt32LE(0x46546c67, 0) // glTF
  out.writeUInt32LE(2, 4)
  out.writeUInt32LE(totalLen, 8)
  out.writeUInt32LE(jsonPad, 12)
  out.writeUInt32LE(0x4e4f534a, 16) // JSON
  jsonBuf.copy(out, 20)
  const binHeader = 20 + jsonPad
  out.writeUInt32LE(binLen, binHeader)
  out.writeUInt32LE(0x004e4942, binHeader + 4) // BIN\0
  Buffer.from(bin).copy(out, binHeader + 8)
  fs.writeFileSync(outPath, out)
  return totalLen
}

// ============================================================================
// Run mesh-2-hair pipeline for target role
// ============================================================================
const tStart = performance.now()
const loaded = EXTERNAL_INPUT
  ? await loadExternalGlb(EXTERNAL_INPUT)
  : await buildChromaKeyedGameBust(ROLE)

const pipeline = new Mesh2HairPipeline()
pipeline.setSource(loaded.group, `${ROLE}_bust`)
pipeline.setUnfittedExportFrame('sourceMesh')

let cfg = createDefaultPipelineConfig()
if (ROLE === 'sofia') {
  cfg = applyPresetToConfig(cfg, 'natural')
  cfg.segmentation.characterArchetype = 'female'
  cfg.segmentation.hairstyleType = 'longFemale'
  cfg.segmentation.facialHairMode = 'none'
  cfg.segmentation.enableScalpHair = 'on'
  cfg.segmentation.enableMustache = 'off'
  cfg.segmentation.enableBeard = 'off'
  cfg.segmentation.enableStubble = 'off'
  cfg.segmentation.enableEyebrows = 'off'
  cfg.segmentation.useChromaKey = true
  cfg.segmentation.chromaThreshold = 0.14
  cfg.segmentation.chromaSpillSuppression = 0.94
  cfg.segmentation.useAccessoryKey = false

  // Shoulder-length honey-blonde loose natural ringlet curls matching 2026-12-30-girl-portrait-TARGET.png:
  // Lower silhouetteLock (0.62) + rich curlAmount (0.44) + curlFrequency (2.15) creates bouncy ringlets ALL AROUND
  // (back, sides & crown — zero straight-broom back split!) while L=18 & 340 target cards cut GPU cost by ~45%!
  cfg.trace.generationMethod = 'macroLocks'
  cfg.trace.seed = 19690912
  cfg.trace.strandCount = 15000
  cfg.trace.strandLength = 0.245
  cfg.trace.segments = 22
  cfg.trace.rootDepth = 0.92
  cfg.trace.volumeFill = 0.90
  cfg.trace.autoCleanInterior = true
  cfg.trace.underfillRefinement = 0.0
  cfg.trace.scalpUnderlayerRatio = 0.0
  cfg.trace.rootShingling = 0.90
  cfg.trace.silhouetteLock = 0.62
  cfg.trace.clumping = 0.56
  cfg.trace.lockRoundness = 0.84
  cfg.trace.lockInternalDisarray = 0.42
  cfg.trace.lockRootLift = 0.04
  cfg.trace.curlAmount = 0.44
  cfg.trace.curlFrequency = 2.15
  cfg.trace.tipFlyaways = 0.16
  cfg.trace.textureFlowWeight = 0.56
} else {
  cfg = applyPresetToConfig(cfg, 'natural')
  cfg.segmentation.characterArchetype = 'male'
  cfg.segmentation.hairstyleType = 'shortMedium'
  cfg.segmentation.facialHairMode = 'none'
  cfg.segmentation.enableScalpHair = 'on'
  cfg.segmentation.enableMustache = 'off'
  cfg.segmentation.enableBeard = 'off'
  cfg.segmentation.enableStubble = 'off'
  cfg.segmentation.enableEyebrows = 'off'
  cfg.segmentation.useChromaKey = true
  cfg.segmentation.chromaThreshold = 0.14
  cfg.segmentation.chromaSpillSuppression = 0.94
  cfg.segmentation.useAccessoryKey = false

  // Classic late-1960s short tousled dark espresso men's hair
  cfg.trace.generationMethod = 'flowField'
  cfg.trace.seed = 19690511
  cfg.trace.strandCount = 8500
  cfg.trace.strandLength = 0.105
  cfg.trace.segments = 14
  cfg.trace.rootDepth = 0.92
  cfg.trace.volumeFill = 0.84
  cfg.trace.autoCleanInterior = true
  cfg.trace.scalpUnderlayerRatio = 0.36
  cfg.trace.rootShingling = 0.86
  cfg.trace.silhouetteLock = 0.84
  cfg.trace.clumping = 0.48
  cfg.trace.lockRoundness = 0.70
  cfg.trace.lockInternalDisarray = 0.52
  cfg.trace.lockRootLift = 0.44
  cfg.trace.curlAmount = 0.15
  cfg.trace.curlFrequency = 1.9
  cfg.trace.tipFlyaways = 0.20
  cfg.trace.textureFlowWeight = 0.62
}

const out = pipeline.run(cfg)
const sem = out.volume.semantics
console.log(`[${ROLE}] mesh-2-hair run complete:`, {
  strands: out.strands.strandCount,
  pointsPerStrand: out.strands.pointsPerStrand,
  method: out.strands.resolvedGenerationMethod,
  archetype: sem.resolvedArchetype,
  hairstyle: sem.resolvedHairstyle,
  craniumCenter: sem.craniumCenter.map(v => +v.toFixed(3)),
  craniumRadii: sem.craniumRadii.map(v => +v.toFixed(3)),
  timings: Object.fromEntries(Object.entries(out.timings).map(([k, v]) => [k, Math.round(v)]))
})

const L = ROLE === 'sofia' ? 18 : 8
const C = 2
const cardsConfig = ROLE === 'sofia'
  ? { targetCardCount: 340, atlasSize: 1024, lengthSegments: L, crossSegments: C, alphaCutoff: 0.24, widthScale: 1.32 }
  : { targetCardCount: 280, atlasSize: 1024, lengthSegments: L, crossSegments: C, alphaCutoff: 0.22, widthScale: 1.34 }

const cards = pipeline.exportHairCardsGlbBytes({
  geoConfig: cfg.geometry,
  allowedGroups: createGroomExportFilter('scalpOnly'),
  hairCardsConfig: cardsConfig
})
console.log(`[${ROLE}] hairCardsExporter:`, cards.metrics)

const stripAtlas = bakeStrandStripAtlasPack(cards.atlases, { columns: 8, width: 1024, height: 1024 })
fs.writeFileSync(path.join(DEBUG_DIR, `${ROLE}_strip_alpha.png`), stripAtlas.alphaPng)
fs.writeFileSync(path.join(DEBUG_DIR, `${ROLE}_cards_raw_color.png`), cards.atlases.colorAlphaPng)

// Pack crisp 8-column strip atlas into a single RGBA WebP (R=depth, G=creviceAO, B=flowX, A=alpha)
// Keep G lifted on thin outer alpha fringes so alpha-tested card edges NEVER get dark outlines!
const atlasW = stripAtlas.width, atlasH = stripAtlas.height
const packedRgba = Buffer.alloc(atlasW * atlasH * 4)
for (let i = 0; i < atlasW * atlasH; i++) {
  const o = i * 4
  const d = stripAtlas.depthRgba[o]
  const a = stripAtlas.alphaRgba[o]
  const fx = stripAtlas.flowRgba[o]
  packedRgba[o] = Math.min(255, Math.round(52 + d * 0.80))
  packedRgba[o + 1] = Math.min(255, Math.round(78 + d * 0.70))
  packedRgba[o + 2] = fx
  packedRgba[o + 3] = a
}
const outAtlasPath = ROLE === 'sofia' ? 'public/textures/sofia-hair-strip.webp' : 'public/textures/driver-hair-strip.webp'
await sharp(packedRgba, { raw: { width: atlasW, height: atlasH, channels: 4 } })
  .webp({ quality: 92, alphaQuality: 96, effort: 5 })
  .toFile(outAtlasPath)

// Inspect exported cards GLB buffers and post-process into exact 1:1 game head coordinates
const parsed = inspectHairCardsGlbBytes(cards.glbBytes)
const rows = L + 1
const cols = C + 1
const vertsPerCard = rows * cols
const nCards = Math.floor((parsed.positions.length / 3) / vertsPerCard)
const totalVerts = nCards * vertsPerCard

const headCenter = ROLE === 'sofia' ? [0, 0.008, -0.015] : [0, 0.165, -0.008]
const headRadii = ROLE === 'sofia' ? [0.056, 0.075, 0.066] : [0.084, 0.095, 0.104]

// Optional landmark transform ONLY for external drop-in Tripo GLBs (existing sofia/portrait use exact 1:1 sourceMesh!)
let extScale = [1, 1, 1], extSrcCenter = [0, 0, 0], extDstCenter = [0, 0, 0]
const useLandmarkFit = Boolean(EXTERNAL_INPUT)
if (useLandmarkFit) {
  const normScale = out.surface.normalizationScale
  const normOff = out.surface.normalizationOffset
  const sc = sem.craniumCenter, sr = sem.craniumRadii
  extSrcCenter = [
    sc[0] / normScale - normOff[0],
    sc[1] / normScale - normOff[1],
    sc[2] / normScale - normOff[2]
  ]
  extScale = [
    headRadii[0] / (sr[0] / normScale),
    headRadii[1] / (sr[1] / normScale),
    headRadii[2] / (sr[2] / normScale)
  ]
  extDstCenter = headCenter
}

const positions = new Float32Array(totalVerts * 3)
const normals = new Float32Array(totalVerts * 3)
const tangents = new Float32Array(totalVerts * 4)
const uvs = new Float32Array(totalVerts * 2)
const hairData = new Float32Array(totalVerts * 4)
const colors = new Float32Array(totalVerts * 3)

const flipXZ = loaded.rot180 || (useLandmarkFit && ROLE === 'sofia')
const cardShellDepths = new Float32Array(nCards)
const cardKeep = new Uint8Array(nCards).fill(1)

// Pass 1: transform positions/normals, compute per-card mean radial shellDepth & despilled melanin color
const P = out.strands.pointsPerStrand
for (let ci = 0; ci < nCards; ci++) {
  const vBase = ci * vertsPerCard
  let rSum = 0
  let faceBadVerts = 0

  // Average despilled linear melanin color from the card's source strands
  const summary = cards.cards[ci]
  const sIds = summary?.strandIndices || []
  let cr = 0, cg = 0, cb = 0, cn = 0
  for (let k = 0; k < Math.min(24, sIds.length); k++) {
    const s = sIds[k]
    const mid = (s * P + Math.floor(P * 0.45)) * 3
    cr += out.strands.colors[mid]
    cg += out.strands.colors[mid + 1]
    cb += out.strands.colors[mid + 2]
    cn++
  }
  const baseR = cn > 0 ? Math.min(1, Math.max(0.01, cr / cn)) : (ROLE === 'sofia' ? 0.56 : 0.04)
  const baseG = cn > 0 ? Math.min(1, Math.max(0.01, cg / cn)) : (ROLE === 'sofia' ? 0.39 : 0.03)
  const baseB = cn > 0 ? Math.min(1, Math.max(0.01, cb / cn)) : (ROLE === 'sofia' ? 0.16 : 0.02)

  // Deterministic card seed in [0, 1)
  const seed = (((ci * 2654435761) >>> 0) % 10000) / 10000
  // Pick one of 8 crisp stripAtlas columns (with 2-texel margin against mip bleed!)
  const stripCol = ci % 8
  const colU0 = stripCol / 8 + 2 / atlasW
  const colU1 = (stripCol + 1) / 8 - 2 / atlasW

  for (let r = 0; r < rows; r++) {
    const vLocal = r / L
    for (let c = 0; c < cols; c++) {
      const vi = vBase + r * cols + c
      const p3 = vi * 3
      let px = parsed.positions[p3]
      let py = parsed.positions[p3 + 1]
      let pz = parsed.positions[p3 + 2]
      let nx = parsed.normals[p3]
      let ny = parsed.normals[p3 + 1]
      let nz = parsed.normals[p3 + 2]

      if (useLandmarkFit) {
        const dx = px - extSrcCenter[0], dy = py - extSrcCenter[1], dz = pz - extSrcCenter[2]
        px = extDstCenter[0] + (flipXZ ? -dx : dx) * extScale[0]
        py = extDstCenter[1] + dy * extScale[1]
        pz = extDstCenter[2] + (flipXZ ? -dz : dz) * extScale[2]
        if (flipXZ) { nx = -nx; nz = -nz }
      } else if (flipXZ) {
        px = -px; pz = -pz
        nx = -nx; nz = -nz
      }

      // Gentle anatomical eye/nose/mouth corridor pushout (never clips eyes, nose, or lips!)
      if (ROLE === 'sofia' && pz < -0.044 && py > -0.088 && py < 0.044) {
        const fy = (py + 0.020) / 0.084
        const halfW = 0.054 * Math.sqrt(Math.max(0.28, 1 - Math.min(0.95, fy * fy)))
        if (Math.abs(px) < halfW) {
          faceBadVerts++
          const side = px >= 0 ? 1 : -1
          px = side * (halfW + 0.002)
        }
      } else if (ROLE === 'driver') {
        if (pz > 0.040 && py < 0.180 && Math.abs(px) < 0.072) faceBadVerts++
        // +2.5 mm radial clearance over curved portrait.glb skull prevents chord-dip scalp islands in cabin-wide!
        const rdx = px - headCenter[0], rdy = py - headCenter[1], rdz = pz - headCenter[2]
        const rl = Math.hypot(rdx, rdy, rdz) || 1
        px += (rdx / rl) * 0.0025
        py += (rdy / rl) * 0.0025
        pz += (rdz / rl) * 0.0025
      }

      positions[p3] = px
      positions[p3 + 1] = py
      positions[p3 + 2] = pz
      const nl = Math.hypot(nx, ny, nz) || 1
      normals[p3] = nx / nl
      normals[p3 + 1] = ny / nl
      normals[p3 + 2] = nz / nl

      const uLocal = c / C
      uvs[vi * 2] = colU0 + (colU1 - colU0) * uLocal
      uvs[vi * 2 + 1] = vLocal

      const qx = (px - headCenter[0]) / headRadii[0]
      const qy = (py - headCenter[1]) / headRadii[1]
      const qz = (pz - headCenter[2]) / headRadii[2]
      rSum += Math.hypot(qx, qy, qz)

      hairData[vi * 4] = vLocal
      hairData[vi * 4 + 1] = 0.5 // filled after computing shellDepth range
      hairData[vi * 4 + 2] = seed
      hairData[vi * 4 + 3] = uLocal * 2 - 1

      colors[p3] = baseR
      colors[p3 + 1] = baseG
      colors[p3 + 2] = baseB
    }
  }

  // Drop stray short stub confetti cards on Sofia (<4.5 cm) and stray front-face cards on driver
  let arcLen = 0
  for (let r = 0; r < L; r++) {
    const a3 = (vBase + r * cols + 1) * 3
    const b3 = (vBase + (r + 1) * cols + 1) * 3
    arcLen += Math.hypot(positions[b3] - positions[a3], positions[b3 + 1] - positions[a3 + 1], positions[b3 + 2] - positions[a3 + 2])
  }
  if (ROLE === 'sofia' && arcLen < 0.045) cardKeep[ci] = 0
  if (ROLE === 'driver' && faceBadVerts > vertsPerCard * 0.35) cardKeep[ci] = 0
  cardShellDepths[ci] = rSum / vertsPerCard

  // Compute exact root-to-tip strand tangent along each strip's length rows (for Marschner R/TT/TRT!)
  for (let r = 0; r < rows; r++) {
    const rPrev = Math.max(0, r - 1)
    const rNext = Math.min(L, r + 1)
    for (let c = 0; c < cols; c++) {
      const vi = vBase + r * cols + c
      const vp = (vBase + rPrev * cols + c) * 3
      const vn = (vBase + rNext * cols + c) * 3
      let tx = positions[vn] - positions[vp]
      let ty = positions[vn + 1] - positions[vp + 1]
      let tz = positions[vn + 2] - positions[vp + 2]
      const tl = Math.hypot(tx, ty, tz) || 1
      tangents[vi * 4] = tx / tl
      tangents[vi * 4 + 1] = ty / tl
      tangents[vi * 4 + 2] = tz / tl
      tangents[vi * 4 + 3] = 1
    }
  }
}

// Normalize shellDepth across active cards to [0, 1] and split into Early-Z core (Pass A) + bounded outer wisps (Pass B)
const activeCards = []
let minR = Infinity, maxR = -Infinity
for (let ci = 0; ci < nCards; ci++) {
  if (!cardKeep[ci]) continue
  activeCards.push(ci)
  if (cardShellDepths[ci] < minR) minR = cardShellDepths[ci]
  if (cardShellDepths[ci] > maxR) maxR = cardShellDepths[ci]
}
const rSpan = Math.max(1e-4, maxR - minR)
for (const ci of activeCards) {
  const sd = Math.min(1, Math.max(0, (cardShellDepths[ci] - minR) / rSpan))
  cardShellDepths[ci] = sd
  const vBase = ci * vertsPerCard
  for (let k = 0; k < vertsPerCard; k++) {
    hairData[(vBase + k) * 4 + 1] = sd
  }
}

// Sort descending by shellDepth -> outermost cards become Pass B continuous-alpha wisps (capped <= 64 for Sofia / 48 for Driver!)
activeCards.sort((a, b) => cardShellDepths[b] - cardShellDepths[a])
const maxWisps = ROLE === 'sofia' ? Math.min(64, Math.round(activeCards.length * 0.22)) : Math.min(88, Math.round(activeCards.length * 0.30))
const wispCards = activeCards.slice(0, maxWisps).reverse() // innermost-to-outermost for back-to-front blending
const coreCards = activeCards.slice(maxWisps)              // outermost-to-innermost for Early-Z rejection!

const coreCoarse = [], coreFine = [], wispCoarse = [], wispFine = []
function pushCardTris(ci, coarseArr, fineArr, isCoarse) {
  const base = ci * vertsPerCard
  for (let r = 0; r < L; r++) {
    for (let c = 0; c < C; c++) {
      const i00 = base + r * cols + c
      const i10 = i00 + 1
      const i01 = base + (r + 1) * cols + c
      const i11 = i01 + 1
      fineArr.push(i00, i01, i10, i10, i01, i11)
      if (isCoarse) coarseArr.push(i00, i01, i10, i10, i01, i11)
    }
  }
}
for (let i = 0; i < coreCards.length; i++) pushCardTris(coreCards[i], coreCoarse, coreFine, i % 4 === 0)
for (let i = 0; i < wispCards.length; i++) pushCardTris(wispCards[i], wispCoarse, wispFine, i % 4 === 0)

let minX = Infinity, minY = Infinity, minZ = Infinity
let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
for (let i = 0; i < totalVerts; i++) {
  const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2]
  if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z
  if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z
}

const outGlbPath = ROLE === 'sofia' ? 'public/models/sofia-hair.glb' : 'public/models/driver-hair.glb'
const glbBytes = writeRuntimeHairGlb(outGlbPath, {
  positions, normals, tangents, uvs, hairData, colors,
  coreIndices: [...coreCoarse, ...coreFine],
  wispIndices: [...wispCoarse, ...wispFine],
  coarseCoreCount: coreCoarse.length,
  coarseWispCount: wispCoarse.length,
  boundsMin: [minX, minY, minZ],
  boundsMax: [maxX, maxY, maxZ],
  meta: {
    role: ROLE,
    source: EXTERNAL_INPUT ? path.basename(EXTERNAL_INPUT) : (ROLE === 'sofia' ? 'sofia.glb' : 'portrait.glb'),
    pipeline: '@vibegameengine/plugin-mesh2hair (MIT)',
    totalCards: activeCards.length,
    coreCards: coreCards.length,
    wispCards: wispCards.length,
    sourceStrands: out.strands.strandCount,
    lengthSegments: L,
    crossSegments: C,
    stripColumns: 8
  }
})

console.log(`[${ROLE}] WROTE ${outGlbPath} (${(glbBytes / 1024).toFixed(1)} KB) & ${outAtlasPath} (${(fs.statSync(outAtlasPath).size / 1024).toFixed(1)} KB) in ${((performance.now() - tStart) / 1000).toFixed(1)}s`)
console.log(`[${ROLE}] Summary: activeCards=${activeCards.length} (core=${coreCards.length}, wisps=${wispCards.length}), tris=${(coreFine.length + wispFine.length) / 3}, bounds=[${[minX, minY, minZ].map(v => v.toFixed(3))}]..[${[maxX, maxY, maxZ].map(v => v.toFixed(3))}]`)
