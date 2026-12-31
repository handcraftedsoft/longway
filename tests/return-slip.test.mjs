import test from 'node:test'
import assert from 'node:assert/strict'
import {TILE,LENGTH,route} from '../src/route.js'
import {forkSeam} from '../src/turnoffs.js'
import {makeTile} from '../src/tiles.js'
import {earthworks,slip} from '../src/italy/earthworks.js'
import {forkPaint} from '../src/italy/turnoff.js'

test('Returning from Porto Lario folds the gravel skirt into the painted Y on both laps',()=>{
  for(const lap of [0,1]){
    const id=35+lap*LENGTH/TILE,grade=earthworks(id,false)
    const tile=makeTile(id,true,undefined,false,grade)
    const apron=tile.slip=slip(grade)
    forkPaint(grade,tile)
    const {line}=grade,{road}=tile
    let open=0,blended=0,rows=0,clipped=0
    for(let i=0;i<road.uv.length/2;i++){
      if(road.uv[i*2]!==3.25)continue
      const d=line.to-tile.base+road.p[i*3+2]
      const paint=road.state[i*4+3]
      if(d>=8&&d<=38){
        assert.equal(paint,-1)
        open++
      }
      if(d===40){
        assert.equal(paint,-.5)
        assert.ok(road.state[i*4+1]<-.1)
        blended++
      }
      if(d>=42||d<=6)assert.ok(paint===0)
    }
    assert.equal(open,16)
    assert.equal(blended,1)

    let last
    for(let i=0;i<apron.uv.length/2;i++){
      const u=apron.uv[2*i+1],local=apron.uv[2*i]
      if(line.length-u>77)continue
      const station=tile.base-apron.p[3*i+2]
      const x=apron.p[3*i]-route(station).x
      assert.ok(x>=forkSeam-.002)
      assert.equal(apron.state[4*i+3],0)
      if(last!==u){
        rows++
        // The outermost gravel vertex used to reach 2.5 m past the
        // sealed edge and emerge in alternating triangles at the Y.
        assert.ok(local>=-3.93)
        if(x<forkSeam+.002)clipped++
        last=u
      }
    }
    assert.ok(rows>=40&&clipped>=19)
  }
})
