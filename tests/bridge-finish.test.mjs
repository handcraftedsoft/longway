import {test} from 'node:test'
import assert from 'node:assert/strict'
import {frame,TILE,LENGTH,crossings,section} from '../src/route.js'
import {bridges} from '../src/bridge.js'
import {bridgePlan,giveWay,girder,opening} from '../src/bridge-profile.js'

test('Each red GIVE WAY legend is centred and readable inside its white enamel panel',()=>{
  for(const compact of [false,true])for(const c of crossings)for(const dir of [-1,1]){
    const s=(dir>0?c.from:c.to)-dir*giveWay+(compact?LENGTH:0)
    const r=frame(s),off=-4.45*dir,id=Math.floor(s/TILE)
    const h=Math.max(r.h-.23,section(r,off).y),xs=[],ys=[]
    for(const {data:{ink,p}} of bridges(id,compact)){
      for(let i=0,j=0;i<ink.length;i+=4,j+=3){
        if(ink[i+3]!==5||ink[i]!==192)continue
        const y=p[j+1]-h,dx=p[j]-r.x-off,dz=p[j+2]+s-id*TILE
        const u=dir*(Math.cos(r.yaw)*dx-Math.sin(r.yaw)*dz)
        const z=dir*(Math.cos(r.yaw)*dz+Math.sin(r.yaw)*dx)
        if(Math.abs(z-.085)>.0015||y<1.17||y>1.42)continue
        xs.push(u)
        ys.push(y)
      }
    }
    const left=.568+Math.min(...xs),right=.568-Math.max(...xs)
    assert.ok(xs.length>=104)
    assert.ok(Math.abs(left-right)<.003&&Math.min(left,right)>.062&&Math.max(left,right)<.09)
    assert.ok(Math.min(...ys)>1.18&&Math.max(...ys)<1.414)
    assert.ok(Math.max(...ys)-Math.min(...ys)>.18)
  }
})

test('The underside uses a continuous aggregate survey across every low deck and tile joint',()=>{
  for(const compact of [false,true])for(const c of crossings.filter(c=>!c.arches)){
    const along=new Set(),u=new Set()
    for(let id=Math.floor(c.from/TILE);id<=Math.floor(c.to/TILE);id++){
      for(const {data:{p,ink,uv}} of bridges(id,compact)){
        for(let i=0;i<p.length/3;i++){
          if(Math.abs(p[i*3+1]-c.grade[0]-girder.bottom)>.001)continue
          const s=id*TILE-p[i*3+2]
          if(s<c.from||s>c.to)continue
          assert.equal(ink[i*4+3],6)
          if(Math.abs(uv[i*2]-(s-c.from))>.001)continue
          along.add(s)
          u.add(uv[i*2])
        }
      }
    }
    for(let s=c.from;s<=c.to;s+=2){
      assert.ok(along.has(s)&&u.has(s-c.from),'survey phase for '+s)
    }
  }
})

test('The cutwater tip ends below both springs and the car clearance follows the barrel',()=>{
  for(const c of crossings.filter(c=>c.arches)){
    const {arches,tips}=bridgePlan(c)
    assert.equal(arches.length,c.arches.length)
    for(const [i,arc] of arches.entries()){
      const {cap,radius,rise,scale,mid,sweep}=arc
      assert.ok(Math.max(tips[i],tips[i+1])<c.grade[0]+cap-rise-c.water)
      for(let j=0;j<=40;j++){
        const angle=sweep*j/40
        const h=cap-radius*(1-Math.cos(angle))
        const x=radius*Math.sin(angle)/scale
        assert.ok(Math.abs(opening(arc,h)-x)<1e-6,'intrados at '+(mid+x))
      }
    }
  }
})

test('The wet line wraps each round pier above local water, below the dry collar',()=>{
  for(const compact of [true,false])for(const c of crossings.filter(c=>!c.arches)){
    const piers=bridgePlan(c).bearings.slice(1,-1)
    const bands=piers.map(()=>[])
    for(let id=Math.floor(c.from/TILE);id<=Math.floor(c.to/TILE);id++){
      for(const {data:{p,ink}} of bridges(id,compact)){
        for(let j=0;j<ink.length/4;j++){
          const s=id*TILE-p[3*j+2],h=p[3*j+1]-c.water
          if(ink[4*j+3]!==6||h<.052||h>.297)continue
          const i=piers.findIndex(t=>Math.abs(s-t)<.68)
          if(i>=0&&ink[4*j+1]>ink[4*j])bands[i].push(h)
        }
      }
    }
    for(const band of bands){
      assert.ok(band.length>=2*(compact?8:14))
      assert.ok(Math.max(...band)-Math.min(...band)>.054)
      assert.ok(Math.max(...band)<.212)
    }
  }
})
