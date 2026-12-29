import {pattern as P} from './patterns.js'
import {besideLane,dim} from './kit.js'
import {rng,route} from '../route.js'

const plaster=[0xd88b64,0xf7d899,0xf6bd67,0xffe1aa,0xe79a86,0xffebb9,0xdc7754,0xe3bda2,0xc69f86,0xc87554,0xddd8b7,0xeac897]
const roofs=[0xe8ba98,0xcdb6ae,0xf7be92,0xecaf8a,0xfbdfc3,0xd19f78]
const shutters=[P.olive,P.olive,P.ocean,P.oxblood,P.olive,P.hotel]
const white=0xffffff,ivory=0xf8e6c9,iron=0x303530,pietra=0xc9b7a0
const pick=(list,r)=>list[Math.floor(r()*list.length)]
const half=Math.PI*.5

function roof(m,w,d,y,rise,tint,hip){
  const a=w/2+.47,b=d/2+.458,top=y+rise
  const ridge=Math.max(.18,a-hip*b)
  for(const s of [-1,1]){
    m.face([-a,y,s*b],[a,y,s*b],[ridge,top,0],[-ridge,top,0],tint,P.coppi,w/2.4,d/4)
    if(hip>0)m.face([a*s,y,b],[a*s,y,-b],[ridge*s,top,0],null,tint,P.coppi,d/2.4,w/4)
    else m.face([(w/2)*s,y,d*.5],[(w/2)*s,y,-d*.5],[(w/2)*s,top,0],null,0xd8ba91,P.plaster,2,1)
  }
  m.box(0,y-.08,0,a*2,.155,b*2,0x6a4b34,P.timber,2,1,'t')
  m.box(0,top,0,2*ridge,.093,.185,0xa66243,0,0,.8,'u')
}

