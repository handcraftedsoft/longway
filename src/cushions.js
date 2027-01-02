import * as T from 'three/webgpu'
import {wgslFn,texture,attribute,varying,positionGeometry,positionWorld,cameraPosition,vec3} from 'three/tsl'
import {shoreAir} from './light.js'
import {deltaSurface,surveyBlocks} from './floodplain.js'
import {rng,smooth,noise} from './math.js'
import daylight from './daylight.json' with {type:'json'}
import {COUNT} from './mountain-grid.js'
import {countIndirect,gpuAttribute,indirect,computeKernel,makeBuffer,generatedInstances} from './gpu.js'
import {hizOcclusionWGSL} from './hiz.js'

// Hebe and mountain totara on the opposite shore. Extend the low,
// rounded cushions above the resolution of the surveyed moraine.
// Colonies follow its western shoulder and avoid the active chute.
export function cushions(survey){
  const random=rng(568639)
  const ground=deltaSurface(surveyBlocks(survey,853,2070,6640,7710))
  const sites=[],size=[]
  for(let j=0;j<6534;j++){
    const u=485+678*random(),s=6700+838*random()
    const x=u+3150*smooth(4600,13800,s)
    const y=ground(x,s)
    if(y<5.3||y>202)continue
    const fall=7216-s+.291*(u-965)+11.4*Math.sin(.016*u)+3.6*Math.sin(.063*u)
    const gap=u-955+.393*fall+28*(noise(.021*u,.018*s)-.5)
    const south=smooth(-37,72,fall)
    const chute=smooth(1.259,.817,Math.abs(gap)/(58+.72*Math.max(0,fall)))*south
    const field=.63*noise(.0141*u,.016*s)+.37*noise(.041*u,.039*s)
    const colony=smooth(.329,.818,field)*smooth(7,26,y)*smooth(1157,961,u)
    if(random()>colony*(1.-chute))continue
    const r=1.93+random()**2*5.42
    const span=3+Math.trunc(random()*7)
    const hue=random()
    for(let i=0;i<span;i++){
      const a=i?x+(random()-.5)*r*3:x
      const b=i?s+(random()-.5)*r*3:s
      const floor=ground(a,b)
      if(!Number.isFinite(floor)||floor<5.4)continue
      const width=i?r*(.25+.52*random()):r
      const depth=width*(.637+.651*random())
      const h=width*(.58+.43*random())
      sites.push(a,floor+.207*h,-b,.74*hue+.26*random())
      size.push(width,h,depth,random())
    }
  }
  return {sites,size,ground}
}

