// Minimal ISO BMFF muxer for a single AVC video track.
// WebCodecs gives length-prefixed samples plus an avcC description; this
// wraps them in a playable MP4 without adding a third-party muxer.

function ascii(text) {
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i)
  return out
}

function u16(value) {
  return Uint8Array.of((value >>> 8) & 255, value & 255)
}

function u32(value) {
  return Uint8Array.of((value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255)
}

function concat(parts) {
  const size = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(size)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

function box(type, ...payloads) {
  const payload = concat(payloads)
  return concat([u32(8 + payload.length), ascii(type), payload])
}

function fullBox(type, version, flags, ...payloads) {
  return box(type, Uint8Array.of(version, (flags >>> 16) & 255, (flags >>> 8) & 255, flags & 255), ...payloads)
}

function asBytes(value) {
  if (!value) return new Uint8Array()
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
  return new Uint8Array(value)
}

function visualSampleEntry(width, height, description) {
  const avcC = box('avcC', asBytes(description))
  const compressor = new Uint8Array(32)
  return box(
    'avc1',
    new Uint8Array(6),
    u16(1),
    u16(0),
    u16(0),
    u32(0), u32(0), u32(0),
    u16(width),
    u16(height),
    u32(0x00480000),
    u32(0x00480000),
    u32(0),
    u16(1),
    compressor,
    u16(0x0018),
    u16(0xffff),
    avcC
  )
}

export function muxAvcMp4({
  description,
  samples = [],
  width = 1920,
  height = 1080,
  fps = 24
} = {}) {
  if (!samples.length) throw new Error('MP4 mux needs at least one sample')
  const desc = asBytes(description)
  if (!desc.length) throw new Error('MP4 mux needs an AVC decoder description')

  const timescale = Math.max(1, Math.round(fps) || 24)
  const sampleDelta = 1
  const duration = samples.length * sampleDelta
  const payloads = samples.map(sample => asBytes(sample.data))
  const mdatPayload = concat(payloads)

  const ftyp = box('ftyp', ascii('isom'), u32(0x200), ascii('isom'), ascii('iso2'), ascii('avc1'), ascii('mp41'))

  const mvhd = fullBox('mvhd', 0, 0,
    u32(0), u32(0),
    u32(timescale),
    u32(duration),
    u32(0x00010000),
    u16(0x0100),
    u16(0),
    u32(0), u32(0),
    u32(0x00010000), u32(0), u32(0),
    u32(0), u32(0x00010000), u32(0),
    u32(0), u32(0), u32(0x40000000),
    u32(0), u32(0), u32(0), u32(0), u32(0), u32(0),
    u32(2)
  )

  const tkhd = fullBox('tkhd', 0, 7,
    u32(0), u32(0),
    u32(1),
    u32(0),
    u32(duration),
    u32(0), u32(0),
    u16(0),
    u16(0),
    u16(0),
    u16(0),
    u32(0x00010000), u32(0), u32(0),
    u32(0), u32(0x00010000), u32(0),
    u32(0), u32(0), u32(0x40000000),
    u32(width << 16),
    u32(height << 16)
  )

  const mdhd = fullBox('mdhd', 0, 0,
    u32(0), u32(0),
    u32(timescale),
    u32(duration),
    u16(0x55c4),
    u16(0)
  )

  const hdlr = fullBox('hdlr', 0, 0,
    u32(0),
    ascii('vide'),
    u32(0), u32(0), u32(0),
    ascii('VideoHandler'),
    Uint8Array.of(0)
  )

  const vmhd = fullBox('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0))
  const dinf = box('dinf', fullBox('dref', 0, 0, u32(1), fullBox('url ', 0, 1)))
  const stsd = fullBox('stsd', 0, 0, u32(1), visualSampleEntry(width, height, desc))
  const stts = fullBox('stts', 0, 0, u32(1), u32(samples.length), u32(sampleDelta))
  const stsc = fullBox('stsc', 0, 0, u32(1), u32(1), u32(1), u32(1))
  const stsz = fullBox('stsz', 0, 0, u32(0), u32(samples.length), ...payloads.map(part => u32(part.length)))

  // Placeholder offsets; patched after the moov size is known.
  const stco = fullBox('stco', 0, 0, u32(samples.length), ...payloads.map(() => u32(0)))
  const stbl = box('stbl', stsd, stts, stsc, stsz, stco)
  const minf = box('minf', vmhd, dinf, stbl)
  const mdia = box('mdia', mdhd, hdlr, minf)
  const trak = box('trak', tkhd, mdia)
  const moov = box('moov', mvhd, trak)
  const mdat = box('mdat', mdatPayload)

  const file = concat([ftyp, moov, mdat])
  const mdatStart = ftyp.length + moov.length
  let cursor = mdatStart + 8
  // Search only inside moov so sample bytes cannot spoof the 'stco' fourcc.
  const stcoType = ascii('stco')
  let stcoAt = -1
  const moovEnd = ftyp.length + moov.length
  for (let i = ftyp.length; i < moovEnd - 4; i++) {
    if (file[i] === stcoType[0] && file[i + 1] === stcoType[1] && file[i + 2] === stcoType[2] && file[i + 3] === stcoType[3]) {
      stcoAt = i
      break
    }
  }
  if (stcoAt < 0) throw new Error('MP4 mux failed to place the chunk offset table')
  // stcoAt points at the fourcc. Skip version/flags and entry_count.
  const entryStart = stcoAt + 12
  for (let i = 0; i < payloads.length; i++) {
    file.set(u32(cursor), entryStart + i * 4)
    cursor += payloads[i].length
  }
  return file
}

export function mp4HasBoxes(bytes, names = ['ftyp', 'moov', 'mdat']) {
  const data = asBytes(bytes)
  const found = new Set()
  let offset = 0
  while (offset + 8 <= data.length) {
    const size = (data[offset] << 24) | (data[offset + 1] << 16) | (data[offset + 2] << 8) | data[offset + 3]
    const type = String.fromCharCode(data[offset + 4], data[offset + 5], data[offset + 6], data[offset + 7])
    if (size < 8) break
    found.add(type)
    offset += size
  }
  return names.every(name => found.has(name))
}
