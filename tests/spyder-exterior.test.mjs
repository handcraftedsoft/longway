import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Box3,Ray,Vector3,Euler} from 'three'
import {coachwork,checkFaces} from './coachwork.mjs'
import car from '../src/valdora.json' with {type:'json'}

const {model,node,vertices,bounds}=await coachwork('valdora')
const near=(v,ref,tol=.0002)=>assert.ok(Math.abs(v-ref)<tol,v+' vs '+ref)
const size=b=>b.getSize(new Vector3())

test('Every face of the delivered GT, including the valance returns, survives quantisation',()=>{
  checkFaces(model)
})

test('Track, stance and overall dimensions agree with the car used by the simulation',()=>{
  for(const [end,track,z] of [['F',car.frontTrack,-1],['B',car.rearTrack,1]]){
    for(const [side,s] of [['L',-1],['R',1]]){
      const wheel=bounds('wheel'+side+end+'_tread')
      const c=wheel.getCenter(new Vector3())
      near(c.z,z*car.wheelbase*.5)
      near(c.x,s*track*.5)
      near(c.y,car.hub)
      near(size(wheel).y,2*car.tread)
    }
  }
  const body=bounds('shell_ivory'),trim=bounds('shell_chrome')
  near(size(body).x,car.width)
  near(trim.max.y,car.height,.007)
  near(size(trim).z,4.70,.018)
  assert.ok(trim.max.z>body.max.z)
})

test('The recess tapers and the lamps sit in the end chambers of the bow',()=>{
  const screen=vertices('shell_grilleSilver').map(v=>v.p)
  const edge=band=>new Box3().setFromPoints(screen.filter(band))
  const top=size(edge(p=>p.y>.497)).x,bottom=size(edge(p=>p.y<.394)).x
  assert.ok(top>1.312&&top<1.356)
  assert.ok(top-bottom>.069&&top-bottom<.104)
  const indicators=vertices('shell_amber').map(v=>v.p).filter(p=>p.z<-2)
  for(const s of [-1,1]){
    const lamp=new Box3().setFromPoints(indicators.filter(p=>p.x*s>0))
    assert.ok(size(lamp).x>.08&&size(lamp).y>.039)
    near(lamp.getCenter(new Vector3()).x,.57*s,.018)
  }
})

test('The pressed wings meet the valances without daylight through any of the four corners',()=>{
  const mesh=node('shell_ivory').getMesh().listPrimitives()[0]
  const index=mesh.getIndices().getArray(),xyz=vertices('shell_ivory').map(v=>v.p)
  for(const end of [-1,1]){
    const triangles=[]
    for(let i=0;i<index.length;i+=3){
      const a=xyz[index[i]],b=xyz[index[i+1]],c=xyz[index[i+2]]
      if(Math.min(a.z*end,b.z*end,c.z*end)<1.95||Math.min(a.y,b.y,c.y)>.46)continue
      if(Math.max(Math.abs(a.x),Math.abs(b.x),Math.abs(c.x))<.581)continue
      triangles.push([a,b,c])
    }
    const ray=new Ray(new Vector3(),new Vector3(0,0,-end)),point=new Vector3()
    for(const side of [-1,1])for(let k=0;k<10;k++){
      const y=(end<0?292:348)+k*11
      const band=triangles.filter(t=>t.some(p=>p.y*1000>=y)&&t.some(p=>p.y*1000<=y))
      for(let x=584;x<681;x++){
        ray.origin.set(x*side/1000,y/1000,2.6*end)
        assert.ok(band.some(([a,b,c])=>ray.intersectTriangle(a,b,c,false,point)),
          'Gap in the lower pressing at '+ray.origin.toArray())
      }
    }
  }
})

test('The raised lamps clear the wings and the two exhaust outlets end below the bumper',()=>{
  const {y,z,travel}=car.headlamps
  const pivot=new Vector3(0,y,z),axis=new Vector3(1,0,0)
  const lenses=vertices('reflectors_headlamp').map(({p})=>p.sub(pivot).applyAxisAngle(axis,travel).add(pivot))
  for(const side of [-1,1]){
    const raised=new Box3().setFromPoints(lenses.filter(p=>p.x*side>0))
    assert.ok(raised.min.y>.612&&raised.max.y<.798)
    assert.ok(raised.min.z<-2.083&&raised.max.z<-2.073)
    assert.ok(size(raised).x>.272)
  }
  const outlets=new Box3().setFromPoints(vertices('shell_chrome')
    .map(v=>v.p).filter(p=>p.y<.293&&p.z>2.21))
  assert.ok(outlets.max.z<bounds('shell_chrome').max.z)
  assert.ok(outlets.max.z>2.411&&size(outlets).x>.10)
})

