import * as T from 'three/webgpu'
import {attribute,varying,positionWorld,positionLocal,positionGeometry,normalGeometry,transformNormal,faceDirection,texture,uv,cameraPosition,wgslFn,vec2,vec3,vec4,referenceAttribute} from 'three/tsl'
import {rng,TAU} from './route.js'
import {air} from './light.js'
import {pineModel} from './pine.js'

// Leave room for an entire tile edge and the farthest drone position
// inside the resident corridor, even when looking backwards.
export const pineReach={ahead:1430,behind:435}

export function fir(type){
  const {pos,tex,index,shade,far,chord,finish,target}=pineModel(type)
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(tex,2))
  geo.setAttribute('canopy',new T.Float32BufferAttribute(shade,3))
  geo.setAttribute('chord',new T.Float32BufferAttribute(chord,4))
  geo.setAttribute('finish',new T.Float32BufferAttribute(finish,2))
  geo.setIndex(index)
  geo.computeVertexNormals()
  const normals=geo.attributes.normal.array
  const tip=new Int16Array(target.length*4)
  for(let i=0;i<target.length;i++)for(let j=0;j<3;j++){
    tip[i*4+j]=Math.round(16383*(normals[target[i]*3+j]-normals[i*3+j]))
  }
  geo.setAttribute('tipNormal',new T.Int16BufferAttribute(tip,4,true))
  geo.computeBoundingSphere()
  const proxy=new T.BufferGeometry()
  proxy.attributes={...geo.attributes}
  proxy.setIndex(far)
  proxy.boundingSphere=geo.boundingSphere
  return {geometry:geo,proxy}
}

const backlit=wgslFn(`
fn branchLighting(tex:vec4f,form:vec4f,p:vec3f,local:vec3f,n:vec3f,eye:vec3f,dir:vec3f,light:vec3f,sky:vec3f,lit:f32,gold:f32,winter:f32)->vec4f{
  let isWood=1.-step(.5,form.z);
  let colour=clamp(tex.g*2.22-.154,.036,1.28);
  let onTip=.37+form.y*.81;
  let low=mix(vec3f(.038,.054,.028),vec3f(.058,.076,.042),step(1.5,form.z));
  let wax=mix(vec3f(.81,.91,1.08),vec3f(1.12,1.02,.76),form.w);
  let needles=mix(low*colour,vec3f(.128,.154,.082),max(0.,tex.b-.14)*.36)*onTip*wax;
  let tangent=normalize(vec3f(-n.z,.00001,n.x));
  let grain=normalize(n+1.85*(tangent*(tex.r-.5)+vec3f(0.,tex.b-.5,0.)));
  let patina=mix(vec3f(.152,.112,.076),vec3f(.248,.224,.162),form.w);
  let bark=tex.g*tex.g*(patina+vec3f(.082,.076,.061)*tex.g);
  let ao=mix(.19,1.08,smoothstep(.12,1.,form.x));
  // Coarse ice catches on the upward fans of a bough, leaving dark
  // needles below. The last few firs stay legible against the snow.
  let exposed=.28*local.y+.24*form.y+.115*form.w+.276*tex.g+.419*tex.b+.16*n.y;
  let snow=winter*smoothstep(94.,158.,p.y)*smoothstep(.68,.88,exposed);
  let frost=mix(needles,vec3f(.72,.80,.92)*(.58+.36*form.x),snow);
  let plant=mix(frost,bark,isWood)*(.72+.33*form.x);
  let scatter=pow(max(dot(dir,normalize(p-eye)),0.),5.);
  let star=clamp(.49+.37*form.y+.27*local.y+.096*tex.g,.11,1.1);
  let facing=abs(dot(dir,n));
  let through=(.18+.52*facing+scatter*.48)*star*(.64+.42*ao);
  let direct=light*lit*mix(through,.014+.92*max(0.,dot(dir,grain)),isWood);
  let hemisphere=(sky*.235+vec3f(.095,.102,.115)*(.42+.58*local.y))*(.34+.78*ao);
  let age=smoothstep(.0,.427,local.y);
  let barkFill=.56+.459*age+.173*facing+.061*grain.y;
  let bleached=mix(plant,vec3f(.071,.041,.023)*(.26+1.35*tex.g),.46*step(.52,-form.z));
  let body=bleached*(hemisphere*mix(1.,barkFill,isWood)+direct);
  let rim=vec3f(.11,.11,.059)*scatter*tex.b*onTip*(.14+.86*lit)*(1.-isWood);
  // Atmospheric haze takes the fine tips first. Stagger the last
  // visible branches by tree, independent of frame rate.
  let forward=smoothstep(-68.,135.,eye.z-p.z);
  let reach=mix(${pineReach.behind}.,${pineReach.ahead}.,forward);
  let fade=smoothstep(.64+.135*form.w,.88+.12*form.w,length(p-eye)/reach);
  return vec4f(aerial(body+rim,p,eye,dir,gold),tex.a*(1.-fade));
}`,[air])

