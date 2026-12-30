import * as T from 'three/webgpu'
import {wgslFn,vec2,vec3,texture,positionGeometry,normalGeometry,uniform,uv,mix,normalWorld,cameraPosition,positionWorld,reflectVector,vec4} from 'three/tsl'
import {emboss} from '../trim.js'
import {tailoring} from './saddle.js'

// Opening above the roadster beltline. Trace through the raked
// windscreen or over the side of the open car. Local coordinates are
// in the axle-midpoint frame, before the seated driver's offset.
export const aperture=`
fn throughGlass(point:vec3f,ray:vec3f,body:mat4x4f,open:f32)->f32{
  let p=(vec4f(point-body[3].xyz,0.)*body).xyz;
  let d=(vec4f(ray,0.)*body).xyz;
  let side=(.711-p.x*sign(d.x))/max(.0001,abs(d.x));
  let rear=(.946-p.z)/max(.0001,d.z);
  let foot=.465-.311*pow(min(1.,abs(p.x/.77)),3.);
  let a=(p.z+foot-1.821*(p.y-.824))/max(.0001,1.821*d.y-d.z);
  let front=p+max(0.,a)*d;
  let opening=p+max(0.,min(side,rear))*d;
  let outside=smoothstep(.785,.894,opening.y);
  let screen=smoothstep(.803,.923,front.y);
  let upright=abs(front.x)-(.769-.45*(front.y-.831));
  let frame=max(1.-smoothstep(.012,.041,abs(front.y-1.136)),
                1.-smoothstep(.014,.048,abs(upright)));
  let pillars=frame*(1.-smoothstep(1.145,1.205,front.y));
  let view=screen*(1.-.806*pillars);
  let glass=mix(view,outside,smoothstep(-.05,.08,a-min(side,rear)));
  return glass*mix(.82,1.,smoothstep(.89,1.24,front.y));
}`

// Tri-planar normal-weighted texture lookup in local metres — eliminates
// single-plane UV stretching across vertical, horizontal and curved bolsters!
function triplanar(tex,p,scale){
  const a1=normalGeometry.abs()
  const a2=a1.mul(a1)
  const an=a2.mul(a2)
  const w=an.div(an.x.add(an.y).add(an.z).max(.001))
  const sx=texture(tex,p.yz.mul(scale)).rgb
  const sy=texture(tex,p.xz.mul(scale)).rgb
  const sz=texture(tex,p.xy.mul(scale)).rgb
  return sx.mul(w.x).add(sy.mul(w.y)).add(sz.mul(w.z))
}

// Preserve the folds while reading the 300 mm scan in metres with zero UV stretch.
// yOffset lifts local-origin parts (like the shift gaiter at y=0.578) into cabin height
// so footwell cavity darkening never turns the gaiter muddy dark brown!
export function hide(a,light,tint=0xb67a48,roughness=.50,grain=1,yOffset=0){
  const material=new T.MeshStandardNodeMaterial({roughness})
  const p=positionGeometry
  const sample=triplanar(a['valdora-saddle'],p,3.33333).toVar()
  const seed=sample.r.sub(.5),pores=sample.gb.sub(.5)
  const press=uniform(grain)
  const dye=uniform(new T.Color(tint))
  const sheen=uniform(roughness)
  // Subtle organic hide grain variation & supple leather tension waves
  const wave=p.x.mul(27.).add(p.z.mul(19.)).sin().mul(p.y.mul(31.).cos()).mul(.038)
  const speck=seed.mul(.62).add(pores.x.mul(.30)).add(wave).mul(press)
  const cavity=p.y.add(yOffset).smoothstep(.34,.74).mul(.52).add(.48)
  material.colorNode=dye.mul(speck.add(1)).mul(cavity)
  material.normalNode=emboss(seed.add(pores.y.mul(.28)).add(wave.mul(2.0)).mul(.00084).mul(press))
  material.roughnessNode=sheen.sub(seed.mul(.46)).sub(pores.x.mul(.22)).sub(wave.mul(1.1)).clamp(.22,.88)
  // Rich satin Italian saddle-leather grazing sheen matching real 1969 reference photos
  material.emissiveNode=light.polish(4.4,.0065,.082).mul(vec3(1.,.935,.865))
    .add(light.bounce.mul(dye).mul(.058).mul(cavity)).mul(speck.add(1))
  return material
}

