import * as T from 'three/webgpu'
import {ProbeMetal} from '../probe-metal.js'
import {wgslFn,positionWorld,reflectVector,vec3,positionGeometry,mix,uniform} from 'three/tsl'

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
  let dash=(q.z+.136)/depthRate;
  let back=(.49-q.z)/depthRate;
  let end=select(dash,back,v.z>0.);
  let floorT=select(q.y-.324,1000.,v.y>0.)/tall;
  let t=max(.0,min(min(door,end),floorT));
  let hit=q+t*v;
  let side=abs(hit.x);
  let tan=vec3f(.776,.411,.216);
  let dark=vec3f(.031,.027,.023);
  let sky=vec3f(1.816,1.977,2.313);
  let rubber=vec3f(.025,.029,.033);
  var c=mix(dark,tan,smoothstep(.393,.431,hit.y));
  if(t==door){
    let radius=abs(hit.y-.575);
    c*=.48+.65*smoothstep(.681,.731,hit.y);
    c*=.87-.12*cos(hit.z*135.33)*(1.-smoothstep(.075,.104,abs(hit.y-.539)));
    c=mix(c,sky,1.-smoothstep(.005,.009,radius));
    c=mix(c,rubber,1.-smoothstep(.004,.012,abs(hit.y-.664)));
  }else if(t==end){
    if(v.z>0.){
      let seat=abs(side-.37);
      c*=.874-.691*smoothstep(.196,.236,seat);
      c*=.79+.21*cos(hit.x*108.331);
      c=mix(dark,c,smoothstep(-.194,-.166,hit.x));
      c*=.75-.26*cos(hit.y*19.);
      c=mix(c,dark,smoothstep(.712,.748,hit.y));
    }else{
      c=mix(c,rubber,smoothstep(.755,.781,hit.y));
      let pair=length(vec2f(abs(hit.x+.361)-.102,hit.y-.691));
      c=mix(dark,c,smoothstep(.057,.065,pair));
      c=mix(c,sky,1.-smoothstep(.002,.006,abs(hit.y-.589)));
      let ventRadius=length(vec2f(side-.064,hit.y-.568));
      let dial=max(side-.092,abs(hit.y-.498)-.026);
      c=mix(c,rubber,1.-smoothstep(.041,.049,ventRadius));
      c=mix(c,dark,1.-smoothstep(-.002,.003,dial));
      c=mix(c,sky,1.-smoothstep(.001,.004,abs(dial)));
      c=mix(c,sky,1.-smoothstep(.001,.007,abs(side-.129)));
      c*=.34+.61*smoothstep(.596,.716,hit.y);
    }
  }else{
    c=mix(rubber,tan,1.-smoothstep(.142,.151,side));
  }
  // The rolled top of the centre tunnel returns warm light onto the
  // shaft. The shadow of its narrow chrome edge breaks up that return.
  let base=(q.y-.461)/tall;
  let tunnel=q.xz+v.xz*base;
  let edge=length(tunnel-vec2f(-.025,.032));
  if(base>0.&&v.y<0.&&base<t&&abs(tunnel.x)<.114){
    let binding=1.-smoothstep(.002,.006,abs(abs(tunnel.x)-.086));
    c=tan*(.46+.54*smoothstep(.065,.166,edge)-.21*binding);
    c=mix(c,dark,1.-smoothstep(.001,.004,abs(edge-.067)));
  }
  let arm=length(vec2f(hit.x+.35,hit.y-.513));
  c=mix(c,dark,.86*(1.-smoothstep(.081,.112,arm)));
  return c;
}`)

// A local reflection of the moving leather boot and the black knob.
// Intersect the reflected ray with the sheared conical envelope, clipped
// to its collar. The same two shear coefficients deform the visible boot.
const selectorReflection=wgslFn(`
fn gearReflection(p:vec3f,d:vec3f,frame:mat4x4f,shear:vec2f)->vec4f{
  let q=(vec4f(p-frame[3].xyz,0.)*frame).xyz-vec3f(-.025,.462,.032);
  let v=(vec4f(d,0.)*frame).xyz;
  let c=q.xz-q.y*shear;
  let a=v.xz-v.y*shear;
  let t=clamp(-dot(c,a)/max(.0001,dot(a,a)),.0,.177);
  let h=q.y+v.y*t;
  let radius=length(c+a*t);
  let cuff=.053-.508*clamp(h,0.,.084);
  let boot=(1.-smoothstep(cuff-.005,cuff+.004,radius))*
    (1.-smoothstep(.077,.089,h))*smoothstep(-.003,.006,h)*smoothstep(.001,.009,t);
  let grain=(.382-.246*cos(h*166.+2.*shear.x+1.77*v.x));
  let leather=vec3f(.591,.329,.131)*grain;
  let cap=max(.0,(.121-q.y)/max(v.y,.001));
  let reach=length(q.xz+cap*v.xz-.121*shear);
  let knob=(1.-smoothstep(.014,.022,reach))*smoothstep(.008,.039,v.y)*
    (1.-smoothstep(.103,.127,q.y));
  let local=1.-smoothstep(.115,.31,length(q));
  return vec4f(mix(leather,vec3f(.006,.0055,.005),knob),max(knob,boot)*local);
}`)

export function plated(light,lean){
  const m=new ProbeMetal({metalness:.997,roughness:.083,color:0xaaa79f})
  const interior=reflectedTrim(positionWorld,reflectVector,light.frame)
  const incident=light.bounce.dot(vec3(.254,.666,.08))
  const trim=selectorReflection(positionWorld,reflectVector,light.frame,uniform(lean))
  const opening=light.window.smoothstep(.18,.866)
  const sky=light.polish(.56,.831,.152).mul(opening.mul(.82).add(.18))
  const cabin=interior.mul(incident).mul(opening.oneMinus()).mul(1.849)
  m.emissiveNode=mix(sky.add(cabin),trim.rgb.mul(incident).mul(1.62),trim.a)
  return m
}

// A deeply dished blank button under a crown of polished resin. Shade
// the blue pigment *through* the lens. Only the dome receives the hard
// reflection, so the outside edge can fall into the black retaining lip.
export function hornCap(light){
  // Deeply cabin-occluded satin cobalt-navy resin medallion (ZERO sky-cloud snowglobe reflection!)
  const m=new T.MeshPhysicalNodeMaterial({
    metalness:.06,roughness:.44,clearcoat:.08,clearcoatRoughness:.54,envMapIntensity:.03
  })
  const p=positionGeometry.xy.mul(1000)
  const radius=p.length()
  const glow=radius.smoothstep(10,23.7).oneMinus().mul(.68).add(.32)
  const turned=radius.mul(9.612).sin().mul(.048).add(.976)
  const sky=p.y.negate().add(22).mul(1/44).clamp()
  // Deep translucent cobalt-navy dome with clean de-badged metallic inner ring (no snowglobe!)
  const colour=mix(vec3(.0016,.009,.024),vec3(.0042,.052,.118),sky)
  const outerRing=radius.smoothstep(21.9,22.15).sub(radius.smoothstep(22.55,22.8))
  const innerRing=radius.smoothstep(12.2,12.55).sub(radius.smoothstep(13.15,13.45))
  const pigment=colour.mul(glow).mul(turned)
  m.colorNode=pigment.add(outerRing.add(innerRing.mul(.55)).mul(vec3(.30,.28,.24)))
  const opening=light.window.smoothstep(.24,.88)
  const bright=light.polish(6.8,.002,.008).mul(opening.mul(.22).add(.04))
  const inside=reflectedTrim(positionWorld,reflectVector,light.frame)
  const cabin=inside.mul(opening.oneMinus()).mul(light.bounce)
  m.emissiveNode=bright.add(cabin.mul(.045)).add(light.bounce.mul(pigment).mul(.24))
  return m
}