export function firMaterial(a,l){
  const m=new T.MeshBasicNodeMaterial({map:a.sprays,alphaTest:.32,fog:false,side:T.DoubleSide})
  // The shared material draws a different compact list per species,
  // distance and lens. Follow the current object, never the matrix
  // buffer bound when the shader was first compiled.
  const pose=referenceAttribute('instanceMatrix','mat4')
  const slide=attribute('chord','vec4').mul(pose[0].w)
  m.positionNode=positionLocal.add(pose.mul(vec4(slide.xyz,0)).xyz)
  const wax=pose[0].x.mul(.3428).add(pose[2].x.mul(.713)).fract()
  const form=attribute('canopy','vec3')
  const finish=form.xy.add(attribute('finish','vec2').mul(pose[0].w))
  const twig=varying(vec4(finish,form.z,wax))
  const axis=form.z.greaterThan(0).select(vec2(0,1),vec2(1,0))
  const st=varying(uv().add(axis.mul(slide.w)))
  const high=texture(a.sprays,st)
  const up=vec3(0,1,0)
  const point=positionWorld
  const sun=l.foliage(point,up)
  const local=normalGeometry.add(attribute('tipNormal','vec4').xyz.mul(pose[0].w.mul(2)))
  const normal=varying(transformNormal(local,pose)).normalize().mul(faceDirection)
  const color=backlit(high,twig,point,varying(positionGeometry.add(slide.xyz)),normal,cameraPosition,l.dir,l.sunColor,l.local(up),sun,l.gold,l.highland)
  m.colorNode=color.rgb
  m.opacityNode=color.a
  return m
}

// A sun-bleached bole with snapped branches. Length is local Y so the
// instance transform can aim it between two measured points on a slope.
export function windfall(){
  const rng0=rng(578913),p=[],st=[],wood=[],faces=[]
  function vertex(x,y,z,u,v,shade){
    p.push(x,y,z)
    st.push(.506+.486*u,.012+.479*v)
    wood.push(shade,0,-1)
    return p.length/3-1
  }
  const n=12
  const upper=Array.from({length:n},()=>1.+.043*(rng0()-.53))
  const lower=Array.from({length:n},()=>.026*(rng0()-.46))
  const lobe=Array.from({length:n},()=>.447+.081*rng0())
  for(let j=0;j<4;j++)for(let end=0;end<2;end++){
    for(let i=0;i<=n;i++){
      const a=TAU*i/n,t=j+end
      const y=t===0?lower[i%n]:t===4?upper[i%n]:t*.25
      const r=(1.-.42*y)*lobe[i%n]+.043*Math.sin(a*2+1.12*y)
      const k=vertex(Math.cos(a)*r,y,Math.sin(a)*r,i/n,end,.518+.38*rng0())
      if(end&&i)faces.push(k,k-n-2,k-1,k,k-n-1,k-n-2)
    }
  }
  for(const top of [0,1]){
    const center=vertex(0,top?.983:.021,0,.48,.63,.994)
    const start=top?(n+1)*7:0
    for(let i=0;i<n;i++)faces.push(center,start+i+top,start+i+1-top)
  }
  for(let k=0;k<13;k++){
    const a=TAU*rng0(),x=Math.cos(a),z=Math.sin(a)
    const y=.12+rng0()*.78,h=.55+rng0()**1.8*1.06
    for(let j=0;j<=1;j++)for(let i=0;i<=4;i++){
      const angle=i*TAU/4,r=j?.023:.137
      const arm=j?h:.219,side=Math.sin(angle)*r
      const v=vertex(x*arm-z*side,y+.079*Math.cos(angle)*r+.029*j,z*arm+x*side,.71+.21*i/4,.48+.34*j,.771)
      if(j&&i)faces.push(v,v-1,v-6,v,v-6,v-5)
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(p,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(st,2))
  geo.setAttribute('canopy',new T.Float32BufferAttribute(wood,3))
  geo.setAttribute('chord',new T.Float32BufferAttribute(new Float32Array(p.length/3*4),4))
  geo.setAttribute('finish',new T.Float32BufferAttribute(new Float32Array(p.length/3*2),2))
  geo.setAttribute('tipNormal',new T.Int16BufferAttribute(new Int16Array(p.length/3*4),4,true))
  geo.setIndex(faces)
  geo.computeVertexNormals()
  return geo
}