// Small, wind-pruned bushes on the shoulder above the river crossing.
// Clusters interrupt the skyline, with open runs for slides between them.
export function riverScrub(survey){
  const random=rng(771801)
  const window={left:-832,start:2816,width:896,height:1280}
  const ground=deltaSurface(surveyBlocks(survey,-834,66,2814,4098))
  const sites=[],size=[]
  for(let j=0;j<2228;j++){
    const far=j<1519
    const x=far?-658+534*random():-276+173*random()
    const s=far?3108+552*random():3295+487*random(),y=ground(x,s)
    if(!(y>14&&y<207))continue
    const along=noise(.0139*x,.0217*s)
    const pocket=.74*along+.26*noise(.043*x,.031*s)
    const shoulder=smooth(12,29,y)*smooth(-89,-149,x)
    const talus=smooth(32,84,s-3450+.321*(x+305))*smooth(-246,-147,x)
    if(random()>shoulder*smooth(.277,.73,pocket)*(1-.66*talus))continue
    const width=(1.49+random()**1.41*3.89)*(far?1:.586)
    const span=2+Math.trunc(random()*5)
    const hue=.74*random()
    for(let k=0;k<span;k++){
      const a=x+(k?(random()-.5)*width*4.13:0)
      const b=s+(k?(random()-.5)*width*2.88:0)
      const floor=ground(a,b)
      if(!(floor>13)||Math.abs(floor-y)>6.3)continue
      const r=k?width*(.27+.564*random()):width
      const depth=r*(.568+.478*random()),h=r*(.43+.39*random())
      // The sign marks the river stand, which gets extra ground fill.
      sites.push(a,floor+.207*h,-b,-(.193+hue+.18*random()))
      size.push(r,h,depth,random())
    }
  }
  return {window,sites,size,ground}
}
// Trace the silhouette of each colony onto the incline immediately
// underneath it. Measure gradient in the two survey directions.
// A crown sheds a longer shadow where the far side slopes away.
export const shadowWindow={left:960,start:6848,width:1024,height:768}
export function understory({sites,size,ground,window=shadowWindow}){
  const {left,start,width:W,height:H}=window
  const map=new Uint8Array(W*H)
  const dx=Math.cos(daylight.azimuth)/Math.tan(daylight.elevation)
  const ds=-Math.sin(daylight.azimuth)/Math.tan(daylight.elevation)
  for(let i=0;i<sites.length;i+=4){
    const x=sites[i],s=-sites[i+2],a=size[i],b=size[i+1],c=size[i+2]
    const gx=(ground(x+a,s)-ground(x-a,s))/(2*a)
    const gs=(ground(x,s+c)-ground(x,s-c))/(2*c)
    const u=Number.isFinite(gx)?gx:0,v=Number.isFinite(gs)?gs:0
    const ix=dx/a,iy=1/b,iz=ds/c
    const k=1/(ix*ix+iy*iy+iz*iz)
    for(let row=Math.max(start,Math.floor(s-3*c));row<=s+1.43*c&&row<start+H;row++){
      const z=(row-s)/c
      for(let col=Math.max(left,Math.floor(x-3*a));col<=x+1.43*a&&col<left+W;col++){
        const l=(col-x)/a,h=(u*(col-x)+v*(row-s))/b-.207
        const t=Math.max(0,Math.min(b*2,-(l*ix+h*iy+z*iz)*k))
        const p=(l+t*ix)**2+(h+t*iy)**2+(z+t*iz)**2
        const cast=smooth(1.51,.46,p)
        const ao=smooth(2.87,.58,l*l+z*z)
        const j=(row-start)*W+col-left
        map[j]=Math.max(map[j],Math.round(255*(.726*cast+.274*ao)))
      }
    }
  }
  return map
}
// Linear filtering at each elevation post is independent of the view.
// Bake it once. Neither the mirrors nor the main view then need to
// sample a shadow texture over the millions of posts outside this spur.
export function postShadows(field,geometry){
  const cover=new Float32Array(geometry.xyz.length/3)
  for(const patch of Array.isArray(field)?field:[field])transfer(patch,geometry,cover)
  return cover
}
function transfer(field,{xyz,boxes,posts=COUNT},cover){
  const map=understory(field)
  const {left,start,width:W,height:H}=field.window??shadowWindow
  for(let i=0;i<boxes.length;i+=8){
    if(boxes[i]+boxes[i+4]<left||boxes[i]-boxes[i+4]>=left+W)continue
    if(-boxes[i+2]+boxes[i+6]<start||-boxes[i+2]-boxes[i+6]>=start+H)continue
    const first=i/8*posts
    for(let j=first;j<first+posts;j++){
      const x=xyz[3*j]-left,z=-xyz[3*j+2]-start
      if(x<0||z<0||x>=W-1||z>=H-1)continue
      const a=Math.floor(x),b=Math.floor(z),k=a+b*W,e=x-a,f=z-b
      const n=map[k]+e*(map[k+1]-map[k])
      const s=map[k+W]+e*(map[k+W+1]-map[k+W])
      cover[j]=(n+f*(s-n))/255
    }
  }
}
// The bottom of a mound is buried even where colonies overlap.
// Three staggered rings give rounded shoulders with an open base.
function mound(){
  const xyz=[],ids=[],n=7
  for(let row=0;row<3;row++){
    const y=[-.89,.067,.719][row]
    const r=Math.sqrt(1-y*y)
    for(let j=0;j<n;j++){
      const a=Math.PI*2*(j-.5*row)/n
      xyz.push(r*Math.sin(a),y,r*Math.cos(a))
      const base=row*n,u=base+j,v=base+(j+1)%n
      if(row)ids.push(u-n,v-n,v,v,u,u-n)
      if(row===2)ids.push(u,v,3*n)
    }
  }
  xyz.push(0,1,0)
  const geo=new T.InstancedBufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setIndex(ids)
  return geo
}
const crown=wgslFn(`
fn cushion(v:vec3f,c:vec4f,r:vec4f,d:f32)->vec3f{
  let fade=1.-smoothstep(1770.,3190.,d);
  let q=v+vec3f(1.92,4.41,-.28)*r.w;
  let cut=sin(q.x*8.7)*cos(q.z*9.2+q.y*7.1);
  return c.xyz+v*r.xyz*(.991+.103*cut)*fade;
}`)
const shrub=wgslFn(`
fn thicket(habit:vec3f,hue:f32,tex:vec3f,p:vec3f,eye:vec3f,sun:vec3f,radiance:vec3f,gold:f32,basin:f32)->vec3f{
  let h=smoothstep(-.42,.971,habit.y);
  let signal=tex.g-.496+.43*(tex.r-.54);
  let n=normalize(habit+vec3f(signal,.23+.348*signal,.273*signal));
  let view=normalize(eye-p);
  let through=saturate(dot(sun,-view));
  let edge=pow(1.-saturate(dot(n,view)),1.441);
  let upland=1.-step(0.,hue);
  let leaf=mix(vec3f(.021,.029,.017),vec3f(.074,.089,.039),abs(hue))*clamp(.918+4.79*signal,.174,1.763);
  let base=vec3f(.212,.269,.332)*(.271+.967*h);
  let tips=through*(.076+.873*edge)*smoothstep(.042,.693,n.y+1.74*signal);
  let direct=radiance*(max(0.,dot(n,sun)+.74*signal)+tips)*(.521+.74*h);
  let fill=upland*(.376+.312*h)*vec3f(.366,.329,.294);
  let value=leaf*(base+fill+direct)+vec3f(.161,.132,.113)*smoothstep(.062,.24,signal)*direct;
  return shoreAir(value,p,eye,sun,gold,basin);
}`,[shoreAir])
const cullShrubs=/* wgsl */`
struct View { planes:array<vec4f,6>, info:vec4f };
struct Draw { indexCount:u32, instanceCount:atomic<u32>, start:u32, base:u32, offset:u32 };
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var<storage,read> srcSites:array<vec4f>;
@group(0) @binding(2) var<storage,read> srcSizes:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> args:Draw;
@group(0) @binding(4) var<storage,read_write> outSites:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> outSizes:array<vec4f>;
${hizOcclusionWGSL(6,7)}
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=u32(view.info.y)){return;}
  let s=srcSites[id.x];
  let r=srcSizes[id.x];
  let pos=vec3f(s.x,s.y,s.z+view.info.x);
  let ext=r.xyz*1.12;
  let rad=max(ext.x,max(ext.y,ext.z));
  for(var i=0u;i<6u;i++){
    if(dot(vec4f(pos,1.),view.planes[i])< -rad){return;}
  }
  if(hizOccludedBox(pos,ext)){return;}
  let j=atomicAdd(&args.instanceCount,1u);
  outSites[j]=s;
  outSizes[j]=r;
}
`
function thicket(scene,renderer,a,l,field,center,label,kernel,hiz){
  const {sites,size}=field
  const count=sites.length/4
  const {device}=renderer.backend
  const geo=mound()
  const siteBuf=generatedInstances(renderer,count,4)
  const sizeBuf=generatedInstances(renderer,count,4)
  geo.setAttribute('site',siteBuf)
  geo.setAttribute('scaleInfo',sizeBuf)
  geo.instanceCount=count
  const args=indirect(renderer,geo,geo.index.count)
  const srcSites=makeBuffer(device,sites.length*4)
  const srcSizes=makeBuffer(device,size.length*4)
  device.queue.writeBuffer(srcSites,0,new Float32Array(sites))
  device.queue.writeBuffer(srcSizes,0,new Float32Array(size))
  const params=new Float32Array(28)
  const view=makeBuffer(device,params.byteLength,GPUBufferUsage.UNIFORM)
  const run=kernel([view,srcSites,srcSizes,args,gpuAttribute(renderer,siteBuf),gpuAttribute(renderer,sizeBuf),hiz.view,hiz.uniform])
  const mat=new T.MeshBasicNodeMaterial({fog:false})
  const site=attribute('site','vec4')
  const distance=l.chart.sub(l.axle.z).sub(center).abs()
  mat.positionNode=crown(positionGeometry,site,attribute('scaleInfo','vec4'),distance).add(vec3(0,0,l.chart))
  const p=l.ridgePoint(positionWorld)
  const leaves=texture(a.pasture,p.xz.add(p.y.mul(.569)).mul(.026)).bias(l.sampleBias.sub(.924))
  mat.colorNode=shrub(varying(positionGeometry),varying(site.w),leaves.rgb,positionWorld,cameraPosition,
    l.dir,l.sunColor.mul(l.direct(positionWorld)),l.gold,l.lario)
  const mesh=new T.Mesh(geo,mat)
  mesh.name=label
  const box=new T.Box3(),point=new T.Vector3()
  for(let i=0;i<sites.length;i+=4){
    const x=sites[i],y=sites[i+1],z=sites[i+2]
    const r=1.1*Math.max(size[i],size[i+1],size[i+2])
    box.expandByPoint(point.set(x-r,y-r,z-r))
    box.expandByPoint(point.set(x+r,y+r,z+r))
  }
  const surveyBox=box.clone()
  mesh.frustumCulled=false
  mesh.renderOrder=9
  mesh.userData.noSun=mesh.userData.bakedOrigin=true
  mesh.onAfterRender=countIndirect
  scene.add(mesh)
  const reach=3190
  const weight=distance.smoothstep(1770,reach).oneMinus()
  const groups=Math.ceil(count/128)
  return {mesh,weight,field,prepare(s,queue){
    if(Math.abs(s-center)<reach+510)queue(mesh,center-reach-s)
  },cull(station,frustum,encoder,helper=false){
    if(helper){mesh.visible=false;return}
    box.copy(surveyBox).translate(point.set(0,0,l.chart.value))
    mesh.visible=Math.abs(station-center)<reach&&frustum.intersectsBox(box)
    if(!mesh.visible)return
    for(let i=0;i<6;i++){
      frustum.planes[i].normal.toArray(params,i*4)
      params[i*4+3]=frustum.planes[i].constant
    }
    params[24]=l.chart.value
    params[25]=count
    device.queue.writeBuffer(view,0,params)
    encoder.clearBuffer(args,4,4)
    run(encoder,groups)
  }}
}
export function moraineShrubs(scene,renderer,a,l,hiz){
  const kernel=computeKernel(renderer.backend.device,'Moraine / cull cushions',cullShrubs)
  const lake=thicket(scene,renderer,a,l,cushions(a.massif),7200,'Moraine scrub',kernel,hiz)
  const river=thicket(scene,renderer,a,l,riverScrub(a.massif),3420,'Hebe along the river',kernel,hiz)
  const along=l.chart.sub(positionWorld.z)
  const shade=attribute('crownShade','float').mul(along.lessThan(5400).select(river.weight,lake.weight))
  return {shade,field:[lake.field,river.field],prepare(s,enqueue){
    river.prepare(s,enqueue)
    lake.prepare(s,enqueue)
  },cull(station,frustum,encoder,helper=false){
    lake.cull(station,frustum,encoder,helper)
    river.cull(station,frustum,encoder,helper)
  }}
}
