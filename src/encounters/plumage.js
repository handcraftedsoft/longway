import {Vector3,Euler,DoubleSide,MeshStandardNodeMaterial,MeshPhysicalNodeMaterial} from 'three/webgpu'
import {float,diffuseColor,faceDirection,normalWorld,positionGeometry,uv,vec3,wgslFn} from 'three/tsl'
import {emboss} from '../trim.js'
import {TAU,hash,smooth,mix,clamp} from '../route.js'
import {Shape,group,tint} from './shape.js'

const {PI,sin,cos,sqrt,abs,round,max}=Math
const quill=0x342e1d,ink=0x271f16
const barbs=wgslFn(`
fn barbs(p:vec3f,st:vec2f)->vec2f{
  // Each overlapping feather carries a constant phase in the unused
  // interval between local 0..1 coordinates. Only vary the phase
  // between feathers, never across a triangle or from frame to frame.
  let key=floor(st.x*.5);
  let u=st.x-2.*key;
  let seed=fract(key*.618034);
  let down=select(0.,1.,key>0.&&key<256.);
  let x=abs(2.*u-1.);
  let width=fwidth(u)*1.2;
  let region=smoothstep(.03,.23,st.y);
  let shaft=(1.-smoothstep(.005,.025+width,x))*(1.-smoothstep(.06,.25,width))*region;
  let arc=st.y-x*(.095+mix(.235,.419,down)*st.y+.065*x);
  // The barbs diverge from one central rachis. Slight variations of
  // pitch and direction separate neighbouring feathers without a
  // second crossing grain. Filter the trace before embossing.
  let along=arc*mix(128.+61.*seed,66.+25.*seed,down)+
    6.28*seed+2.2*u*(seed-.5)+2.6*st.y*st.y;
  let line=sin(along+1.78*sin(5.*u+st.y*(9.+seed*14.)))*(1.-smoothstep(.86,3.17,fwidth(along)));
  let grain=sin(dot(p,vec3f(1381.,2631.,1865.))+seed*5.6+1.25*sin(along*.43));
  let flake=grain*sin(34.*st.y+seed*19.-10.*x);
  let trace=1.-smoothstep(.00029,.000946,max(length(dpdx(p)),length(dpdy(p))));
  let bevel=(.71+.29*sin(13.*x+st.y*7.+seed*5.))*smoothstep(.73,.975,x)*region;
  let fibre=line*region*mix(.193,.146,down)*(.73+.27*grain*trace);
  let shade=fibre+(grain*.138+.261*flake)*trace-.355*bevel+.381*shaft;
  let scallop=smoothstep(.867,.989,st.y+.051*x*x);
  let albedo=(1.+shade)*(.855-.167*scallop+.088*st.y);
  let ridge=.000284*shade+.000213*shaft-.000364*bevel-.00029*scallop;
  return vec2f(albedo,ridge*(1.-.61*down)*(.22+.78*trace));
}`)

const keratin=wgslFn(`
fn keratin(p:vec3f)->vec2f{
  // The outer layer has fine broken scratches. Keep their orientation
  // but vary width and density with the grain, as on flaking horn.
  let d=max(length(dpdx(p)),length(dpdy(p)));
  let detail=1.-smoothstep(.00028,.00091,d);
  let tile=floor(p*vec3f(311.,1319.,1637.));
  let cell=fract(tile*vec3f(.1031,.103,.0973));
  let id=cell+dot(cell,cell.yzx+33.33);
  let spot=fract((id.x+id.y)*id.z);
  let along=p.z*5378.+p.y*845.+p.x*711.;
  let wear=(.32+.68*spot)*smoothstep(.894,.993,sin(along));
  let scute=spot-.5;
  let stroke=(scute*.581+wear*.693)*detail;
  return vec2f(.627+.671*stroke,.000123*stroke);
}`)
// The feathers are backlit for most of the road. Wrap sky light from the
// probe around each vane and let sun through its thin, pigmented edges.
export function plumage(light,roughness){
  // The brow shields the broad sky reflection. Keep the small
  // catchlight and direct glints on the actual curved cornea.
  if(roughness&&roughness<.25){
    const eye=new MeshPhysicalNodeMaterial({vertexColors:true,roughness,side:DoubleSide,specularIntensity:.143})
    eye.aoNode=float(.58)
    return eye
  }
  const m=new MeshStandardNodeMaterial({vertexColors:true,roughness:roughness??.86,side:DoubleSide})
  const upward=normalWorld.y.mul(.072).add(.101)
  const bounce=light.indirect(normalWorld).dot(vec3(.212,.715,.073)).mul(upward)
  const scatter=normalWorld.dot(light.dir).negate().max(0).mul(roughness?.032:.061)
  m.emissiveNode=diffuseColor.rgb.mul(bounce.add(scatter).mul(vec3(1.06,1,.93)))
  const v=(roughness?keratin(positionGeometry):barbs(positionGeometry,uv())).toVar()
  m.colorNode=vec3(v.x)
  // Both sides of a paper-thin vane need a normal facing the eye.
  m.normalNode=emboss(v.y).mul(faceDirection)
  return m
}

