import {wgslFn,float,vec2,vec3,vec4,output,texture,reflectVector,positionWorld,materialMetalness,normalWorld} from 'three/tsl'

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

// Only the low, downward-facing reflections resolve individual chips.
// The cube carries the markings, cast shadows, horizon and sky. Restore
// the missing high frequencies directly in the struck road's UV frame.
function stones(ray,p,light,assets,roadBasis,bias){
  const up=vec3(light.axes.y.mul(light.grade.y),light.grade.x,light.axes.x.mul(light.grade.y))
  const descent=ray.dot(up).negate()
  const hit=positionWorld.xz.sub(light.axle.xz).add(ray.xz.mul(p.y.div(descent.max(.048))))
  const v=roadBasis.mul(vec3(hit,1)).xy
  const scale=vec2(v.x.mul(.548).add(v.y.mul(490/2880)),v.y.mul(1495/2880).sub(v.x.mul(.22)))
  const grain=vec2(v.x.mul(.232).add(v.y.mul(101/2880)),v.y.mul(605/2880).sub(v.x.mul(.092)))
  const chip=texture(assets.chip,scale).bias(bias).r.sub(.252)
  const bed=texture(assets.asphalt,grain).bias(bias+.31).r.sub(.357)
  return chip.add(bed.mul(.79)).mul(descent.smoothstep(.084,.362))
}

// Fine metallic flakes in the ground coat. The clear layer reflects
// broad sky and a narrower projected stripe of road. Use the pressed
// panel's normal to separate the shoulder from the undercut sill.
export function lacquer({shell,paint,occlusion,reflection,varnish,coatMip,returnLight,
  low,dirt,fresnel,altitude,flake,light,assets,roadBasis,relative}){
  const lift=altitude.mul(.521).add(.835).clamp(.236,1.16)
  const recess=low.smoothstep(.152,.55).mul(.672).add(.328)
  const daylight=low.smoothstep(.247,.741)
  const speckle=flake.sub(.5).mul(.381).add(1)
  const b=occlusion.mul(lift).mul(recess).mul(speckle)
  shell.colorNode=paint.mul(b)
  const strength=fresnel.mul(.689).add(returnLight)
  const grade=stones(reflectVector,relative,light,assets,roadBasis,-1.312)
  const local=grade.mul(5.86).clamp(-.81,1.372)
  const clear=reflection(coatMip.max(.36),varnish).mul(local.add(1))
  // Flakes beneath the clear layer return a broad, tinted image of the
  // actual valley. Wrap a little of the soft return around the lower
  // pressing without putting a flat grey fill back into the clear coat.
  const weight=paint.mul(.751).add(.063).mul(materialMetalness)
  const cone=reflection(4.95).mul(weight.add(.018))
  const base=cone.mul(speckle).mul(altitude.mul(.183).add(.855))
  const diffuse=light.indirect(normalWorld).mul(weight).mul(.103)
  const response=daylight.mul(.293).add(.707).mul(occlusion).mul(dirt.oneMinus())
  shell.emissiveNode=clear.mul(strength).add(base).add(diffuse).mul(response)
  shell.clearcoatNode=light.specular.mul(.94).mul(daylight.mul(.23).add(.77))
  shell.clearcoatRoughnessNode=flake.mul(.036).add(.063).add(dirt.mul(.654))
}

// The flat centre of a pressed-glass cover occupies a small fraction
// of the rounded box's UV range. Project over each physical chamber so
// the optical ridges and the image of the filament reach the rolled edge.
export function cover(name,p,original){
  const x=p.x.abs()
  const q=vec2(x.sub(p.z.greaterThan(2.32).select(p.y.sub(.578).mul(.083),0)),p.y)
  const project=(cx,cy,w,h)=>q.sub(vec2(cx,cy)).div(vec2(w,h)).add(.5).clamp()
  if(name==='ruby')return project(.604,.603,.183,.05)
  if(name==='reflector')return project(.489,.578,.045,.082)
  const rear=p.z.greaterThan(0)
  const st=name==='amber'?
    rear.select(project(.604,.553,.183,.05),project(.570,.417,.088,.042)):
    rear.select(project(.421,.578,.087,.099),project(.490,.417,.061,.042))
  return x.lessThan(.299).or(x.greaterThan(.709)).select(original,st)
}