function awning(m,x,y,z,w,tint){
  const n=9
  for(let i=0;i<n;i++){
    const a=x-w*.5+i*w/n,b=a+w/n,k=i%2?ivory:tint
    m.face([a,y-.585,z+1.34],[b,y-.585,z+1.34],[b,y,z],[a,y,z],k)
    m.front((a+b)*.5,y-.686,z+1.34,b-a,.211,k)
  }
  for(const i of [-1,1]){
    const a=x+i*w*.488
    m.beam([a,y-1,z],[a,y-.585,z+1.34],.034,iron)
  }
}
function balcony(m,x,y,z,w,flowers){
  m.box(x,y,z+.429,w,.15,.896,pietra,P.paving,2,.72,'b')
  m.box(x,y+.976,z+.834,w,.065,.064,iron)
  if(!m.compact)m.box(x,y+.41,z+.834,w,.046,.045,iron)
  const n=Math.ceil(w*(m.compact?2.28:4.84))
  for(let j=0;j<=n;j++){
    const at=x+w*(j/n-.5)
    m.front(at,y+.534,z+.83,.038,.904,iron)
    if(j===0||j===n)m.box(at,y+.956,z+.413,.055,.056,.826,iron)
  }
  if(flowers){
    m.box(x,y+.793,z+.958,w*.724,.248,.257,0xb66346)
    m.box(x,y+.953,z+.961,w*.75,.188,.32,0x63803d,P.leaves,.71,.57)
    for(let j=0;j<9;j++){
      const X=x+w*(j-4)*.087
      m.front(X,y+.989+.073*Math.sin(j*4),z+1.126,.119,.095,j%3?0xc92742:0xf0a2b6)
    }
  }
}
// An open persiana is two hinged leaves, a little proud of the wall.
// Their shadows break up the rows of painted, more distant windows.
function persiane(m,x,y,z,w,h,cell,f){
  const col=cell===P.olive?0x3d5444:cell===P.oxblood?0x884733:0x445d67
  const hinge=w*.236
  const gap=Math.min(.62,w*.26)
  for(const sign of [-1,1]){
    const tip=hinge+gap*Math.cos(f)
    const edge=x+hinge*sign,lip=x+sign*tip,k=z+gap*Math.sin(f)
    const t=y+h*.5,b=y-h*.5
    m.face([edge,b,z],[lip,b,k],[lip,t,k],[edge,t,z],col,P.shutter)
    if(!m.compact)m.face([lip,b,k],[lip-.042*sign,b,k-.022],[lip-.042*sign,t,k-.022],[lip,t,k],dim(col,.84))
  }
}
function villa(m,origin,opts){
  const {w,d,levels,color,tint,cell,bays,cellar,seed,near,cafe}=opts
  const H=levels*3.04+.361,r=rng(seed)
  const variation=rng(seed+8117)
  const flowering=cafe||variation()<.292
  const trim=dim(ivory,.91+r()*.09)
  const rise=1.29+r()*.749
  m.origin(origin)
  m.box(0,-cellar*.5,0,w+.14,cellar+.425,d+.17,pietra,P.wall,2.68,.67,'ut')
  m.box(0,H*.5,0,w,H,d,color,P.plaster,4.17,.813,'ut')
  m.box(0,H-.249,0,w+.263,.21,d+.245,trim,P.plaster,4)
  roof(m,w,d,H,rise,tint,r()>.269?.692:0)
  for(let i=0;i<(near?2:1);i++){
    const x=(w*.321)*(i===0?-1:1)
    const z=(r()-.42)*d*.607
    m.box(x,H+.832,z,.586,3.818,.523,i?trim:color,P.plaster,2,1,'ut')
    m.box(x,H+2.54,z,.583,.312,.531,0x322520,0,0,1,'ut')
    m.box(x,H+2.857,z,.77,.195,.724,0xa15f44)
  }
  // Omit uphill window relief behind the next retaining wall. Give
  // the return elevation a complete end wall for street-level views.
  const fronts=near?4:m.compact?2:3
  for(let j=0;j<fronts;j++){
    m.origin({...origin,yaw:origin.yaw+[0,-half,half,Math.PI][j]})
    const a=j<3&&j>0?d:w,z=(j<3&&j>0?w:d)*.5
    const n=j===0?bays:Math.max(2,Math.round(a/3.42))
    const pitch=(a-.391)/n
    const portal=j===0?Math.floor(n*.5):-1
    const hasShop=cafe||r()>.31
    const wing=j!==0
    const style=Math.floor(r()*4)
    if(near&&j===0&&flowering){
      for(let k=0;k<n;k++){
        // The vine grows along a wire above the shopfronts and
        // trails down the piers, leaving the glass itself clear.
        const x=(k-(n-1)/2)*pitch
        const left=x-pitch*.5,right=x+pitch*.5
        const drop=1.12+variation()*.449
        m.face([left,3.8-drop,z+.188],[right,3.76-drop,z+.178],
          [right,3.841,z+.06],[left,3.871,z+.072],white,P.glicine)
        if(k>0&&variation()>.29){
          const hang=1.572+variation()*1.038
          const start=left+variation()*.17
          m.face([start-.583,3.47-hang,z+.219],[start+.728,3.39-hang,z+.216],
            [start+.441,3.585,z+.109],[start-.519,3.491,z+.088],0xdfd4e8,P.glicine)
        }
      }
    }
    if(near&&j<3){
      for(const sign of [-1,1]){
        m.front(sign*(a*.5-.153),H/2,z+.018,.294,H,trim,P.plaster,.27,4)
        if(!m.compact)m.box(sign*(a/2-.165),H/2,z+.088,.058,H,.07,0x695745)
      }
      m.front(0,.471,z+.022,a,.76,pietra,P.wall,a/3.1,.3)
      m.front(0,3.29,z+.015,a,.142,trim)
    }
    for(let y=0;y<levels;y++)for(let col=0;col<n;col++){
      const x=(col-(n-1)/2)*pitch,h=.18+3.04*y
      const show=near&&j<=1,store=y===0&&hasShop&&j===0
      const door=col===portal&&y===0&&!cafe
      if(door||store){
        const width=door?1.52:Math.min(pitch-.296,2.37)
        m.front(x,h+1.253,z+.037,width+.18,2.683,trim)
        m.front(x,h+1.182,z+.043,width,2.464,white,door?P.door:P.arcade)
        if(door)m.box(x,h-.057,z+.24,width+.249,.201,.531,pietra,P.paving,1.4)
        continue
      }
      const w0=Math.min(pitch*.83,cell===P.hotel?1.455:2.011)
      const tall=y===1&&!wing&&style!==1
      const paneH=tall?2.186:1.583
      const cy=h+(tall?1.182:1.501)
      const light=.641+.396*variation()
      const relief=show&&cell!==P.hotel&&(j===0||!m.compact)&&variation()>.167
      const width=relief?w0*.503:w0
      if(show)m.front(x,cy,z+.021,width+.119,paneH+.162,trim)
      m.front(x,cy,z+.038,width,paneH,dim(white,light),relief?P.hotel:cell)
      if(show){
        if(relief){
          const fold=variation()
          persiane(m,x,cy,z+.064,w0,paneH,cell,fold>.875?2.17+fold*.58:.131+fold*.709)
        }
        m.layer='trim'
        m.box(x,cy-paneH/2-.054,z+.127,width+.223,.101,.319,trim,0,0,.91,'b')
        if(tall&&col%2===style%2||y===2&&col===1&&j===0)balcony(m,x,cy-paneH*.5,z+.028,w0+.177,r()>.37)
        m.layer='structure'
      }
    }
    if(!wing&&near){
      m.layer='trim'
      if(cafe){
        m.box(0,2.998,z+.141,5.37,.86,.186,iron)
        m.front(0,2.998,z+.238,5.211,.8,white,P.cafe)
        awning(m,0,2.598,z+.119,a-.47,0x276451)
      }else if(hasShop&&r()>.31)awning(m,-pitch/2,2.76,z+.1,a-pitch-.21,r()>.53?0xaf432e:0xd79035)
      m.layer='structure'
    }
  }
}