// Narrow pointed barbs emerge from the final two rows of
// each vane. Keeping both roots on the parent surface prevents detached
// silhouettes when the neck flexes. Length and camber follow each tip.
function brush(shape,start,hue,key,n){
  const p=shape.p
  for(let k=0;k<3;k++){
    const column=k+1
    const index=start+3*(20+column)
    const end=index+15
    const dx=p[end]-p[index],dy=p[end+1]-p[index+1],dz=p[end+2]-p[index+2]
    const roll=hash(n+k+111)
    const offset=(k-1)*.41+(roll-.5)*.61
    const len=1.18+1.64*hash(n+37*k+143)
    const f=.17+.157*hash(n+37*k+65)
    const light=.51+1.15*hash(n+39*k+133)
    const color=tint(hue,0x9f804c,.24*roll)
    const direction=k===0?-3:3
    shape.patch(1,1,false,(u,v)=>{
      // The short splay exposes both the dark underside and pale tips.
      const j=v?offset+.017*u:f*u
      const reach=v?len:0
      const x=p[index]+(p[index+direction]-p[index])*j+dx*reach
      const y=p[index+1]+(p[index+direction+1]-p[index+1])*j+dy*reach
      const z=p[index+2]+(p[index+direction+2]-p[index+2])*j+dz*reach
      return [x,y,z,color,light*(.73+.27*v),[2*key+.19+.31*k+.03*u,.81+.18*v]]
    },direction<0)
  }
}

// Shingled coverts following a curved surface. A narrow dark terminal
// band belonging to each feather gives kea their scalloped outline.
export function mantle(shape,centre,radii,angle,rows,around,brown,olive,seed=0){
  const [rx,ry,rz]=radii
  const rot=new Euler(...angle),o=new Vector3(...centre)
  shape.oval(centre,radii,tint(quill,brown,.39),angle,19,22)
  const p=new Vector3()
  for(let i=0;i<rows;i++){
    const a=-PI*.47+PI*.925*i/rows
    const count=max(5,round(around*cos(a)))
    for(let j=0;j<count;j++){
      const n=seed*10000+i*271+j*31
      const b=TAU*(j+(i%2)*.45+.15*(hash(n+6)-.5))/count
      const hue=tint(brown,olive,clamp(.24+.54*(1+cos(b))*.5+(hash(n)-.5)*.63))
      const down=seed===7||seed===4||seed===2&&a<-.16
      const key=(down?1:257)+Math.floor(hash(n+117)*253)
      const size=down?1.633+.919*hash(n+2):1.44+.77*hash(n+2)
      // The short down around the bill has much softer tips. Break up
      // the rows across the forehead without opening seams at the poles.
      const edge=tint(hue,ink,down?.54:.666)
      const offset=1.024*(hash(n+237)-.5)+.362*sin(b*4+2*a)
      const twist=hash(n+25)-.5
      const start=shape.p.length
      shape.patch(4,5,false,(u,v)=>{
        const dx=u*2-1
        const fray=.836*hash(n+170)+.164*hash(n+v*50+u*64)
        const tip=smooth(.59,1,v)
        const comb=down?.291*sin(b+.217)*sin(a+.58):0
        const taper=1-tip*(down?.746:.473)
        const tail=tip*(.238*(fray-.5)-.173*abs(dx))
        const h=a+(offset+v*size-(down?.27:.41)*dx*dx+dx*.54*twist+tail)/rows*PI
        const z=b+(dx*.728*taper+.067*sin(i)+v*(twist*.55+comb))*TAU/count
        const f=1.002+v*((down?.0052:.0048)/ry)*(.71+.206*fray+twist*.568-.366*dx*dx+tip*fray*.227)
        p.set(rx*sin(h),ry*cos(h)*cos(z),rz*cos(h)*sin(z)).multiplyScalar(f).applyEuler(rot).add(o)
        return [p.x,p.y,p.z,v===1?edge:hue,(.71+.48*v-.148*abs(dx))*(.421+.944*hash(n+4)+.166*fray),[u+2*key,v]]
      })
      if(abs(a)<1.26)brush(shape,start,hue,key,n)
    }
  }
}

