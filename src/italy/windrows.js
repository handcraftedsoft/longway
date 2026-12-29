// The plough pushes the dirty first cut to the inside of a windrow.
// Reuse the snow survey for the pale windward ridge and the current
// lane position for both edges as the road doubles back on itself.
import {noise,band,smooth,mix,rng} from '../math.js'
import {layby} from '../turnoffs.js'
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'

// Distance from the cut, fraction of peak thickness, response to salt.
const sections=[
  [-.253,-.338,0x60574f],[-.148,.059,0x8b8178],[-.031,.162,0xb1aba4],
  [.022,.314,0xbac0bf],[.057,.683,0xd5d7d7],[.161,.916,0xe2eaf1],
  [.409,1.,0xedf1fc],[.87,.714,0xf4f7fa],[1.71,.362,0xebeff3],
  [2.27,-.068,0xd2dce1],[2.51,-1.5,0xc2c9d7]
]

export function windrows(m,line){
  const step=.495,count=Math.floor((line.length-49)/step)
  m.layer='trim'
  function patch(start,end,side){
    const inner=side<0?86:117
    let row
    m.grid(end-start,sections.length-1,P.firn,(i,j)=>{
      if(!j){
        const u=(start+i)*step,p=line.at(u)
        m.origin(p)
        const cut=band(54,109,line.length-93,line.length-51,u)*(1.-band(1302,1330,1398,1422,u))
        const run=noise(.0187*u,inner)
        const lobe=noise(.235*u,inner*.795)
        const scrape=noise(.837*u,1.2*inner)
        const volume=.076+.523*run**2.1+.249*lobe+.176*(scrape-.521)
        const hollow=.119+.921*smooth(.285,.728,noise(.0715*u,inner+9.12))
        const h=cut*Math.max(0,volume*hollow+.194*smooth(.53,.821,run))
        const pad=side<0?0:layby(u)
        const spread=.463+.421*run+.27*noise(.3*u,inner+.164)
        const x=3.779+.198*(scrape-.47)+.167*lobe+pad
        row={u,h,x,spread,cut}
      }
      const k=side===1?j:sections.length-1-j
      const [off,v,dye]=sections[k]
      const {u,h,x,spread,cut}=row
      const chunk=noise(1.176*u+7*inner,k*.453)
      const dirty=noise(.622*u,k*1.14+inner)
      const seam=noise(4.87*u,inner*.081+k)*2-1
      const lateral=x+off*spread+(.317*(chunk-.46)+.147*seam)*smooth(-.33,.514,off)
      const tilt=k>6?.067*(k-6)*(.47-dirty):0
      const churn=noise(3.27*u+inner,k*.74)
      const y=h*(v+.245*(chunk-.5)+.214*(dirty-.5)+.153*seam+tilt)-.067-.271*(1.-cut)+.089*(churn-.5)
      const lip=Math.min(y,k===0||k===sections.length-1?-.42:1.3)
      const scrub=.495+.347*dirty+.353*churn
      const t=mix(scrub,.879+.163*chunk+.116*(churn-.5),smooth(.188,.83,v))
      return [m.coords(side*lateral,lip,.089*seam),u*.563,(off*.837+v*.538),dim(dye,t)]
    })
    // A few frozen lumps that broke off juddering plough blades.
    // Grow irregular caps from below the road shoulder, so low,
    // thin cuts simply bury the toe in the bank beside them.
    for(let i=start;i<end;i++){
      const u=(i+.5)*step
      const r=rng(Math.imul(i,1522819)+inner)
      const dirty=noise(.357*u,inner+.163)
      if(!band(75,123,line.length-126,line.length-77,u)||layby(u)||dirty<.517+r()*1.492)continue
      const seat=line.at(u)
      m.origin(seat)
      const count=1+Math.floor(r()*2.6)
      for(let j=0;j<count;j++){
        const radius=.054+r()**1.2*.203,x=3.687+.23*r()+radius*.23
        const z=(r()-.5)*.549,angle=.73*r(),shear=.76*r()-.41
        const value=.487+.53*r()
        m.rings(2,5,P.firn,radius*3.27,(t,a)=>{
          const k=radius*(1.27-t**2*1.224)*(.71+.69*r())
          const u=k*Math.cos(a+angle),v=k*Math.sin(a+angle)
          const y=radius*(t*2.15-1.+.561*r())-.115
          return [side*x+u+y*shear,y,z+v*1.361,dim(0xd6d9dd,value*(.584+.62*t))]
        })
      }
    }
  }
  // Keep every longitudinal segment in exactly one tile. The adjacent
  // tile evaluates the very same boundary row, without an RNG cursor.
  let start=-1
  for(let i=77;i<=count;i++){
    const active=i<count&&m.owns(line.at((i+.5)*step).s)
    if(start<0&&active)start=i
    if(start>=0&&(!active||i-start>=345)){
      patch(start,i,-1)
      patch(start,i,1)
      start=active?i:-1
    }
  }
  m.layer='structure'
}