function campanile(m,p){
  const ochre=0xe8bc79,trim=0xf9dfbd
  m.origin(p)
  m.box(0,9.316,0,6.26,30.42,6.26,ochre,P.plaster,4.785,.766,'ut')
  m.box(0,23.82,0,6.442,4.23,6.442,0xe2a658,P.plaster,4.36)
  m.box(0,28.43,0,5.91,4.819,5.91,trim,P.plaster,4.336)
  for(const y of [12.01,17.664,21.842,25.956,30.834]){
    m.box(0,y,0,6.773,.42,6.773,trim,P.plaster,4)
    m.box(0,y-.271,0,6.432,.116,6.432,0x8d6e4a)
  }
  for(let i=0;i<4;i++){
    m.origin({...p,yaw:p.yaw+half*i})
    m.front(0,23.877,3.228,3.319,3.319,white,P.clock)
    for(const side of [-1,1]){
      m.box(side*2.952,10.75,3.145,.367,21.507,.129,trim,P.plaster,4,.84,'b')
      m.front(side*1.098,28.522,2.961,2.035,3.949,white,P.arch)
    }
    m.front(0,19.589,3.149,.872,2.366,white,P.arch)
  }
  m.origin(p)
  m.frustum(0,30.994,0,4.943,4.943,2.112,.586,0xae5e3a,P.coppi,4,Math.PI*.25)
  m.frustum(0,33.1,0,2.37,2.37,1.723,.906,trim,P.plaster,8)
  m.frustum(0,34.821,0,2.594,2.594,8.188,0,0x7e917d,P.slate,8)
  m.box(0,43.439,0,.143,2.641,.147,iron)
  m.box(0,44,0,1.442,.104,.126,iron)
  m.frustum(0,42.818,0,.352,.352,.634,.245,0xbd9b50)
}
function chiesa(m,p){
  m.origin(p)
  const whitewash=0xf7e2bd,rose=0xd5a078
  m.box(0,3.5,0,15.45,14.64,19.27,whitewash,P.plaster,4,.71,'ut')
  roof(m,15.44,19.25,10.824,3.7,0xcba687,0)
  m.face([-7.727,10.798,9.64],[7.727,10.798,9.64],[0,14.36,9.64],null,whitewash,P.plaster,2,1)
  m.box(0,10.648,9.816,15.992,.426,.932,rose)
  m.box(0,.031,9.786,15.665,.63,.948,pietra)
  for(const sign of [-1,1]){
    for(const x of [3.43,7.49]){
      m.box(sign*x,5.455,9.754,.682,10.983,.51,rose,P.plaster,4,.83,'b')
      m.box(sign*x,10.026,9.835,.94,.265,.724,ivory)
    }
    m.beam([sign*8.032,10.851,9.759],[0,14.817,9.759],.361,ivory)
    m.front(sign*5.459,6.167,9.646,1.932,4.611,white,P.arch)
    m.front(sign*5.459,2.34,9.646,1.891,3.423,white,P.door)
  }
  m.front(0,2.612,9.648,3.433,4.664,white,P.door)
  m.front(0,7.706,9.647,2.87,2.87,white,P.rose)
  for(const side of [-1,1]){
    m.box(1.81*side,2.65,9.756,.231,4.691,.235,pietra)
    m.beam([side*2.11,5.163,9.88],[0,5.914,9.88],.156,rose)
    m.beam([side*2.21,5.317,9.83],[0,6.069,9.83],.212,ivory)
  }
  m.box(0,5.019,9.769,4.042,.301,.497,pietra)
  for(let i=0;i<4;i++)m.box(0,-.17*i+.194,10.276+i*.401,7.471,.284,.635,pietra,P.paving,2.11)
  m.box(0,14.85,9.746,.137,2.379,.112,iron)
  m.box(0,15.291,9.746,1.427,.117,.127,iron)
}

