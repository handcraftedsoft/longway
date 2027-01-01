import test from 'node:test'
import assert from 'node:assert/strict'
import {masonry} from '../src/italy/kit.js'
import {pattern as P} from '../src/italy/patterns.js'
import {tetto} from '../src/italy/tetti.js'

test('Clay courses remain parallel at the ridge, on both halves of a hip and split roofs',()=>{
  for(const form of ['hip','stepped','gable','ridge']){
    const m=masonry({start:0,line:{turn:{id:'harbour'}}})
    tetto(m,{form,w:12.4,d:8.3,near:true,color:0xdbaf74,tint:0xab6e43},10,0xe1ccb1,81)
    let slopes=0
    for(const {data:{p,ink,uv,idx}} of m.finish()){
      for(let t=0;t<idx.length;t+=3){
        const a=idx[t],b=idx[t+1],c=idx[t+2]
        if(ink[a*4+3]!==P.coppi||p[c*3+1]<=p[a*3+1]||p[a*3+1]!==p[b*3+1])continue
        const dx=p[b*3]-p[a*3],dz=p[b*3+2]-p[a*3+2]
        const width=Math.hypot(dx,dz)
        // Exclude the narrow roll pieces and vertical ridge cap faces.
        if(width<3||dx*(p[c*3+2]-p[a*3+2])===dz*(p[c*3]-p[a*3]))continue
        assert.ok(uv instanceof Float32Array,form)
        const x=p[c*3]-p[a*3],z=p[c*3+2]-p[a*3+2]
        const along=(x*dx+z*dz)/width
        const rise=p[c*3+1]-p[a*3+1]
        const slope=Math.hypot((x*dz-z*dx)/width,rise)
        const metres=3.84
        assert.ok(Math.abs((uv[b*2]-uv[a*2])*metres-width)<.00001,form+' eave')
        assert.ok(Math.abs((uv[c*2]-uv[a*2])*metres-along)<.00001,form+' ridge')
        assert.ok(Math.abs((uv[c*2+1]-uv[a*2+1])*metres-slope)<.00001,form+' slope')
        slopes++
      }
    }
    assert.equal(slopes,form==='hip'?4:form==='stepped'?8:2,form)
  }
})

test('A short ridge cannot take the packed four-corner UV shortcut on a one-repeat roof',()=>{
  const m=masonry({start:0,line:{turn:{id:'harbour'}}})
  m.face([-2,4,0],[2,4,0],[1,6,2],[-1,6,2],0x9c583d,P.coppi,1,1,1,0,0,.25)
  const [{data}]=m.finish()
  assert.deepEqual([...data.uv],[0,0,1,0,.75,1,.25,1])
})