test('The stem meets the back of the cabin mirror without piercing the glass',()=>{
  const stem=vertices('shell_rim').map(v=>v.p).filter(p=>Math.abs(p.x)<.014&&p.y>1.04&&p.y<1.09)
  assert.ok(stem.length>10)
  const {pitch,yaw,mount}=car.rearMirror
  const centre=new Vector3(...mount)
  const normal=new Vector3(0,0,1).applyEuler(new Euler(pitch,yaw,0,'YXZ'))
  const distance=p=>p.clone().sub(centre).dot(normal)
  const pane=vertices('mirrorGlass_mirror').map(v=>v.p).filter(p=>p.y>1)
  assert.ok(pane.length>=18)
  assert.ok(pane.every(p=>Math.abs(distance(p))<.0002))
  assert.ok(stem.every(p=>distance(p)<-.01))
})

test('All four brake and signal chambers clear the raised centre reflectors',()=>{
  for(const name of ['shell_amber','shell_ruby']){
    const mesh=node(name).getMesh().listPrimitives()[0]
    const normal=mesh.getAttribute('NORMAL')
    const visibility=mesh.getAttribute('COLOR_0')
    const corners=[[],[]]
    for(const [i,{p}] of vertices(name).entries()){
      if(p.z<2.414||Math.abs(p.y-.578)<.002||normal.getElement(i,[])[2]<.99)continue
      // A corner tucked under the reflector darkens the entire face
      // because the baked aperture interpolates across this pane.
      assert.ok(visibility.getElement(i,[])[2]>.75)
      corners[+(p.x>0)].push(p)
    }
    for(const pane of corners){
      assert.equal(pane.length,4)
      const b=new Box3().setFromPoints(pane)
      assert.ok(size(b).x>.17&&size(b).y>.039)
      assert.ok(pane.every(p=>Math.abs(p.x)-.083*(p.y-.578)>.512))
    }
  }
})

test('The piping sits proud of the turned hide and still touches all four cushions',()=>{
  const seam=vertices('shell_welt').map(v=>v.p)
  const leather=vertices('shell_tan').map(v=>v.p)
  for(const s of [-1,1])for(const back of [false,true]){
    const c=Math.cos(.234),b=Math.sin(.234)
    const cut=pts=>pts.filter(p=>Math.abs(p.x-.37*s)<.0005).map(p=>{
      if(!back)return [p.z,p.y]
      const y=p.y-.581,z=p.z-.526
      return [.210-y*c-z*b,.387+(y*b-z*c)/.846]
    }).filter(([u,h])=>u>.056&&u<.07&&h>.419&&h<.432)
    const [a,d]=cut(leather).sort(([u],[v])=>u-v)
    const width=Math.hypot(d[0]-a[0],d[1]-a[1])
    const profile=cut(seam).map(([u,h])=>((h-a[1])*(d[0]-a[0])-(u-a[0])*(d[1]-a[1]))/width)
    assert.ok(Math.max(...profile)>.003,'bead lost inside turned edge')
    assert.ok(Math.min(...profile)<0,'floating cord')
  }
})

test('The wing mirror has convex glass and a clear 88 mm aperture in front of the chrome stalk',()=>{
  const cup=new Vector3(...car.wingMirror.cup)
  const axis=new Vector3(...car.wingMirror.axis).normalize()
  function section(name){
    return vertices(name).map(v=>v.p.sub(cup)).filter(p=>p.length()<.064)
      .map(p=>({r:p.clone().cross(axis).length(),z:p.dot(axis)}))
  }
  const mount=section('shell_chrome').filter(v=>v.r<.044)
  const pane=section('mirrorGlass_mirror')
  assert.ok(mount.length>20&&mount.every(v=>v.z<-.004))
  assert.ok(pane.every(v=>v.z>.0066))
  assert.ok(pane.some(v=>v.r>.046&&v.z<.00697))
  assert.ok(pane.some(v=>v.r<.0001&&v.z>.00784))
})
