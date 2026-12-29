import * as T from 'three/webgpu'
import {uniform,texture,uv,wgslFn,vec3} from 'three/tsl'
import {compactGraphics} from './picture.js'
import {rng,clamp} from './math.js'
import {coupe,roadster} from './windscreen.js'
import {mist,flurry,sweep} from './weather.js'

// The same film of water is seen from both sides of the pane. R is
// optical density, G the reflected sky and a second smaller caustic.
// B and A encode when each drop lands and the edge of the wet flake.
// Keep all four premultiplied so a shrinking droplet filters cleanly.
function beads(scale){
  const w=1536*scale,h=640*scale,random=rng(781133)
  const data=new Uint8Array(w*h*4)
  for(let i=0;i<3680;i++){
    const x=random()*w,y=random()*h
    if(Math.abs(y-h*.51)<h*.18&&Math.abs(x-w*.34)<w*.16&&random()<.63)continue
    const r=Math.max(.76,scale*(.62+5.83*random()**5))
    const tall=r*(1+random()*.31),seed=random()
    const minX=Math.max(0,Math.floor(x-r)),maxX=Math.min(w,x+r+1)
    for(let b=Math.max(0,Math.floor(y-tall));b<Math.min(h,y+tall+1);b++){
      for(let a=minX;a<maxX;a++){
        const s=(a+.5-x)/r,t=(b+.5-y)/tall
        const d=s*s+t*t
        if(d>1)continue
        const j=(a+w*b)*4
        const rim=clamp((1-d)*r*1.17)
        const sky=clamp(1-2.27*((s+.32)**2+(t-.37)**2))**3
        const light=clamp(1-5*((s-.21)**2+(t+.58)**2))**2
        const alpha=rim*clamp(.233+d*.38+sky*.63)
        if(255*alpha<data[j])continue
        data[j]=alpha*255
        data[j+1]=rim*clamp(.047+.7*sky+.27*light+.054*t)*255
        data[j+2]=alpha*seed*255
        data[j+3]=rim*255
      }
    }
  }
  const map=new T.DataTexture(data,w,h)
  map.minFilter=T.LinearMipmapLinearFilter
  map.magFilter=T.LinearFilter
  map.generateMipmaps=true
  map.needsUpdate=true
  map.name='Screen / beads'
  return map
}

const cleared=wgslFn(`
fn rainOnGlass(p:vec3f,v:f32,bead:vec4f,glass:vec3f,state:vec4f,time:f32)->vec2f{
  if(state.x+state.w<=0.){return vec2f(0.);}
  let x=p.x/glass.x;
  // Reject the side lights and rear screen sharing this material.
  if(abs(x)>.957*(1.-v*glass.z)||p.z>mix(-.097,.336,v)){return vec2f(0.);}
  var last=32.;
  var marks=0.;
  let y=(v+.049)*glass.y;
  for(var i=0;i<2;i++){
    let f=.10+f32(i)*.76;
    let xi=f-.213-x;
    let radius=length(vec2f(xi,y));
    // Invert the parked rail at this radius, then the crank's cosine.
    let tip=.77+(f-.99)*glass.z*.113;
    let toe=.14+(f-.36)*glass.z*.052;
    let inner=length(vec2f(toe,.101*glass.y));
    let outer=length(vec2f(tip,.162*glass.y));
    if(radius<inner||radius>outer){continue;}
    let t=(outer-radius)/(outer-inner);
    let angle=atan2(y,xi)-asin(clamp((.162-.061*t)*glass.y/radius,0.,1.));
    if(angle<0.||angle>${sweep}){continue;}
    let phase=acos(clamp(1.-2.*angle/${sweep},-1.,1.))*.318309886;
    let elapsed=select(state.z,state.y,state.y>=phase);
    let delay=elapsed-select(phase,2.-phase,elapsed>=2.-phase);
    last=min(last,delay);
    let thread=sin(399.*radius+.59*sin(44.*angle)+3.77*sin(117.*radius));
    let haze=(.16+.74*pow(max(thread,0.),3.))*.018+.069*smoothstep(.976,1.,t);
    marks=max(marks,haze*exp(-delay*1.13)+.036*exp(-delay*15.));
  }
  let clear=smoothstep(0.,2.35,last);
  let landed=bead.b/max(.005,bead.r);
  let drop=state.x*clear;
  let water=bead.rg*drop*smoothstep(-.16,.24,drop-landed*.608);
  // Fresh wet snow sticks briefly, turns translucent and runs clear.
  let age=fract(landed*4.68+time*.203);
  let frost=bead.a*smoothstep(.73,1.,landed)*smoothstep(0.,.039,age)
    *(1.-smoothstep(.077,.34,age))*smoothstep(0.,.27,last)*state.w;
  return water+marks*state.x*vec2f(1.,.57)+frost*vec2f(.78,.63);
}`)

// Piggyback on the glass material. The texture replaces an existing
// sampler. It has no canvas backing store and is made only on approach.
export function glassRain(dry,relative,time,spy){
  const {half,rake,narrow}=spy?roadster:coupe
  const state=uniform(new T.Vector4())
  const film=texture(dry,uv())
  // The dust sampler keeps using the original clouds after the first squall.
  film.mergeable=false
  const bead=cleared(relative,uv().y,film,vec3(half,rake,narrow/half),state,time)
  let loaded=false
  function rain(v,r){
    const {wet=mist(r),age=32,previous=32,snow=flurry(r)}=v.screen??{}
    if(!loaded&&(wet||snow||r.falls>.01||r.snow>.8)){
      film.value=beads(compactGraphics?.5:1)
      loaded=true
    }
    state.value.set(wet,age,previous,snow)
  }
  return {bead,rain}
}
