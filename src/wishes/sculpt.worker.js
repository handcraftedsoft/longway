import {passenger} from './outfit.js'
import {labradoodle} from './doodle.js'

// A single transfer for both figures. No per-frame messages or copies.
const parts={...passenger(),...labradoodle()}
const buffers=Object.values(parts).flatMap(part=>Object.values(part)
  .filter(ArrayBuffer.isView).map(a=>a.buffer))
self.postMessage(parts,buffers)
