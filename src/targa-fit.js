import {MathUtils,Vector3} from 'three/webgpu'
import {fitHeadrests} from './cabin-maps.js'

// The shell is quantized in mesh-local axes. Work in car metres and
// leave the original topology (including every UV seam) in place.
function fit(mesh,move){
  if(!mesh)return
  const g=mesh.geometry
  if(g.userData.cabinFitted)return
  const {position:p,normal:n}=g.attributes,s=mesh.scale,o=mesh.position
  const normal=new Vector3()
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)*s.x+o.x,y=p.getY(i)*s.y+o.y,z=p.getZ(i)*s.z+o.z
    normal.fromBufferAttribute(n,i)
    const point=move(Math.abs(x),y,z,normal)
    if(!point)continue
    // Apply the inverse transpose of the cushion's squeeze and crown
    // without welding the authored split normals at its stitched seams.
    const [px,py,pz,width,slope=0]=point
    if(width)normal.x=(normal.x-Math.sign(x)*normal.y*slope)/width
    normal.normalize()
    n.setXYZ(i,normal.x,normal.y,normal.z)
    p.setXYZ(i,(px*Math.sign(x)-o.x)/s.x,(py-o.y)/s.y,(pz-o.z)/s.z)
  }
  p.needsUpdate=n.needsUpdate=true
  g.userData.cabinFitted=true
  g.computeBoundingBox()
  g.computeBoundingSphere()
}

function sill(x,y,z){
  // The wing surface runs all the way from nose to tail. Between the
  // pillars its inboard edge used to cross the cushion at shoulder
  // height. Turn just the hidden return down under the window seal.
  if(x<.55||x>=.695||y<.842||y>.924||z<-.412||z>.709)return
  const amount=MathUtils.smoothstep(z,-.412,-.309)*(1-MathUtils.smoothstep(z,.578,.709))
  const inset=.695-x
  return [x+inset*.82*amount,MathUtils.lerp(y,Math.min(y,.853-inset*.13),amount),z]
}

function parcel(x,y,z){
  // Extend the bound parcel tray to the rear seat bulkhead. Its other
  // edge remains tucked under the base of the wraparound glass.
  if(y<.845||y>1.005||z<.694||z>.963||x>.664)return
  const front=1-MathUtils.smoothstep(z,.710,.963)
  return [x,y-.019*front,z-.235*front]
}

function lining(x,y,z,n){
  // Turn the leather underlay hidden under the parcel shelf forward
  // onto the bulkhead. The exposed face now has the original UV0 grain
  // and a real UV1 contact bake behind the backrests. Exclude both
  // small rear pads and the upper seal at the base of the rear glass.
  if(y>.745&&y<.853&&z>.716&&z<1.268&&x<.624&&(x>.58||z<.86||z>1.005)){
    n.set(n.x,n.z/1.15,-n.y)
    return [x,.56+(z-.992)*1.15,.533-(y-.799)]
  }
  return seat(x,y,z)
}

function seat(x,y,z,fluted=false){
  // Centre the seats behind the actual steering column. Leave the
  // tunnel, rear shelf, glass and the seated driver in their own frames.
  if(x<.065||x>.612||y<.345||y>1.17||z<-.166||z>.514||(y>.61&&z<.15))return
  const offset=x-.337
  const width=.919
  let slope=0
  if(fluted&&Math.abs(offset)<.1666&&y>.395&&y<.542&&z<.26){
    // Nine 37 mm flutes, with the tops compressed where the driver
    // sits. Fade out at the nose, behind the back and on the piping.
    const a=offset/.0185-2*Math.round(offset/.037)
    const span=1-(offset/.1666)**2
    const load=.0085*Math.exp(-(((z-.137)/.118)**2))
    const gain=MathUtils.smoothstep(y,.423,.49)*(1-MathUtils.smoothstep(z,.189,.26))
    y+=gain*(.00285*(1-a*a)-load*span*span)
    slope=gain*(-.0057*a/.0185+4*load*span*offset/(.1666**2))
  }
  return [.322+offset*width,y,z,width,slope]
}

export function fitTargaWell(original){
  fit(original.getObjectByName('shell_ivory'),sill)
  fit(original.getObjectByName('shell_leather'),lining)
  const ribs=original.getObjectByName('shell_hide')
  if(ribs){
    fitHeadrests(ribs)
    fit(ribs,(x,y,z)=>{
      // Seat-back welt. Put the cord onto the actual 50 mm radius of
      // the padded back instead of leaving a gap around the shoulders.
      const c=.97205,s=.23479
      const h=(y-.734)*c+(z-.338)*s
      const t=(z-.338)*c-(y-.734)*s-.015
      if(y>.433&&y<1.016&&Math.abs(t-.038)<.011){
        const dx=x-.337-MathUtils.clamp(x-.337,-.1935,.1935)
        const dh=h-MathUtils.clamp(h,-.2355,.2355)
        const dt=t-.001
        const amount=.0506/Math.hypot(dx,dh,dt)-1
        x+=dx*amount
        y+=(dh*c-dt*s)*amount
        z+=(dh*s+dt*c)*amount
      }
      return parcel(x,y,z)||(x>.101||y>.43)&&seat(x,y,z,true)
    })
  }
  fit(original.getObjectByName('shell_chrome'),(x,y,z)=>
    y>.991&&y<1.09&&z>.394&&z<.42&&x>.241&&x<.43&&seat(x,y,z))
}
