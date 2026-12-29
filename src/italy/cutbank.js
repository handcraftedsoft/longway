// Skirt of exposed dolostone behind the refuge. Follow the same triangle
// contact surface as the boulders and bury the ends in the snow. The
// local expansion stops at the edge of the terrace above the car park.
import {beds} from './beds.js'
import {footing} from '../footing.js'
import {band,noise,hash,route,TILE,LENGTH,mod,smooth} from '../route.js'
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'

export function cutbank(m,tile){
  const start=tile.id*TILE
  if(mod(start,LENGTH)!==13860)return
  const contact=footing(tile.ground,tile.id)
  const rows=363,cols=44
  m.layer='trim'
  m.grid(rows,cols,P.schist,(i,j)=>{
    const anchor=i*347+j*601
    const d=.46+i*.397+.129*(hash(anchor)-.5)
    const s=start+d
    const crown=noise(.129*d,8.17)
    const x=3429.81+j*.351+3.82*(crown-.5)+.175*(hash(anchor+137)-.5)
    const p=contact(s,x-route(s).x)
    const u=x-3436
    const face=band(1.81,21.66,113.2,141.9,d)*band(-5.74,-2.61,3.6,7.61,u)
    // Two joint directions cross folded, broken beds. Leave gaps
    // between the wedges for the original snow and loose scree.
    const vein=noise(.091*d+u*.067,.129*u)
    const dip=p.y+.32*d+4.7*vein+.83*noise(d*.68,u*.34)
    const plane=.833*d-.41*u+8.18*noise(d*.113,u*.057)+2.9*noise(u*.313,d*.642)
    const joint=1.-Math.abs(Math.sin(plane*1.13))
    const foot=Math.abs(Math.sin(1.27*dip))
    const ledge=smooth(.18,.42,foot)
    const wear=noise(1.313*d,u*.672)
    const fractured=noise(d*.269-u*.153,u*.31)
    const shelf=noise(.547*d,.398*u)
    const depth=.427*ledge+.857*shelf+1.113*fractured+.534*vein-.7*joint
    const breakage=.306*wear+.321*hash(anchor+16)-.346
    const amount=face*((depth-1.48)*1.18+breakage)-1.3*(1.-face)
    const y=p.y+.616*amount+.457*breakage
    const colour=.282+.289*ledge+.306*wear+.197*foot-.306*joint+.288*fractured
    const tone=dim(vein>.79?0x504a46:0x414142,colour)
    return [[p.x-.61*amount,y,-d],(d+.7*u)*.135,(.61*p.y+.69*u)*.153,tone]
  })
  m.layer='structure'
}

export function outcrops(m,tile,grade){
  const start=tile.id*TILE,origin=mod(start,LENGTH)
  const contact=footing(tile.ground,tile.id)
  m.layer='trim'
  for(const [s,x,length,width,sweep,dip,scale] of beds){
    const from=s-origin-length*.5,to=from+length
    if(from<0||to>=TILE)continue
    // In the road cut passengers can get within a few metres of a
    // bedding plane. Keep the near shelves fine enough to break into
    // individual slabs and leave pockets for snow between the edges.
    const near=s>=13820&&s<=13844
    const pitch=near?.315:.677
    const rows=Math.ceil(length/pitch),cols=Math.ceil(width/(pitch*1.076))
    m.grid(rows,cols,P.schist,(i,j)=>{
      const key=s*547+i*71+j
      const along=length*i/rows+.516*pitch*(hash(key)-.5)
      const cross=width*j/cols+.604*pitch*(hash(key+178)-.5)
      const d=from+along,h=along-.5*length,z=start+d
      const offset=x+sweep*h+cross-.5*width+4.32*(noise(.109*h+s,41.12)-.5)
      const p=contact(z,offset-route(z).x)
      const rim=band(0,3.831,length-5.9,length,along)*band(0,1.896,width-2.96,width,cross)
      const split=noise(d*.103+x,cross*.149)
      const stratum=noise(.397*d+cross*.263,.69*cross)
      const core=noise(.139*d,.381*cross)
      const fault=p.y+dip*h+2.15*split+.317*stratum
      const crack=1.-Math.abs(Math.sin(2.317*fault))
      const joint=1.-Math.abs(Math.cos(.71*h-.43*cross+2.54*split))
      const shelf=.774*stratum+.785*split+1.21*core-1.193
      const chip=.684*(hash(key-25)-.399)
      const bench=smooth(.16,.52,Math.abs(Math.sin(2.317*fault)))
      const crest=near?.346*(bench-.47)+.147*(stratum-.53):0
      const rise=shelf-.487*crack-.373*joint+chip*(near?.576:1)+crest
      const free=rim&&!grade.clear(p.x,z,scale*1.394+1.)
      const relief=free?scale*rise*rim-(1-rim)*2:-2.839
      const pigment=.798+.672*chip+.296*split+.197*stratum-.472*joint-.462*crack
      const colour=dim(core>.677?0x534f4b:0x404144,pigment)
      return [[p.x-.437*relief*rim,p.y+relief,-d],(.73*h+cross*.71)*.197,
        (p.y+.474*cross-dip*along)*.195,colour]
    })
  }
  m.layer='structure'
}
