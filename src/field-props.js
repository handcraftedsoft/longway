// Build a small spatial index only on an actual off-road excursion.
// Read the final placement rows (including verge trimming and the
// WebGL stone cap). Do not collide with omitted art or distant LODs.
import {TILE} from './route.js'
const {floor,hypot,min,sqrt}=Math
const stem=[.0121,.0108,.0121,.0158]
const cell=x=>floor(x/8)
const key=(x,s)=>x+32768*s

export function fieldProps({id,placements,rock,conifers}){
  const base=id*TILE
  let bins
  function add(x,s,lo,hi,radius){
    if(radius<.054)return
    const post={x,s,lo,hi,radius},extent=radius+2.77
    for(let i=cell(x-extent);i<=cell(x+extent);i++){
      for(let j=cell(s-extent);j<=cell(s+extent);j++){
        const k=key(i,j)
        let batch=bins.get(k)
        if(!batch)bins.set(k,batch=[])
        batch.push(post)
      }
    }
  }
  function solids(rows,stride,type){
    for(let i=0;i<rows.length;i+=stride){
      const h=rows[i+5]
      if(h<.46)continue
      const w=hypot(rows[i],rows[i+2]),d=hypot(rows[i+8],rows[i+10])
      const x=rows[i+12],s=base-rows[i+14],y=rows[i+13]
      if(type!==null){
        const t=min(.6/h,.2)
        add(x+t*rows[i+4],s-t*rows[i+6],y,y+h,sqrt(w*d)*stem[type])
      }else{
        // The dense stone scans are normalised bottom-up. The fallback
        // uses a low-poly solid with the transform at the centre.
        const t=stride===16?0:.5
        const mid=y+t*h,radius=.414*min(w,d)
        if(radius<.17)continue
        add(x+t*rows[i+4],s-t*rows[i+6],mid-.45*h,mid+.45*h,radius)
      }
    }
  }
  return (body,hit)=>{
    if(!bins){
      bins=new Map()
      if(rock)solids(rock,16,null)
      if(placements)for(const [name,rows] of Object.entries(placements)){
        if(name.startsWith('stone'))solids(rows,20,null)
        if(name.startsWith('pine'))solids(rows,20,Number(name.slice(4)))
      }
      if(conifers)for(let i=0;i<conifers.length;i+=8){
        const h=conifers[i+4],y=conifers[i+1]
        if(h>=4)add(conifers[i],base-conifers[i+2],y,y+h,.012*h)
      }
    }
    const batch=bins.get(key(cell(body.x),cell(body.s)))
    if(batch)for(const p of batch){
      if(p.hi>body.y+.225&&p.lo<body.y+body.height)hit(p.x,p.s,p.radius)
    }
  }
}
