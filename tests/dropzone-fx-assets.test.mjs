import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {SHIPPED_MODELS,scanModelBrands,GENERIC_TRAFFIC_FILES} from '../src/dropzone/fx/models.js'
import {unmarked} from '../tools/brand-assets.mjs'

test('Shipped FX traffic models exist, stay unmarked, and use generic dz-fx names',()=>{
  assert.ok(GENERIC_TRAFFIC_FILES.length>=4)
  for(const file of GENERIC_TRAFFIC_FILES){
    assert.match(file,/^dz-fx-[a-z0-9-]+\.glb$/)
    const path='public/models/'+file
    assert.equal(existsSync(path),true,path)
    const data=readFileSync(path)
    unmarked('models/'+file,data)
    assert.deepEqual(scanModelBrands(data),[])
    assert.equal(data.readUInt32LE(0),0x46546c67)
  }
  assert.ok(SHIPPED_MODELS.airliner.endsWith('dz-fx-airliner.glb'))
})
