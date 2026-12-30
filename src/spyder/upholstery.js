import * as T from 'three/webgpu'
import {wgslFn,vec2,vec3,texture,positionGeometry,uniform,uv,mix,normalWorld,cameraPosition,positionWorld,reflectVector,vec4} from 'three/tsl'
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

// Preserve the folds while reading the 300 mm scan in metres. The
// saddle texture stores lightness in R and signed pore gradients in GB.
export function hide(a,light,tint=0xb67a48,roughness=.571,grain=1){
  const material=new T.MeshStandardNodeMaterial({roughness})
  const p=positionGeometry
  const plane=vec2(p.x.add(p.z.mul(.714)),p.y.sub(p.z.mul(.671)))
  const sample=texture(a['valdora-saddle'],plane.mul(3.33333))
  const seed=sample.r.sub(.5),pores=sample.gb.sub(.5)
  const press=uniform(grain)
  const dye=uniform(new T.Color(tint))
  const sheen=uniform(roughness)
  // Subtle macro-scale hide tension waves so flat panels break up specularly.
  const wave=p.x.mul(27.).add(p.z.mul(19.)).sin().mul(p.y.mul(31.).cos()).mul(.045)
  const speck=seed.mul(.56).add(pores.x.mul(.29)).add(wave).mul(press)
  const cavity=p.y.smoothstep(.34,.74).mul(.56).add(.44)
  material.colorNode=dye.mul(speck.add(1)).mul(cavity)
  material.normalNode=emboss(seed.add(pores.y.mul(.25)).add(wave.mul(2.4)).mul(.00076).mul(press))
  material.roughnessNode=sheen.sub(seed.mul(.44)).sub(pores.x.mul(.22)).sub(wave.mul(1.2)).clamp(.22,.92)
  material.emissiveNode=light.polish(5.0,.0045,.064).mul(vec3(1.,.944,.897))
    .add(light.bounce.mul(dye).mul(.062).mul(cavity)).mul(speck.add(1))
  return material
}

export function walnut(a,light){
  const wood=new T.MeshPhysicalNodeMaterial({
    roughness:.20,clearcoat:.98,clearcoatRoughness:.062,specularIntensity:.44
  })
  const p=positionGeometry
  // Trace walnut veneer continuously along the torus circumference (uv.x)
  // and around the grip cross-section (uv.y) for zero stretching or seams.
  const longitudinal=uv().x
  const wrap=uv().y
  const section=p.xy.length().sub(.184)
  const side=p.z.mul(.65).sub(section.mul(.726))
  const seam=side.mul(1491).sin().abs()
  const figure=longitudinal.mul(18.8495).sin().mul(.042)
  const row=wrap.mul(1.85).add(.18).add(figure)
  const fibres=texture(a['valdora-walnut'],vec2(longitudinal.mul(2.),row))
  const grain=fibres.r.sub(.5)
  const pore=fibres.g.sub(.5)
  const lamination=seam.smoothstep(.13,.23).mul(.24).add(.78)
  const varnish=grain.mul(2.95).add(pore.mul(.65)).add(.55).clamp(.015,.994)
  const woodTone=mix(vec3(.082,.018,.003),vec3(.69,.275,.034),varnish)
  // Subtle darker patina & polish where hands grip at 9 and 3 o'clock.
  const gripZone=p.x.abs().smoothstep(.12,.182).mul(p.y.abs().smoothstep(.11,0))
  const worn=section.mul(41.).add(.5).clamp().mul(.109).add(.936).mul(gripZone.mul(-.09).add(1))
  wood.colorNode=woodTone.mul(lamination).mul(worn)
  wood.normalNode=emboss(grain.mul(.000078).add(pore.mul(.000042)))
  wood.roughnessNode=grain.mul(-.15).add(.19).sub(gripZone.mul(.06)).clamp(.08,.38)
  wood.emissiveNode=light.polish(.46,.022,.28).add(woodTone.mul(.036).mul(light.bounce))
  return wood
}

// Seats, door cards and console are part of the externally visible shell.
// Preserve the scanned grain size, colour and roughness across the seam
// where the fixed tunnel meets the stitched boot.
export function dress(skin,a,p,light,body){
  const plane=vec2(p.x.add(p.z.mul(.714)),p.y.sub(p.z.mul(.671)))
  const sample=texture(a['valdora-saddle'],plane.mul(3.33333))
  const seed=sample.r.sub(.5),pores=sample.gb.sub(.5)
  const speck=seed.mul(.557).add(pores.x.mul(.255))
  const ring=p.xz.sub(vec2(-.025,.032)).length()
  const edge=ring.smoothstep(.062,.085).mul(.74).add(.26)
  const top=p.y.smoothstep(.411,.451)
  const shadow=mix(1,edge,top)
  const footwell=p.y.smoothstep(.31,.72).mul(.46).add(.54)
  const work=tailoring(p)
  const thread=work.w
  const dye=work.y.mul(shadow).mul(footwell)
  const wear=work.z
  const tint=mix(vec3(1),vec3(1.42,1.74,2.1),thread)
  skin.colorNode=skin.colorNode.mul(speck.add(1)).mul(dye).mul(tint)
  const lacquer=wear.mul(.32).oneMinus()
  skin.normalNode=emboss(seed.add(pores.y.mul(.24)).mul(.00074)
    .mul(lacquer).add(work.x.mul(.00165)))
  skin.roughnessNode=seed.mul(-.38).sub(pores.x.mul(.18)).add(.56).sub(wear.mul(.27)).add(thread.mul(.26)).clamp(.22,.82)
  const cosine=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().clamp()
  const polished=wear.mul(1.05).add(.82)
  const grazing=cosine.oneMinus().pow(3).mul(9.2)
  // Keep directional contrast in the open cockpit: reduce flat ambient
  // amber fill in recesses while preserving warm sky sheen on bolsters.
  const ray=vec4(reflectVector,0).mul(body).xyz
  const side=ray.x.abs().mul(.41).add(ray.y.mul(.81)).sub(ray.z.mul(.31))
  const sky=side.smoothstep(.22,.99).pow(3.7)
  const diffuse=light.indirect(normalWorld)
  const upFacing=normalWorld.y.mul(.5).add(.5).clamp(0,1)
  const amber=diffuse.mul(vec3(1.,.82,.34)).mul(.135).mul(upFacing).mul(dye).mul(skin.colorNode)
  const broad=diffuse.mul(sky.mul(.165).add(.004)).mul(wear).mul(dye).mul(vec3(1.,.893,.61))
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
