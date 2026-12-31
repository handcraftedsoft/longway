import * as T from 'three/webgpu'
import {texture,attribute,varying,normalWorld,cameraPosition,positionLocal,positionWorld,uv,vec2,vec3,wgslFn} from 'three/tsl'
import {cataracts,LENGTH} from './route.js'
import {air} from './light.js'
import {sprayPool} from './spray.js'
import {waterfallReach} from './route-assets.js'
import {setBounds} from './relief.js'

export function waterfallMesh({p,uv,sheet,idx,n,bounds}){
  const g=new T.BufferGeometry()
  g.setIndex(new T.BufferAttribute(idx,1))
  g.setAttribute('position',new T.BufferAttribute(p,3))
  g.setAttribute('uv',new T.BufferAttribute(uv,2))
  g.setAttribute('chute',new T.BufferAttribute(sheet,4))
  g.setAttribute('normal',new T.BufferAttribute(n,3))
  setBounds(g,bounds)
  return g
}

// Velocity at the notch changes with discharge. A gust at release
// travels with that parcel. The trajectory fans out most in mid-air
// and rejoins the measured impact zone in the spray above the pool.
const veer=wgslFn(`
fn veer(p:vec3f,phase:vec4f,t:f32,time:f32)->vec3f{
  let u=phase.z;
  let release=phase.y-time;
  let surge=sin(2.87*release+1.9*u)+.537*sin(6.11*release-2.57*u);
  let wind=cos(4.013*release+3.48*u)+.384*sin(8.77*release-1.23*u);
  let drift=(.947-.357*phase.x)*t*(1.-smoothstep(.639,1.,t));
  let gust=vec2f(.793*surge+.368*wind,.877*wind-.728*surge);
  return p+drift*vec3f(gust.x,0.,gust.y);
}`)

const cascade=wgslFn(`
fn spindrift(st:vec2f,p:vec3f,eye:vec3f,geom:vec4f,a:vec3f,b:vec3f,c:vec3f,packet:vec3f,sun:vec3f,gold:f32,light:vec3f,vis:f32)->vec4f{
  let t=st.y;
  let mass=geom.x;
  let stream=st.x-.5;
  let wind=mix(.081,.444,smoothstep(.078,.989,t));
  let eddy=(.36+1.13*t)*(packet.b-.5);
  let cascade=stream+wind*(a.r+b.r-.982)+.152*eddy+.033*sin(geom.z*4.71+t*7.);
  let x=abs(cascade);
  let split=smoothstep(.0,.098,abs(cascade-.146+.051*sin(t*7.72+geom.z)));
  let weak=1.-smoothstep(.134,.452,x+.218*(a.b-.539)+.176*(b.b-.49));
  let jet=1.-smoothstep(.012,.11+.259*mass,x+.152*(c.g-.41));
  let spray=(.225+.535*t)*c.g*b.r;
  let flow=smoothstep(.396,.944,.639*a.g+.64*b.r+.312*c.g+.112*mass-.33*t);
  let rupture=smoothstep(.476,.84,b.b*.681+c.b*.37+a.g*.295+.131*(1.-t));
  let column=(flow*.627+.634*jet)*(.137+.863*split)*rupture;
  let bubbles=clamp(.073+.712*b.g+.529*c.b+.231*a.r,0.,1.);
  let foot=smoothstep(.861,.991,t);
  let ice=mix(vec3f(.209,.351,.389),vec3f(.812,.917,.978),.16+.541*bubbles+.11*foot+.118*mass);
  let scatter=.513+.429*a.g+.273*c.r+.146*jet;
  let lightAir=vec3f(.132,.192,.293)+light*(.212+.427*vis);
  // Surges pass each point at their original release time. Accelerating
  // parcels stretch as they fall, exposing the rock between the threads.
  let head=smoothstep(.231,.692,packet.r+.297*(packet.g-.51)+.167*(mass-.7));
  let volume=mix(.133,1.,head)*(.471+.557*mass);
  let rope=smoothstep(.327,.793,packet.b+.411*(b.r-.5));
  let body=ice*lightAir*scatter*(.333+.419*column+.139*foot)*(.582+.359*head+.202*rope);
  let top=smoothstep(.0,.086,t);
  let hit=1.-smoothstep(.991,1.,t)*(1.-geom.w);
  let fringe=1.-smoothstep(.342,.5,abs(stream));
  let porous=fringe*weak*saturate(.052+.86*spray+(.917+.126*mass)*column);
  let density=(.316+.749*mass)*volume*(.192+.951*rope);
  let alpha=saturate(top*hit*porous*mix(density,1.,.516*foot));
  return vec4f(aerial(body,p,eye,sun,gold),alpha);
}`,[air])

