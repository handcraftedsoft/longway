import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Matrix4,RenderTarget,PerspectiveCamera,PlaneGeometry,CircleGeometry,Vector3,Vector4} from 'three/webgpu'
import {horizontalMirror} from '../src/mirror.js'
import {mirrorPlane,wing} from '../src/rearview.js'

for(const [name,shape,w,h,yaw] of [
  ['interior',new PlaneGeometry(.19,.052),.19,.052,0],
  ['wing',new CircleGeometry(.0491,48),.0982,.0982,Math.atan2(wing.normal.x,wing.normal.z)]
])test('Projecting the '+name+' mirror recovers face coordinates at display resolution',()=>{
  for(const aspect of [1,16/9,2.41]){
    const camera=new PerspectiveCamera(58.5,aspect,.026,41000)
    camera.position.set(-.14,.037,2.54)
    camera.lookAt(0,0,2)
    camera.updateMatrixWorld()
    const frame=new Matrix4().makeRotationY(yaw).setPosition(.07,.13,2.09)
    const mvp=new Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(frame)
    const dst=new Float32Array(18).fill(73)
    mirrorPlane(dst,3,mvp,shape)
    const col=i=>new Vector3().fromArray(dst,3+4*i)
    for(const [u,v] of [[0,0],[-.28,.318],[.48,-.051],[-.057,-.467]]){
      const clip=new Vector4(u*w,v*h,0,1).applyMatrix4(mvp)
      const xy=col(2).addScaledVector(col(0),clip.x/clip.w).addScaledVector(col(1),clip.y/clip.w)
      assert.ok(Math.abs(xy.x/xy.z-u)<1e-6)
      assert.ok(Math.abs(xy.y/xy.z-v)<1e-6)
    }
    for(let j of [0,1,2,6,10,14,15,16,17])assert.equal(dst[j],73)
  }
})

test('An oblique lake mirror recovers distance beyond the reflecting plane at the hull and the ridge',()=>{
  const reflection=horizontalMirror({setRenderTarget(){},render(){}},true,{
    target:(w,h)=>new RenderTarget(w,h),draw:expose=>expose()
  })
  const camera=new PerspectiveCamera(43,16/9,.05,41000)
  const water=4.1
  for(const y of [.44,1.632,16,66])for(const angle of [-.35,-.213,.164]){
    camera.position.set(413,y+water,815)
    camera.lookAt(365,water+70*angle,748)
    reflection.draw(null,camera,water)
    const M=reflection.projection.value
    const origin=reflection.eye.value
    const clip=p=>new Vector4(p.x,p.y,p.z,1).applyMatrix4(M)
    const O=clip(origin)
    const surface=new Vector3(365,water,748)
    const P=clip(surface)
    const delta=surface.clone().sub(origin)
    for(const length of [.04,.36,2.043,12,84,5500]){
      const T=clip(surface.clone().addScaledVector(delta,length/delta.length()))
      const depth=T.z/T.w
      const ratio=(P.z-depth*P.w)/(O.z-depth*O.w)
      assert.ok(Math.abs(ratio-length/(length+delta.length()))<1e-8)
    }
  }
  reflection.image.dispose()
})
