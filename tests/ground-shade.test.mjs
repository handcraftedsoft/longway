import test from 'node:test'
import assert from 'node:assert/strict'
import {Group,Vector3} from 'three/webgpu'
import {uniform} from 'three/tsl'
import {groundShade} from '../src/tyre-shadow.js'
import {PlayerDrive} from '../src/player-drive.js'
import {chassis} from '../src/automobile.js'
import {vehicleFrame} from '../src/turnoffs.js'
import {makeTile} from '../src/tiles.js'
import {originAt} from '../src/route.js'
import {groundMesh} from '../src/terrain-contact.js'
import standard from '../src/coachwork.json' with {type:'json'}
import roadster from '../src/valdora.json' with {type:'json'}

test('Turning under the one-lane deck keeps all four shadows at the tyre patches on the gravel',()=>{
  const ground=groundMesh(15,makeTile(15,true).ground)
  const shade=groundShade(uniform(new Vector3()))
  for(const spec of [undefined,roadster]){
    const shell=new Group()
    for(const name of ['wheel','upright'])for(const corner of ['LF','LB','RF','RB']){
      const part=new Group()
      part.name=name+corner
      shell.add(part)
    }
    const auto=chassis(new Group(),shell,spec)
    const d=new PlayerDrive(2790,spec),v=d.state
    d.terrain=ground
    const origin=v.origin=originAt(v.s)
    const {hub,tread}=spec??standard
    for(let i=0;i<8;i++){
      d.parkHere({offset:1.36,steer:i*Math.PI/4-d.road.yaw,level:2.42})
      for(let j=0;j<4;j++)d.tick(1/24,{})
      auto.position(v,vehicleFrame(v))
      auto.car.updateMatrixWorld()
      shade.update(auto.car,v)
      const extent=shade.wheels.value
      assert.equal(extent.w,1)
      for(const {steering,front} of auto.wheels){
        const bottom=new Vector3(0,-tread,0).applyMatrix4(steering.matrixWorld)
        const pad=ground(bottom.x,origin-bottom.z)
        assert.ok(Math.abs(pad-bottom.y-(tread-hub+.003))<.001)
        bottom.y=pad
        const p=bottom.sub(auto.car.position).applyMatrix3(shade.inverse.value)
        assert.ok(Math.abs(Math.abs(p.x)-(front?extent.x:extent.y))<.003)
        assert.ok(Math.abs(p.z-(front?-extent.z:extent.z))<.003)
        assert.ok(Math.abs(p.y)<.05)
        const roof=new Vector3(0,d.road.h-v.ground.base,0).applyMatrix3(shade.inverse.value)
        assert.ok(roof.y>2)
      }
    }
    d.recover()
    auto.position(v,vehicleFrame(v))
    shade.update(auto.car,v)
    assert.equal(shade.wheels.value.w,0)
  }
})