const aeration=wgslFn(`
fn whitewater(st:vec2f,p:vec3f,eye:vec3f,geom:vec4f,a:vec3f,b:vec3f,c:vec3f,lace:vec3f,sun:vec3f,gold:f32,light:vec3f,vis:f32)->vec3f{
  let strike=saturate(geom.x*.684+geom.y*.34);
  let flow=smoothstep(.12,.713,.83*a.r+.512*b.b+.51*c.g-.37+.29*strike);
  let crest=smoothstep(.382,.81,.741*b.r+.295*c.r+.229*a.b);
  let run=clamp(.216*lace.r+.654*lace.g+.472*lace.b,0.,1.);
  let foam=saturate((.29*run+.821*flow)*(.15+.58*crest+.33*run)*(.053+.985*strike));
  let pool=mix(vec3f(.011,.017,.017),vec3f(.043,.067,.069),flow);
  let depth=1.-smoothstep(.533,1.75,abs(st.y-6.51));
  let stone=pool*(.349+.612*depth);
  let bubble=mix(vec3f(.223,.353,.357),vec3f(.816,.9,.972),crest);
  let material=mix(stone,bubble,foam);
  let ripple=normalize(vec3f((a.g+b.r-1.)*.528,1.,(c.r+b.b-1.)*.497));
  let sky=vec3f(.09,.139,.217);
  let slope=max(0.,dot(ripple,sun));
  let v=normalize(eye-p);
  let gloss=pow(saturate(dot(ripple,normalize(v+sun))),124.);
  let airLight=pow(1.-abs(dot(ripple,v)),5.)*(1.-foam);
  let radiance=material*(sky+light*slope*vis)+light*gloss*vis*.614+sky*airLight*.43;
  return aerial(radiance,p,eye,sun,gold);
}`,[air])

export async function waterfalls(scene,a,l,renderer,film,grids){
  const mist=await sprayPool(renderer,scene,a,l,film)
  const material=new T.MeshBasicNodeMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,fog:false})
  const trajectory=attribute('chute','vec4')
  material.positionNode=veer(positionLocal,trajectory,uv().y,l.t)
  const desc=varying(trajectory)
  const t=desc.y.sub(l.t)
  const u=desc.z
  const large=texture(a.clouds,vec2(u.mul(.178),t.mul(.285))).rgb
  const fine=texture(a.clouds,vec2(u.mul(.582),t.mul(.728))).rgb
  const jets=texture(a.clouds,vec2(u.mul(1.437),t.mul(1.173))).rgb
  const packet=texture(a.clouds,vec2(u.mul(.219),t.mul(.104))).rgb
  const shadow=l.visibility(positionWorld,normalWorld)
  const value=cascade(uv(),positionWorld,cameraPosition,desc,large,fine,jets,packet,l.dir,l.gold,l.sunColor,shadow)
  material.colorNode=value.rgb
  material.opacityNode=value.a
  const pool=new T.MeshBasicNodeMaterial({side:T.DoubleSide,fog:false})
  const spray=texture(a.clouds,uv().mul(.151).add(l.t.mul(vec2(.102,-.126)))).rgb
  const swell=texture(a.clouds,uv().mul(.384).add(l.t.mul(vec2(-.062,.207)))).rgb
  const churn=texture(a.clouds,uv().mul(1.03).add(l.t.mul(vec2(.166,.317)))).rgb
  const raft=texture(a.foam,uv().mul(.497).add(spray.rg.mul(.163)).add(l.t.mul(vec2(.064,-.091)))).rgb
  const boil=texture(a.clouds,uv().mul(.154).add(l.t.mul(vec2(.116,-.221)))).level(2).rgb
  const energy=attribute('chute','vec4').xy
  const amplitude=energy.x.mul(.163).add(energy.y.mul(.472)).min(.783).add(.041)
  const lift=boil.g.mul(.811).add(boil.r.mul(.741)).sub(.707).mul(amplitude)
  pool.positionNode=positionLocal.add(vec3(0,lift,0))
  pool.colorNode=aeration(uv(),positionWorld,cameraPosition,desc,spray,swell,churn,raft,l.dir,l.gold,l.sunColor,shadow)
  mist.plume.name='Plunge / mist'
  const sheets=grids.map(grid=>{
    const water=new T.Mesh(waterfallMesh(grid.water),material)
    const bed=new T.Mesh(waterfallMesh(grid.bed),pool)
    bed.name='Plunge / pool'
    water.name='Waterfall'
    water.visible=bed.visible=false
    bed.userData.noSun=water.userData.noSun=true
    water.renderOrder=12
    scene.add(water,bed)
    return {water,bed}
  })
  const poolReach=393,mistReach=421
  function update(s,time,origin){
    let site,z
    cataracts.forEach((c,i)=>{
      const {water,bed}=sheets[i]
      const at=c.s+Math.round((s-c.s)/LENGTH)*LENGTH
      bed.position.z=water.position.z=origin+c.s-at
      water.visible=Math.abs(s-at)<waterfallReach
      bed.visible=Math.abs(s-at)<poolReach
      if(Math.abs(s-at)<mistReach){site=c;z=origin-at}
    })
    mist.update(site,z,time)
  }
  function prepare(s,enqueue){
    for(const [i,{water,bed}] of sheets.entries()){
      const d=cataracts[i].s-s
      if(Math.abs(d)<1650){
        enqueue(water,d-waterfallReach)
        enqueue(bed,d-poolReach)
        enqueue(mist.plume,d-mistReach)
      }
    }
  }
  return {update,mist,prepare}
}
