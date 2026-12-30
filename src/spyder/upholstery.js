import * as T from 'three/webgpu'
import {wgslFn,vec2,vec3,texture,positionGeometry,uniform,uv,mix,normalWorld,cameraPosition,positionWorld,reflectVector,vec4} from 'three/tsl'
import {emboss,triplanarSample} from '../trim.js'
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

// Preserve the folds while reading the 300 mm scan in metres with zero UV stretch.
// yOffset lifts local-origin parts (like the shift gaiter at y=0.578) into cabin height
// so footwell cavity darkening never turns the gaiter muddy dark brown!
export function hide(a,light,tint=0xb67a48,roughness=.50,grain=1,yOffset=0){
  const material=new T.MeshStandardNodeMaterial({roughness})
  const p=positionGeometry
  const sample=triplanarSample(a['valdora-saddle'],p,3.33333).toVar()
  const seed=sample.r.sub(.5),pores=sample.gb.sub(.5)
  const press=uniform(grain)
  const dye=uniform(new T.Color(tint))
  const sheen=uniform(roughness)
  // Subtle organic hide grain variation & supple leather tension waves
  const wave=p.x.mul(27.).add(p.z.mul(19.)).sin().mul(p.y.mul(31.).cos()).mul(.028)
  const speck=seed.mul(.62).add(pores.x.mul(.30)).add(wave).mul(press)
  const cavity=p.y.add(yOffset).smoothstep(.34,.74).mul(.52).add(.48)
  material.colorNode=dye.mul(speck.add(1)).mul(cavity)
  material.normalNode=emboss(seed.add(pores.y.mul(.28)).add(wave.mul(1.6)).mul(.00046).mul(press))
  material.roughnessNode=sheen.sub(seed.mul(.44)).sub(pores.x.mul(.20)).sub(wave.mul(.9)).clamp(.26,.90)
  // Satin Italian saddle-leather grazing sheen without plastic wet highlights
  material.emissiveNode=light.polish(4.8,.0042,.048).mul(vec3(1.,.935,.865))
    .add(light.bounce.mul(dye).mul(.052).mul(cavity)).mul(speck.add(1))
  return material
}

// Seamless C-infinity periodic book-matched laminated Italian walnut grain + open wood pores.
// Returns vec4f(albedoRGB, poreRelief). Zero UV seam across u=0<->1 AND wrap=0<->1!
const walnutGrain=wgslFn(`
fn walnutGrain(u:f32,wrap:f32,side:f32,tex:vec3f)->vec4f{
  let phi=u*6.2831853;
  let theta=wrap*6.2831853;
  // Two glued hardwood lamination halves separated by central black ebony inlay pinstripe
  let halfSign=select(-1.,1.,side>=0.);
  let halfShift=select(0.,1.73,side>=0.);
  // Periodic cross-section coordinate (seamless across wrap=0<->1!)
  let c1=cos(theta)+.35*sin(theta);
  let c2=sin(theta)-.28*cos(theta);
  // Gentle longitudinal hardwood grain drift along rim circumference (integer harmonics = zero seam!)
  let drift=.28*sin(phi*2.+halfShift)+.16*cos(phi*5.-halfShift*1.3)+.09*sin(phi*9.+halfShift*.7);
  let bandA=c1*4.6+drift*1.45+halfShift;
  let bandB=c2*9.2-drift*1.10+halfShift*1.9;
  // Crisp parallel straight walnut growth rings + secondary fine hardwood fibers
  let ring1=.5+.5*sin(bandA*6.2831853+1.3*sin(bandB*2.1));
  let ring2=.5+.5*sin(bandA*14.0+bandB*3.1+.9*sin(phi*4.+halfShift));
  let latewood=smoothstep(.64,.94,ring1)*.68+smoothstep(.70,.96,ring2)*.32;
  // Fine elongated dark longitudinal walnut vessel pores (18:1 stretch along rim, fwidth-safe!)
  let pU=phi*7.0+halfShift*2.3;
  let pV=(c1*18.5+c2*11.0+drift*2.4);
  let poreWave=sin(pU+sin(pV*1.7)*1.4)*sin(pV*3.14159);
  let fw=max(.0005,length(fwidth(vec2f(u,wrap))));
  let poreAA=1.-smoothstep(.0035,.016,fw);
  let vessel=smoothstep(.74,.96,poreWave)*poreAA;
  // Blend real valdora-walnut.webp scan variation with crisp laminated straight grain
  let scanTone=clamp((tex.r-.5)*1.45+(tex.g-.5)*.45,-.36,.36);
  // Deep saturated fiery golden-amber lacquered Italian walnut (matched to spyder/28.jpg — zero pale driftwood!)
  let earlyCol=vec3f(.55,.142,.007);
  let midCol=vec3f(.230,.046,.003);
  let lateCol=vec3f(.044,.009,.001);
  var col=mix(earlyCol,midCol,clamp(.42+.52*latewood-scanTone*.78,0.,1.));
  col=mix(col,lateCol,clamp(smoothstep(.60,.96,latewood)*.76+vessel*.60,0.,1.));
  // Authentic slight book-match tone shift across the central laminated glue joint
  col=col*(1.+halfSign*.045);
  // Razor-crisp dark ebony central lamination pinstripe
  let inlay=smoothstep(.00040,.00120,abs(side));
  col=mix(vec3f(.024,.009,.002),col,inlay);
  let relief=(.5-latewood)*.000045-vessel*.000085+(tex.g-.5)*.000032;
  return vec4f(col,relief);
}`)