export function palazzi(m,line,ground){
  // Lay out each terrace along arc distance so subsequent laps survive
  // the highway's slow lateral variation. Keep setbacks in real metres.
  const square=565
  const church=line.at(square)
  const tower=line.at(square+10)
  if(m.owns(church.s))chiesa(m,besideLane(church,-21.42,.979,half))
  if(m.owns(tower.s))campanile(m,besideLane(tower,-18.432,1.15,half))
  const levels=[[411,742,6.18],[398,751,20.3],[411,724,35.65],[451,699,51.43]]
  for(const [tier,[from,to,depth]] of levels.entries()){
    const r=rng(12774+19776*tier),near=tier===0
    let last=-1
    for(let u=from;u<to;){
      const bays=2+Math.floor(r()*4),w=bays*(2.624+r()*.673),d=6.622+r()*3.477
      const color=pick(plaster,r),tint=pick(roofs,r),cell=pick(shutters,r)
      const floors=2+Math.floor(r()*(near?3:2.66))
      const setback=depth+r()*(near?1.278:2.22)
      const seed=r()*1000000|0,spin=(r()-.5)*(near?.056:.223)
      const here=u+.5*w
      const pitch=Math.max(.674,1+line.at(here).k*(-setback-.5*d))
      u+=w/pitch+.796+r()**2*(near?4.92:11.54)
      const p=line.at(here)
      const reserved=tier<2&&Math.abs(here-square-2)<16+.5*w
      if(reserved)continue
      const cafe=near&&last<469&&here>=469
      last=here
      if(!m.owns(p.s))continue
      const x=besideLane(p,-setback-d*.5,0,half+spin)
      if(!near){
        const seat=besideLane(p,-setback)
        x.h=Math.max(p.h,ground(seat.s,seat.x-route(seat.s).x).y)+.62
      }
      villa(m,x,{levels:floors,w,d,color,tint,cell,bays,cellar:near?1.786:6.98,seed,near,cafe})
    }
  }
}