// The wing is built flat along local X. Individual tapered vanes bow
// away from the shaft. Dorsal and ventral coverts overlap the same set
// of long flight feathers, so a banking wing exposes its orange lining.
function feather(s,side,start,end,width,hue,trim,depth=1,bars=false,bank=0){
  const [x,y,z]=start,[a,b,c]=end
  const edge=tint(hue,trim,.906)
  const key=257+Math.floor(253*hash(x*1638+z*1743))
  const shaft=tint(hue,0xb5986a,.084)
  const stripe=tint(hue,0xc4ac76,.72)
  s.patch(8,bars?14:7,false,(u,v)=>{
    const dx=2*u-1
    const chord=.13+.93*sqrt(max(0,sin(PI*(.08+v*.86))))
    const t=v-((bars?.073:.164)*dx*dx+.027*dx)*v
    const w=width*chord
    const crown=w*(depth*(.194-.169*dx*dx)+bank*dx)
    const barred=bars&&t<.68&&cos(t*38+dx*1.7)>.61
    const col=(v===1||u===1||u===0)?edge:barred?stripe:u===.5?shaft:hue
    return [mix(x,a,t),mix(y,b,t)+crown,side*(mix(z,c,t)+w*dx),col,.72+.342*v,[u+2*key,v]]
  },side*depth<0)
}

export function wing(parent,mat,side){
  const mount=group(parent,-.047,.037,side*.048)
  const s=new Shape()
  const cover=0x414a19,rust=0xc74715
  s.loft('x',[
    [-.043,0,0,.003,.006],[-.013,0,0,.017,.058],[.06,0,-.006*side,.025,.076],
    [.122,0,-.005*side,.02,.077],[.185,.002,0,.014,.062],[.225,.004,.023*side,.002,.02]
  ],cover,24,4,p=>{if(p[1]<-.003)p[3]=rust})
  // Ten separate primaries and a shorter inner fan of secondaries.
  const fan=new Shape()
  for(let j=0;j<10;j++){
    const f=j/9
    const hue=tint(0x251c22,0x164639,.21+.51*f)
    feather(fan,side,[.155,-.006+.003*f,-.036+.083*f],
      [.319+.105*sin(.1+f*2.26),-.033+.024*f,-.186+.251*f],.024,hue,0x202022,1,true,.13)
  }
  for(let j=0;j<11;j++){
    const f=j/10
    feather(fan,side,[.132*f,.001,0],[.103+.184*f,-.028,-.156-.037*f],.027,
      tint(0x373338,0x394b32,.62*hash(j)),0x211e17,1,true)
  }
  // Long green greater coverts bridge the shoulder and the primaries.
  // Keep them on the upper surface so they slide over the folded fan.
  for(let j=0;j<7;j++){
    const f=j/6,z=(f-.5)*.112
    feather(s,side,[.118,.008,z],[.277+.044*sin(.4+f*2.6),-.003+.019*f,z-.025],.022,
      tint(0x10545b,0x326940,.37*hash(j+9)+f*.21),0x0b2525)
  }
  for(let row=0;row<8;row++){
    for(let j=0;j<8;j++){
      const f=j/7,seed=j+row*19
      // The elbow describes an arc. Weave overlapping rows along it,
      // with a cooler band where the great coverts meet the primaries.
      const span=abs(row-3.5)
      const ridge=1.-(2*f-1)**2
      const x=-.046+.026*(7-row)+.016*hash(seed)+.019*ridge
      const z=(f-.5)*(.151-.018*span)+.009*(row%2)+.009*sin(row*1.22+f*2.7)+.008*(hash(seed+812)-.5)
      const k=.014+.012*ridge-.0016*span+.003*hash(seed+53)
      const hue=row<2?tint(0x143c49,0x365f58,.82*hash(seed+83)):
        tint(0x26310e,0x867529,.11+.743*hash(seed+101))
      feather(s,side,[x,k-.008,z],[x+.081+.027*hash(seed+42)-.034*row/7,k+.004+.006*hash(seed+12)+.005*ridge,z*1.24-.019+.014*f],
        .0149+hash(seed+12)*.00477,hue,ink,1,false,(hash(seed+74)-.5)*.299)
      feather(s,side,[x,-k,z*.8],[x+.094,-k-.009,z*1.32-.022],.017,
        tint(0xe56322,0x9f280b,.71*hash(seed)),0x752b19,-1)
    }
  }
  s.add(mount,mat)
  const tips=fan.add(mount,mat)
  return (spread,stroke,flex)=>{
    mount.rotation.set(side*PI*.5*(1-spread)+side*flex,-side*1.42*spread,
      mix(-.524,stroke,spread),'YZX')
    mount.scale.set(.66+.34*spread,1,.55+.45*spread)
    tips.scale.z=mix(.315,1,spread)
    tips.position.z=side*.005*(1-spread)
    tips.rotation.y=side*.057*(1-spread)
  }
}

export function fan(parent,mat){
  const mount=group(parent,.085,-.039,0)
  const tail=new Shape()
  // Roll the outer vanes down around the shaft of the tail. Their
  // adjacent edges overlap even when the bird is seen in profile.
  for(let j=-5;j<=5;j++){
    const u=j*.2
    feather(tail,1,[0,-.005*u*u,.024*u],[.167-.013*u*u,-.004-.017*u*u,.051*u],.0143,
      tint(0x237476,0x425a35,abs(u)),ink,1,true,-.67*u)
  }
  tail.add(mount,mat)
  return mount
}