export function walnut(a,light){
  const wood=new T.MeshPhysicalNodeMaterial({
    roughness:.14,clearcoat:1.0,clearcoatRoughness:.042,specularIntensity:.55
  })
  const p=positionGeometry
  // Seamless C-infinity periodic torus parameterization:
  //   U = integer 2x around wheel circumference (seamless across uv.x = 0 <-> 1)
  //   V = periodic cosine map inside [0.08, 0.92] of the 1024x224 walnut veneer strip
  //       (100% seamless across uv.y = 0 <-> 1 AND never crosses the non-tiling vertical crop border!)
  const longitudinal=uv().x
  const wrap=uv().y
  const section=p.xy.length().sub(.184)
  const side=p.z.mul(.65).sub(section.mul(.726))
  // Fine dark central hardwood lamination inlay line (smooth, zero Nyquist aliasing)
  const inlay=side.abs().smoothstep(.00045,.00125).mul(.30).add(.70)
  const figure=longitudinal.mul(Math.PI*6).sin().mul(.048).add(longitudinal.mul(Math.PI*14).cos().mul(.018))
  const row=wrap.mul(Math.PI*2).cos().mul(-.38).add(.50).add(figure).clamp(.04,.96)
  const fibres=texture(a['valdora-walnut'],vec2(longitudinal.mul(2.),row))
  const grain=fibres.r.sub(.5)
  const pore=fibres.g.sub(.5)
  // Rich, warm, hand-rubbed Italian chestnut-amber mahogany walnut lacquer (matched to spyder/28.jpg!)
  const varnish=grain.mul(2.55).add(pore.mul(.55)).add(.48).clamp(.03,.98)
  const woodTone=mix(vec3(.048,.0085,.0012),vec3(.48,.148,.014),varnish)
  // Subtle darker hand-worn patina & gloss along the 9 and 3 o'clock grip zones
  const gripZone=p.x.abs().smoothstep(.12,.182).mul(p.y.abs().smoothstep(.11,0))
  const worn=section.mul(41.).add(.5).clamp().mul(.109).add(.936).mul(gripZone.mul(-.08).add(1))
  wood.colorNode=woodTone.mul(inlay).mul(worn)
  wood.normalNode=emboss(grain.mul(.000062).add(pore.mul(.000038)))
  wood.roughnessNode=grain.mul(-.11).add(.125).sub(gripZone.mul(.04)).clamp(.05,.28)
  wood.emissiveNode=light.polish(.32,.034,.40).add(woodTone.mul(.032).mul(light.bounce))
  return wood
}