export function walnut(a,light){
  const wood=new T.MeshPhysicalNodeMaterial({
    roughness:.12,clearcoat:.98,clearcoatRoughness:.028,specularIntensity:.55
  })
  const p=positionGeometry
  const longitudinal=uv().x
  const wrap=uv().y
  const section=p.xy.length().sub(.184)
  const side=p.z.mul(.65).sub(section.mul(.726))
  // Wide periodic scan window [0.26, 0.74] of valdora-walnut.webp (zero tiger-stripe edge, zero seam!)
  const figure=longitudinal.mul(Math.PI*4).sin().mul(.018).add(longitudinal.mul(Math.PI*8).cos().mul(.008))
  const row=wrap.mul(Math.PI*2).cos().mul(-.22).add(.50).add(figure).clamp(.26,.74)
  const fibres=texture(a['valdora-walnut'],vec2(longitudinal.mul(3.),row)).rgb
  const w=walnutGrain(longitudinal,wrap,side,fibres).toVar()
  // Subtle hand-worn patina & gloss along the 9 and 3 o'clock grip zones
  const gripZone=p.x.abs().smoothstep(.12,.182).mul(p.y.abs().smoothstep(.11,0))
  const worn=section.mul(41.).add(.5).clamp().mul(.09).add(.95).mul(gripZone.mul(-.05).add(1))
  wood.colorNode=w.rgb.mul(worn)
  wood.normalNode=emboss(w.a)
  wood.roughnessNode=w.a.mul(-180.).add(.12).sub(gripZone.mul(.025)).clamp(.07,.19)
  // Tight crisp glassy clearcoat highlight without milky diffuse haze (deep glowing amber walnut!)
  wood.emissiveNode=light.polish(.09,.004,.045).mul(vec3(1.08,.90,.68)).add(w.rgb.mul(.028).mul(light.bounce))
  return wood
}

// Seats, door cards and console are part of the externally visible shell.
// Branch-skipped tri-planar leather grain keeps bolsters, pleats, piping,
// headrests and tunnel stretch-free with authentic warm saddle satin sheen.
export function dress(skin,a,p,light,body){
  const sample=triplanarSample(a['valdora-saddle'],p,3.33333).toVar()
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
  // Rich warm Italian saddle leather saturation (avoid washed yellow highlight cast)
  const saddleRich=vec3(.92,.69,.43)
  const tint=mix(saddleRich,vec3(1.38,1.58,1.82),thread)
  skin.colorNode=skin.colorNode.mul(speck.add(1)).mul(dye).mul(tint)
  const lacquer=wear.mul(.34).oneMinus()
  skin.normalNode=emboss(seed.add(pores.y.mul(.26)).mul(.00042)
    .mul(lacquer).add(work.x.mul(.00165)))
  // Satin bolster sheen (0.34..0.48 on smooth worn crests, 0.60..0.76 in deep stitched pleats)
  skin.roughnessNode=seed.mul(-.38).sub(pores.x.mul(.16)).add(.49).sub(wear.mul(.22)).add(thread.mul(.28)).clamp(.24,.82)
  const cosine=normalWorld.dot(cameraPosition.sub(positionWorld).normalize()).abs().clamp()
  const polished=wear.mul(1.05).add(.85)
  const grazing=cosine.oneMinus().pow(2.8).mul(6.5)
  const ray=vec4(reflectVector,0).mul(body).xyz
  const side=ray.x.abs().mul(.41).add(ray.y.mul(.81)).sub(ray.z.mul(.31))
  const sky=side.smoothstep(.20,.98).pow(3.4)
  const diffuse=light.indirect(normalWorld)
  const upFacing=normalWorld.y.mul(.5).add(.5).clamp(0,1)
  // Calm horizontal centre-tunnel wash so tunnel saddle leather matches warm caramel console face!
  const tunnelCalm=p.x.abs().smoothstep(.11,.17).max(p.y.smoothstep(.58,.66))
  const horizScale=mix(.30,1.,tunnelCalm)
  const shadowWarm=diffuse.dot(vec3(.28,.62,.10)).mul(vec3(.13,.076,.032)).mul(dye).mul(horizScale)
  const amber=diffuse.mul(vec3(1.,.78,.32)).mul(.065).mul(upFacing).mul(dye).mul(skin.colorNode).mul(horizScale)
  const broad=diffuse.mul(sky.mul(.090).add(.004)).mul(wear).mul(dye).mul(vec3(1.,.90,.66)).mul(horizScale)
  const polish=skin.emissiveNode.mul(grazing.add(polished)).mul(dye)
  skin.emissiveNode=polish.add(amber).add(broad).add(shadowWarm)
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
