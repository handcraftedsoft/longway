import {test} from 'node:test'
import assert from 'node:assert/strict'
import {liveCharts,requireDesktopHigh} from '../tools/high-textures.mjs'
import {picture} from '../src/picture.js'

test('A requested High preset cannot hide a capped road shadow allocation or a stale resize',t=>{
  const high=picture('high',false)
  const image=(width,height=width,depthOrArrayLayers=1)=>({texture:{width,height,depthOrArrayLayers}})
  const chart={value:image(high.sky,high.sky*15/32)}
  const level={node:{value:image(3072)}}
  const world={renderer:{backend:{get:binding=>binding}},views:{compact:false},
    cube:{texture:image(high.cube,high.cube,6)},sun:{levels:[null,level]},light:{skyChart:chart}}
  globalThis.window={endlessRoad:{quality:'high',rt:{world,profile:{scale:1}}}}
  t.after(()=>{delete globalThis.window})
  assert.throws(()=>requireDesktopHigh(liveCharts()),/3072/)
  level.node.value=image(high.sun)
  requireDesktopHigh(liveCharts())
  chart.value=image(2048,960)
  assert.throws(()=>requireDesktopHigh(liveCharts()),/2048/)
  chart.value=image(5120,2400)
  world.cube.texture=image(512)
  assert.throws(()=>requireDesktopHigh(liveCharts()),/cube/)
  world.cube.texture=image(512,512,6)
  window.endlessRoad.rt.profile.scale=.98
  assert.throws(()=>requireDesktopHigh(liveCharts()),/scale/)
})
