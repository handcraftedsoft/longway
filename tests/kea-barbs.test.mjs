import test from 'node:test'
import assert from 'node:assert/strict'
import {Shape} from '../src/encounters/shape.js'
import {mantle} from '../src/encounters/plumage.js'

// Retain the emitted patch boundaries, not a second copy of the feather
// equations. Check both sides of every vane against the generated mesh.
class Plumage extends Shape{
  patches=[]
  patch(cols,rows,loop,...args){
    if(!loop)this.patches.push([cols,rows,this.p.length/3])
    return super.patch(cols,rows,loop,...args)
  }
}

function coat(seed){
  const s=new Plumage()
  mantle(s,[0,0,0],[.135,.077,.07],[0,0,-.46],27,39,0x533b1d,0x737138,seed)
  return s
}
const dist=(p,a,b)=>Math.hypot(p[3*a]-p[3*b],p[3*a+1]-p[3*b+1],p[3*a+2]-p[3*b+2])

test('Kea barbs root on the penultimate row of their own vane and taper to a fine tip',()=>{
  const {patches,p,st}=coat(2)
  let feather=-1,count=0,k=0
  for(const [cols,rows,i] of patches){
    if(cols===4&&rows===5){feather=i;k=0;continue}
    assert.equal(cols,1)
    assert.equal(rows,1)
    assert.ok(k<3&&feather>=0)
    const row=feather+21+k,other=row+(k===0?-1:1)
    assert.equal(dist(p,i,row),0)
    const width=dist(p,i,i+1),end=dist(p,i+2,i+3)
    assert.ok(width>0&&width<dist(p,row,other))
    assert.ok(Math.abs(dist(p,row,other)-dist(p,i+1,other)-width)<1e-10)
    assert.ok(end>0&&end<width*.11)
    for(let j=i;j<i+4;j++){
      assert.equal(Math.floor(st[2*j]/2),Math.floor(st[2*row]/2))
      assert.ok(st[2*j+1]>=.8&&st[2*j+1]<=1)
    }
    k++
    count++
  }
  assert.ok(count>1850)
})

test('Regenerating a coat after the encounter preserves tips, UVs and colour, with variation across birds',()=>{
  const a=coat(2),b=coat(2),c=coat(3)
  assert.deepEqual(a.p,b.p)
  assert.deepEqual(a.st,b.st)
  assert.deepEqual(a.c,b.c)
  assert.equal(a.p.length,c.p.length)
  assert.notDeepEqual(b.p,c.p)
  assert.notDeepEqual(b.c,c.c)
})