// The probe is centred above the glass. Brightwork below the waist
// also sees the sill, the cool asphalt immediately under the car and
// the shadow cast by the overhang. Project those intersections into
// road space. A ray behind a pipe lip stays in the shaded cavity.
const surround=wgslFn(`
fn localChrome(p:vec3f,ray:vec3f,m:mat4x4f,env:vec3f,grit:f32,ao:f32,raw:vec3f)->vec3f{
  let d=(vec4f(ray,0.)*m).xyz;
  let road=p+max(0.,p.y/max(.001,-d.y))*d;
  let a=abs(road.xz);
  let wx=1.-smoothstep(.7,1.1,a.x);
  let wz=1.-smoothstep(1.988,2.638,a.y);
  let shade=wx*wz;
  let ground=smoothstep(.098,.444,-d.y);
  let under=1.-smoothstep(.237,.784,p.y);
  let back=smoothstep(1.836,2.038,p.z);
  let region=back*(1.-smoothstep(.048,.064,abs(p.y-.451)));
  let spokes=step(.547,abs(p.x))*(1.-smoothstep(.194,.208,length(vec2f(p.y-.341,abs(p.z)-1.275))));
  // Two narrow returns under the deck and a rolled rubber seal.
  let dark=d.y-.785*d.z;
  let lip=smoothstep(.117,.223,dark)*(1.-smoothstep(.376,.782,dark));
  let inward=smoothstep(.173,.27,-d.z);
  let bend=smoothstep(.143,.761,-d.y);
  let darkness=max(max(.883*lip,.973*inward),.697*bend);
  let inset=1.-region*darkness;
  let aggregate=clamp(1.+grit*7.4*ground,.142,2.61);
  let reflection=env*inset*(1.-shade*.926*under*(1.-.56*spokes))*aggregate;
  let tone=dot(reflection,vec3f(.23,.632,.138));
  let plated=mix(reflection,vec3f(tone),.245);
  let curve=mix(.461,1.137,smoothstep(.013,.297,tone));
  let shine=mix(ao,mix(.61,1.,ao),spokes);
  let normal=raw+plated*curve*shine*(.654+.589*spokes);
  // On the rear blade a large part of the image is the nearby road.
  // Its underside turns back towards the dark foot of the valance.
  let direct=mix(1.,.133,smoothstep(.01,.335,ground));
  let near=plated*(.774+.189*ground)*mix(.49,1.,ao)+raw*direct;
  // The heat-stained tips sit below the reflected shadow of the boot.
  let pipe=back*(1.-smoothstep(.278,.304,p.y));
  let blocked=smoothstep(-.41,.231,d.y)*(1.-smoothstep(2.265,2.459,p.z));
  let tint=vec3f(.174,.14,.106)*(1.-.93*blocked);
  let exhaust=tint*normal+(.0025+.003*aggregate)*ao;
  return mix(mix(normal,near,region),exhaust,pipe);
}`)

export function chromium(m,p,frame,light,assets,reflect,polish,ao,roadBasis){
  const r=reflectVector
  const texel=stones(r,p,light,assets,roadBasis,-1.88)
  const image=reflect(polish.mul(.58).max(.266))
  m.emissiveNode=null
  m.outputNode=vec4(surround(p,r,frame,image,texel,ao,output.rgb),output.a)
  m.roughness=.098
}

// Dyed, pressed lenses over the silvered lamp bowls. The centre insert
// has retroreflecting corner cubes. Keep only the small surface glints
// white, and let the existing illuminated filament pass through the dye.
const lenti=wgslFn(`
fn lenti(st:vec2f,p:vec3f,ao:f32,glass:f32,lit:vec3f)->vec3f{
  let x=abs(p.x);
  let mm=vec2f(x-.083*(p.y-.578),p.y)*1000.;
  let chamber=vec2f(mm.x-596.,(st.y-.5)*50.);
  let cell=vec2f(mm.x+mm.y,mm.x-mm.y)/4.8;
  let diam=fract(cell)-.5;
  let lod=length(fwidth(cell));
  let atten=1.-smoothstep(.38,1.32,lod);
  let radius=length(chamber);
  let dark=smoothstep(.11,.39,max(abs(diam.x),abs(diam.y)));
  let star=1.-smoothstep(.012,.21,length(diam-vec2f(.17,-.19)));
  let returnLight=.813+(.193*sign(diam.x+diam.y)-.332*dark+.872*star)*atten;
  let seat=1.-smoothstep(17.,22.,radius);
  let fresnel=sin(radius*4.5)*(1.-smoothstep(.29,1.514,fwidth(radius)));
  let cut=sin(mm.x*2.74)*(.5+.5*sin(mm.x*1.04));
  let band=1.-smoothstep(.45,1.31,abs(abs(mm.y-578.)-38.5));
  let bite=min(min(st.x,1.-st.x),min(st.y,1.-st.y));
  let border=1.-smoothstep(.013,.062,bite);
  let detail=(.264*seat*fresnel+.328*cut*(1.-seat))*atten;
  let glow=.13+.87*ao;
  let glint=smoothstep(.432,1.75,max(lit.g,lit.b));
  let highlight=lit*(glint*.175+band*.66+border*.131);
  var transmitted=lit;
  if(glass<1.5){
    let pigment=vec3f(.033,.00011,.00031)*(.85+detail+.48*seat);
    transmitted=lit*vec3f(.474,.013,.009)+pigment*glow+highlight*.52;
  }else if(glass<2.5){
    let pigment=vec3f(.128,.009,.0002)*(1.08-.826*st.y+detail+.24*seat+.674*band);
    transmitted=lit*vec3f(.873,.148,.006)+pigment*glow+highlight*.49;
  }else if(glass<3.5){
    let base=vec3f(.161,.0002,.0021)*(.62+.38*ao);
    transmitted=(base+lit*vec3f(.21,.019,.016))*returnLight+highlight*.42;
  }else{
    transmitted=(sqrt(max(vec3f(.0),lit*.131))+lit*.162)*vec3f(1.,.987,.936)+highlight*.533;
  }
  return select(lit,transmitted,p.z>2.32 && x>.33);
}`)

