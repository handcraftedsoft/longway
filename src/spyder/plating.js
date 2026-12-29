import * as T from 'three/webgpu'
import {wgslFn,positionWorld,reflectVector,vec3,positionGeometry,mix} from 'three/tsl'

// At the base of the shifter the chrome sees the cabin right up close.
// Intersect the reflected ray with the two seats, tunnel, doors, toe
// board and padded fascia before falling back to the scenery probe.
// Approximate only low-frequency colours and the bright return strips.
// Coordinates are in metres around the axle centre.
const reflectedTrim=wgslFn(`
fn cabinReflection(p:vec3f,d:vec3f,body:mat4x4f)->vec3f{
  let q=(vec4f(p-body[3].xyz,0.)*body).xyz;
  let v=(vec4f(d,0.)*body).xyz;
  let high=abs(v.x)+.0001;
  let tall=abs(v.y)+.0001;
  let depthRate=abs(v.z)+.0001;
  let door=(.691-sign(v.x)*q.x)/high;
  let dash=(q.z+.173)/depthRate;
  let back=(.49-q.z)/depthRate;
  let end=select(dash,back,v.z>0.);
  let floorT=select(q.y-.324,1000.,v.y>0.)/tall;
  let t=max(.0,min(min(door,end),floorT));
  let hit=q+t*v;
  let side=abs(hit.x);
  let tan=vec3f(.53,.302,.151);
  let dark=vec3f(.017,.015,.013);
  let sky=vec3f(1.816,1.977,2.313);
  let rubber=vec3f(.018,.021,.026);
  var c=mix(dark,tan,smoothstep(.393,.431,hit.y));
  if(t==door){
    let radius=abs(hit.y-.575);
    c*=.87+.41*smoothstep(.681,.731,hit.y);
    c=mix(c,sky,1.-smoothstep(.005,.009,radius));
    c=mix(c,rubber,1.-smoothstep(.004,.012,abs(hit.y-.664)));
  }else if(t==end){
    if(v.z>0.){
      let seat=abs(side-.37);
      c*=.9-.4*smoothstep(.215,.241,seat);
      c*=.75-.26*cos(hit.y*19.);
      c=mix(c,dark,smoothstep(.712,.748,hit.y));
    }else{
      c=mix(c,rubber,smoothstep(.755,.781,hit.y));
      let pair=length(vec2f(abs(hit.x+.361)-.102,hit.y-.691));
      c=mix(dark,c,smoothstep(.057,.065,pair));
      c=mix(c,sky,1.-smoothstep(.002,.006,abs(hit.y-.589)));
      c=mix(c,rubber,1.-smoothstep(.083,.098,side));
    }
  }else{
    c=mix(rubber,tan,1.-smoothstep(.142,.151,side));
  }
  let arm=length(vec2f(side-.371,hit.y-.513));
  c=mix(c,dark,.51*(1.-smoothstep(.023,.086,arm)));
  return c;
}`)

export function plated(light){
  const m=new T.MeshStandardNodeMaterial({metalness:.962,roughness:.131,color:0xaaa79f})
  const interior=reflectedTrim(positionWorld,reflectVector,light.frame)
  const incident=light.bounce.dot(vec3(.254,.666,.08))
  m.emissiveNode=light.polish(.71,.734,.194).add(
    interior.mul(incident).mul(light.window.oneMinus()).mul(1.837))
  return m
}

// A deeply dished blank button under a crown of polished resin. Shade
// the blue pigment *through* the lens. Only the dome receives the hard
// reflection, so the outside edge can fall into the black retaining lip.
export function hornCap(light){
  const m=new T.MeshPhysicalNodeMaterial({
    metalness:.19,roughness:.296,clearcoat:1,clearcoatRoughness:.091
  })
  const p=positionGeometry.xy.mul(1000)
  const radius=p.length()
  const glow=radius.smoothstep(11,23.7).oneMinus().mul(.728).add(.272)
  const turned=radius.mul(9.612).sin().mul(.054).add(.974)
  const sky=p.y.negate().add(22).mul(1/44).clamp()
  const colour=mix(vec3(.0012,.0087,.0165),vec3(.0031,.091,.158),sky)
  const edge=radius.smoothstep(22.08,22.28).sub(radius.smoothstep(22.58,22.76))
  const pigment=colour.mul(glow).mul(turned)
  m.colorNode=pigment.add(edge.mul(vec3(.281,.253,.192)))
  const bright=light.polish(.331,.053,.318)
  const inside=reflectedTrim(positionWorld,reflectVector,light.frame)
  const cabin=inside.mul(light.window.oneMinus()).mul(light.bounce)
  m.emissiveNode=bright.add(cabin.mul(.116)).add(light.bounce.mul(pigment).mul(.599))
  return m
}
