import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3,Ray} from 'three/webgpu'
import {crossings,TILE,frame,route,section} from '../src/route.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {PlayerDrive} from '../src/player-drive.js'
import {makeTile} from '../src/tiles.js'
import {giveWay,throat} from '../src/bridge-profile.js'
import {sealHeight} from '../src/road-profile.js'
import {path,lanePosition} from '../src/turnoffs.js'
import spyder from '../src/valdora.json' with {type:'json'}

test('The terrace never hides the approaching bar at 70 metres or its legend at 95 metres',()=>{
  const eye=new PerspectiveCamera(40,16/9,.059,41000)
  const hit=new Vector3()
  for(const c of crossings.filter(c=>c.braided))for(const sign of [1,-1]){
    const s=(sign>0?c.from:c.to)-sign*giveWay
    const r=frame(s),off=-sign*4.45
    const plate=new Vector3(r.x+off,Math.max(r.h-.23,section(r,off).y)+1.294,-s)
    const {median,line}=throat(c,s)
    const x=(median+sign*(line+.061))*.5
    const a=route(s-1),b=route(s+1)
    const bar=new Vector3((a.x+b.x)/2+x,(a.h+b.h)/2+sealHeight(x)+.006,-s)
    const road=[]
    for(const id of new Set([Math.floor(s/TILE),Math.floor((s-sign*99)/TILE)])){
      const {p,idx}=makeTile(id,true).road
      const vertices=Array.from({length:p.length/3},(_,i)=>{
        const q=new Vector3().fromArray(p,3*i)
        q.z-=id*TILE
        return q
      })
      for(let i=0;i<idx.length;i+=3)road.push([vertices[idx[i]],vertices[idx[i+1]],vertices[idx[i+2]]])
    }
    assert.ok(road.length>0)
    for(const body of [undefined,spyder])for(const [target,distance] of [[bar,70],[plate,95]]){
      const v=new PlayerDrive(s-sign*distance,body,{rolling:true}).state
      v.offset=sign*1.5
      v.steer=sign>0?0:Math.PI
      frameCar(eye,v,new Director(2).frame(v,1/24,eye.aspect).shot)
      const origin=eye.position.clone()
      origin.z-=v.origin||0
      const ray=new Ray(origin,target.clone().sub(origin).normalize())
      for(const tri of road)if(ray.intersectTriangle(...tri,false,hit))
        assert.ok(origin.distanceTo(hit)>origin.distanceTo(target),'asphalt at '+(-hit.z)+' hides '+s+' from '+v.s)
    }
  }
})

test('Both manual Chase cameras see the crest and rear tyre above the instrument panel',()=>{
  const eye=new PerspectiveCamera(40,16/9,.059,41000)
  const line=path('pass',0)
  for(const body of [undefined,spyder]){
    const car=new PlayerDrive(0,body,{rolling:true}),director=new Director(1)
    for(let u=930;u<=1154;u+=.5){
      car.place('pass',u)
      const v=car.state
      frameCar(eye,v,director.frame(v,1/24,eye.aspect).shot)
      if(u<1100)continue
      const top=new Vector3(3464,600.56,-14853).project(eye)
      const r=line.at(u-1.14),q=lanePosition(r,v.offset)
      const wheel=new Vector3(q.x,r.h,-q.s).project(eye)
      assert.ok(top.x>.1&&top.x<.36&&top.y>.84&&top.y<.99,'tower at '+u)
      assert.ok(Math.abs(wheel.x)<.16&&wheel.y<-.45&&wheel.y>-.68,'tyres at '+u)
    }
  }
})