export function tailGlass(name,st,p,ao){
  const kind={ruby:1,amber:2,reflector:3,prism:4}[name]
  return vec4(lenti(st,p,ao,float(kind),output.rgb),output.a)
}

// Shade the full high-profile carcass and its turned ribs together.
// The raised 15-inch lettering is a second, slightly proud skin. A
// single radial mask carries the burnished shoulder across both meshes.
const carbon=wgslFn(`
fn carbonBlack(p:vec3f,st:vec2f,layer:vec3f,wear:vec2f,light:vec3f)->vec3f{
  let d=vec2f(p.y-.341,abs(p.z)-1.275);
  let r=length(d);
  let chalk=1.-smoothstep(.009,.053,abs(r-.292));
  let lip=1.-smoothstep(.003,.014,abs(r-.219));
  let mould=fract(st.x*24.);
  let lod=fwidth(st.x)*24.;
  let fin=(1.-smoothstep(.002,.009+.7*lod,abs(mould-.5)))*
    (1.-smoothstep(.023,.046,abs(r-.253)))*(1.-smoothstep(.019,.12,lod));
  let arch=smoothstep(.467,.69,p.y);
  let deep=1.-smoothstep(.79,.825,abs(p.x));
  let cover=(1.-arch*(.376+.48*deep))*smoothstep(-.057,.064,p.y);
  let talc=smoothstep(.309,.341,r)*(1.-smoothstep(.344,.352,r));
  let mottle=clamp(1.+.231*wear.x+.48*wear.y,.574,1.41);
  let rubber=(.191+.117*chalk+.281*talc-.076*lip)*mottle;
  let raw=layer*vec3f(.837,.926,1.047)*(rubber+.27*deep);
  let wipe=smoothstep(.087,.297,abs(d.x))*chalk*(.0042+.004*wear.x+.006*wear.y);
  let dust=light*vec3f(.98,.804,.629)*(.0024*talc+.00048*chalk);
  let sheen=light*vec3f(.817,.886,1.)*wipe;
  return (raw+sheen+dust)*cover*(1.-.249*fin);
}`)

export function carcass(materials,assets,p,st,light){
  const spun=vec2(st.x.mul(7),st.y.mul(.561))
  const dust=texture(assets.clouds,spun).r.sub(.5)
  const cuts=texture(assets.asphalt,spun.mul(vec2(1.68,.461))).g.sub(.383)
  const marks=vec2(dust,cuts)
  const energy=light.indirect(normalWorld)
  for(const m of materials)m.outputNode=vec4(carbon(p,st,output.rgb,marks,energy),output.a)
}

// Seen from outside, the angled rear glass looks back across the seats.
// Clip the probe at the folded roof, head restraints and driver's head.
// In the cabin both mirrors instead receive their full camera renders.
const returnPath=wgslFn(`
fn mirrorPath(q:vec3f,ray:vec3f,body:mat4x4f,world:vec3f,sky:vec3f)->vec3f{
  let d=(vec4f(ray,0.)*body).xyz;
  let light=dot(sky,vec3f(.19,.638,.172));
  let silver=world*vec3f(.68,.735,.77);
  let seat=q+d*clamp((.61-q.z)/max(.005,d.z),.0,2.35);
  let head=q+d*clamp((.458-q.z)/max(.005,d.z),.0,2.42);
  let face=length((head.xy-vec2f(-.362,1.038))/vec2f(.092,.134));
  let pad=abs(vec2f(abs(seat.x)-.37,seat.y-.871));
  let trim=length(max(vec2f(.0),pad-vec2f(.09,.019)))-.047;
  let line=smoothstep(.007,.017,abs(seat.y-.817));
  let hidden=smoothstep(.784,.835,seat.y);
  let upholstery=light*vec3f(.272,.148,.064)*(.71+.287*line);
  let image=mix(light*vec3f(.017,.014,.017),silver,hidden);
  var reflection=mix(upholstery,image,smoothstep(-.006,.009,trim));
  if(q.x<-.84){
    let foot=q+d*clamp((-.787-q.x)/max(.001,d.x),.0,1.42);
    let bodywork=smoothstep(-.904,-.805,foot.x);
    let belt=foot.y-.827-.019*foot.z;
    let edge=1.-smoothstep(.001,.006,abs(belt));
    let panel=light*vec3f(.081,.083,.092)*smoothstep(-.149,.004,belt);
    let gloss=panel+edge*vec3f(.88,.938,1.)*light;
    let cabin=mix(gloss,reflection,smoothstep(-.005,.003,belt));
    reflection=mix(silver,cabin,bodywork);
  }
  return mix(light*vec3f(.009,.008,.007),reflection,smoothstep(.962,1.164,face));
}`)

export function silvered(m,p,body,light){
  m.outputNode=vec4(returnPath(p,reflectVector,body,output.rgb,light.indirect(vec3(0,1,0))),output.a)
}