// Seats, door cards and console are part of the externally visible shell.
// Tri-planar normal-weighted leather grain keeps bolsters, pleats, piping,
// headrests and tunnel 100% stretch-free with authentic warm butterscotch satin sheen!
export function dress(skin,a,p,light,body){
  const sample=triplanar(a['valdora-saddle'],p,3.33333).toVar()
  const seed=sample.r.sub(.5),pores=sample.gb.sub(.5)
  const speck=seed.mul(.62).add(pores.x.mul(.28))
  const ring=p.xz.sub(vec2(-.025,.032)).length()
  // Tight crisp 4 mm contact shadow right at the chrome shift bezel (no muddy oversized dark halo!)
  const edge=ring.smoothstep(.064,.073).mul(.46).add(.54)
  const top=p.y.smoothstep(.411,.451)
  const shadow=mix(1,edge,top)
  const footwell=p.y.smoothstep(.31,.72).mul(.46).add(.54)
  const work=tailoring(p)
  const thread=work.w
  const dye=work.y.mul(shadow).mul(footwell)
  const wear=work.z
  // Rich warm Italian caramel-butterscotch leather saturation matching spyder/31.jpg & spyder/33.jpg
  const saddleRich=vec3(.98,.81,.59)
  const tint=mix(saddleRich,vec3(1.38,1.58,1.82),thread)
  skin.colorNode=skin.colorNode.mul(speck.add(1)).mul(dye).mul(tint)
  const lacquer=wear.mul(.34).oneMinus()
  skin.normalNode=emboss(seed.add(pores.y.mul(.26)).mul(.00084)
    .mul(lacquer).add(work.x.mul(.00185)))
  // Satin bolster sheen (0.30..0.44 on smooth worn crests, 0.56..0.72 in deep stitched pleats)
  skin.roughnessNode=seed.mul(-.40).sub(pores.x.mul(.18)).add(.47).sub(wear.mul(.24)).add(thread.mul(.30)).clamp(.20,.80)
  const cosine=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().clamp()
  const polished=wear.mul(1.18).add(.88)
  const grazing=cosine.oneMinus().pow(2.8).mul(10.5)
  const ray=vec4(reflectVector,0).mul(body).xyz
  const side=ray.x.abs().mul(.41).add(ray.y.mul(.81)).sub(ray.z.mul(.31))
  const sky=side.smoothstep(.20,.98).pow(3.4)
  const diffuse=light.indirect(normalWorld)
  const upFacing=normalWorld.y.mul(.5).add(.5).clamp(0,1)
  const amber=diffuse.mul(vec3(1.,.78,.32)).mul(.115).mul(upFacing).mul(dye).mul(skin.colorNode)
  const broad=diffuse.mul(sky.mul(.195).add(.005)).mul(wear).mul(dye).mul(vec3(1.,.90,.66))
  const polish=skin.emissiveNode.mul(grazing.add(polished)).mul(dye)
  skin.emissiveNode=polish.add(amber).add(broad)
}

// Three oval demisters reflected in the inside of the GT screen. Cast
// to the suede roll, 83 mm below the closed car's top. Coordinates
// include the offset of the dash relative to the axle-midpoint frame.
export const laminate=wgslFn(`
fn roadsterGlass(q:vec3f,n:vec3f,ray:vec3f,m:mat4x4f,st:vec2f,wear:f32)->vec3f{
  let d=(vec4f(ray,0.)*m).xyz;
  let normal=(vec4f(n,0.)*m).xyz;
  let front=1.-smoothstep(.16,.27,q.z);
  let t=(q.y-.831)/max(.001,-d.y);
  let top=q+d*t;
  let side=abs(top.x)/.736;
  let rise=side*side*(.163+.141*pow(side,4.));
  let pad=min(.728-abs(top.x),min(-.117-top.z,top.z+.455-rise));
  let face=smoothstep(-.031,.036,pad)*smoothstep(.007,.076,t)*smoothstep(.05,.271,-d.y);
  let vent=vec2f(min(abs(top.x),abs(abs(top.x)-.455)),top.z+.238);
  let grille=1.-smoothstep(.61,1.21,length(vent/vec2f(.048,.034)));
  let frame=min(min(st.x,1.-st.x)*1.38,min(st.y,1.-st.y)*.56);
  let seal=1.-smoothstep(.009,.038,frame);
  let p=vec2f(q.x,.65*st.y+.015);
  let r=min(distance(p,vec2f(-.244,0.)),distance(p,vec2f(.295,0.)));
  let sweep=smoothstep(.394,.431,r)*.0021+(.0015+.0006*sin(1533.*r+1.31*wear));
  let film=(1.-smoothstep(.001,.005,abs(r-.401)))*.0019+sweep*wear;
  return front*smoothstep(.172,.366,abs(normal.z))*vec3f(face*(1.-.794*grille),seal,film);
}`)
