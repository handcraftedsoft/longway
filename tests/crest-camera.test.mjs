import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three/webgpu'
import {Drive} from '../src/drive.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {path,lanePosition} from '../src/turnoffs.js'
import {surveyField} from '../src/italy/earthworks.js'

test('Chase clears the ploughed shoulder and eases the tower into view without losing the rear axle',()=>{
  const camera=new PerspectiveCamera(40,16/9,.059,41000)
  const director=new Director(1),car=new Drive(),line=path('pass',0)
  const field=surveyField(line),eye=camera.position
  let previous,fov
  for(let u=928;u<=1246;u+=.5){
    car.place('pass',u)
    const {shot,cut}=director.frame(car.state,1/24,camera.aspect)
    frameCar(camera,car.state,shot)
    const floor=field.closest(eye.x,-eye.z)
    assert.ok(floor.dist<3.67&&eye.y-floor.h>1.78,'snow bank at '+u)
    if(previous){
      assert.ok(!cut&&eye.distanceTo(previous)<.59,'jump at '+u)
      assert.ok(Math.abs(fov-camera.fov)<.1,'focal step at '+u)
    }
    previous=eye.clone()
    fov=camera.fov
    if(u>=1100&&u<=1154){
      const top=new Vector3(3464,600.56,-14853).project(camera)
      const r=line.at(u-1.14),q=lanePosition(r,car.state.offset)
      const wheel=new Vector3(q.x,r.h,-q.s).project(camera)
      assert.ok(top.x>.12&&top.x<.36&&top.y>.89&&top.y<1,'tower at '+u)
      assert.ok(Math.abs(wheel.x)<.16&&wheel.y<-.68&&wheel.y>-.83,'tyres at '+u)
    }
  }
})
