import {wgslFn,vec2,vec4,output,texture,reflectVector,positionWorld} from 'three/tsl'

// Diamond grille woven from two sloping sets of fine painted wires.
// Fade to their integrated coverage before the projected pitch drops
// below 2 px. This also works in the mirrors and the sunlit orbit.
const weave=wgslFn(`
fn lattice(p:vec3f,reflected:vec3f)->vec3f{
  let st=vec2f(p.x+p.y,p.x-p.y)*48.61;
  let lod=max(fwidth(st)*.52,vec2f(.005));
  let f=fract(st)-.5;
  let band=vec2f(.061);
  let area=clamp((min(band,f+lod)-max(-band,f-lod))/(2.*lod),vec2f(0.),vec2f(1.));
  let wires=mix(area,band*2.,smoothstep(vec2f(.246),vec2f(.51),lod));
  let rimX=1.-smoothstep(.001,.096+lod.x,abs(f.x-.028));
  let rimY=1.-smoothstep(.001,.096+lod.y,abs(f.y+.032));
  let base=vec3f(.0026,.00235,.00216);
  let glint=.049*wires.x*(.54+rimX)+.037*wires.y*(.46+rimY);
  let lamp=smoothstep(.296,.375,abs(p.x))*(1.-smoothstep(.382,.437,abs(p.x)));
  let shade=1.-smoothstep(.039,.068,abs(p.y-.442));
  let radiator=.0012+.0021*lamp+.00032*sin(540.*p.y);
  return (radiator+base+glint*reflected)*(.5+.5*shade);
}`)
export function wireScreen(material,relative){
  material.outputNode=vec4(weave(relative,output.rgb),output.a)
}

// Fine metallic flakes in the ground coat. The clear layer reflects
// broad sky and a narrower projected stripe of road. Use the pressed
// panel's normal to separate the shoulder from the undercut sill.
export function lacquer({shell,paint,occlusion,reflection,varnish,coatMip,returnLight,
  low,dirt,fresnel,altitude,flake,light}){
  const lift=altitude.mul(.521).add(.835).clamp(.236,1.16)
  const recess=low.smoothstep(.152,.55).mul(.672).add(.328)
  const daylight=low.smoothstep(.247,.741)
  const speckle=flake.sub(.5).mul(.381).add(1)
  const b=occlusion.mul(lift).mul(recess).mul(speckle)
  shell.colorNode=paint.mul(b)
  const strength=fresnel.mul(.689).add(returnLight)
  const clear=reflection(coatMip.max(.36),varnish)
  const base=reflection(3.1).mul(.011).mul(altitude.mul(.39).add(.685))
  const response=daylight.mul(.491).add(.509).mul(occlusion).mul(dirt.oneMinus())
  shell.emissiveNode=clear.mul(strength).add(base).mul(response)
  shell.clearcoatNode=light.specular.mul(.94).mul(daylight.mul(.23).add(.77))
  shell.clearcoatRoughnessNode=flake.mul(.036).add(.063).add(dirt.mul(.654))
}

// The flat centre of a pressed-glass cover occupies a small fraction
// of the rounded box's UV range. Project over each physical chamber so
// the optical ridges and the image of the filament reach the rolled edge.
export function cover(name,p,original){
  const x=p.x.abs(),q=vec2(x,p.y)
  const project=(cx,cy,w,h)=>q.sub(vec2(cx,cy)).div(vec2(w,h)).add(.5).clamp()
  if(name==='ruby')return project(.594,.604,.199,.047)
  if(name==='reflector')return project(.489,.578,.044,.082)
  const rear=p.z.greaterThan(0)
  const st=name==='amber'?
    rear.select(project(.594,.553,.199,.049),project(.570,.417,.088,.042)):
    rear.select(project(.421,.578,.086,.097),project(.490,.417,.061,.042))
  return x.lessThan(.299).or(x.greaterThan(.709)).select(original,st)
}

// The probe is centred above the glass. Brightwork below the waist
// also sees the sill, the cool asphalt immediately under the car and
// the shadow cast by the overhang. Project those intersections into
// road space. A ray behind a pipe lip stays in the shaded cavity.
const surround=wgslFn(`
fn localChrome(p:vec3f,ray:vec3f,m:mat4x4f,env:vec3f,grit:f32)->vec3f{
  let d=(vec4f(ray,0.)*m).xyz;
  let road=p+max(0.,p.y/max(.001,-d.y))*d;
  let a=abs(road.xz);
  let wx=1.-smoothstep(.7,1.1,a.x);
  let wz=1.-smoothstep(1.988,2.638,a.y);
  let shade=wx*wz;
  let ground=smoothstep(.098,.444,-d.y);
  let under=1.-smoothstep(.237,.784,p.y);
  let back=smoothstep(2.17,2.376,p.z);
  let region=back*(1.-smoothstep(.045,.08,abs(p.y-.421)));
  // Two narrow returns under the deck and a rolled rubber seal.
  let dark=d.y-.785*d.z;
  let lip=smoothstep(.117,.223,dark)*(1.-smoothstep(.376,.782,dark));
  let inward=smoothstep(.173,.27,-d.z);
  let bend=smoothstep(.143,.761,-d.y);
  let darkness=max(max(.883*lip,.973*inward),.697*bend);
  let inset=1.-region*darkness;
  let reflection=env*inset*(1.-shade*.937*under)*max(.241,1.+(grit-.252)*4.6*ground);
  let tone=dot(reflection,vec3f(.23,.632,.138));
  let plated=mix(reflection,vec3f(tone),.245);
  let curve=mix(.461,1.137,smoothstep(.013,.297,tone));
  return plated*curve*max(.173,1.-.57*ground*region);
}`)

export function chromium(m,p,frame,light,assets,reflect,polish,ao){
  const r=reflectVector
  const descent=r.y.negate().max(.032)
  const impact=positionWorld.xz.add(r.xz.mul(p.y.div(descent)))
    .sub(vec2(0,light.wave))
  const texel=texture(assets.chip,impact.mul(.625)).bias(-.96).r
  const image=reflect(polish.mul(.58).max(.266))
  m.emissiveNode=surround(p,r,frame,image,texel).mul(ao).mul(.654)
  m.roughness=.098
}
