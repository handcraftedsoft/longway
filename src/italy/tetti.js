// Lakefront roofscape. All heights are metres above the plot datum.
// The red half-round tiles follow the fall, including on a cross gable.
// Opposite walls of a terrace meet behind a stepped masonry party wall.
import {dim} from './kit.js'
import {pattern as P} from './patterns.js'
import {rng} from '../route.js'

const {min,max,abs,hypot}=Math
// One repeat covers 24 half-round tiles at about 16 cm per course.
const tileSpan=3.84
const eaves=0x3a291d,lead=0x574c41,cotto=0xcb7d54
function gutter(m,a,b){
  m.beam(a,b,.116,lead,0,.121)
}

// Five distinct weathered Lombardy chimney styles (terracotta pots, gabled
// Lake Como comignolo, squat stone slab, stepped twin flues, and plastered crown).
function flue(m,x,y,z,paint,seed,lift=0){
  const r=rng(seed+375),style=Math.abs(seed)%5
  const w=.38+r()*.28,d=.36+r()*.22
  const vent=dim(0x211b16,.75+.25*r())
  const h=(style===0?1.15:style===2?.62:.82)+r()*(style===0?1.15:.75)+lift
  const k=y+h
  const bodyCol=style===2?0x8a8174:style===0?0x9e5e46:dim(paint,.86+.14*r())
  const bodyPat=style===2?P.wall:P.plaster
  m.box(x,y+h*.5-.325,z,w,h+.65,d,bodyCol,bodyPat,1.86,.74,'ut')
  // Soot-darkened collar right beneath the cap
  m.box(x,k-.06,z,w+.03,.16,d+.03,dim(bodyCol,.66),bodyPat,1.4,.75,'ut')
  if(style===0){
    // Tall slender brick/plaster stack topped with twin clay chimney pots
    m.box(x,k+.04,z,w+.09,.09,d+.09,0x786d5f,P.wall,1.4,.8,'u')
    for(const sx of [-w*.24,w*.24]){
      m.frustum(x+sx,k+.08,z,.11,.11,.42+r()*.18,.78,0xa45c42,0,6)
    }
  }else if(style===1){
    // Traditional pitched Lake Como comignolo with mini terracotta gable cap
    m.box(x,k+.16,z,w-.05,.24,d-.05,vent,0,0,1,'ut')
    const rw=w*.5+.14,rd=d*.5+.14
    m.face([x-rw,k+.28,z+rd],[x+rw,k+.28,z+rd],[x+rw,k+.48,z],[x-rw,k+.48,z],cotto,P.coppi,1,1)
    m.face([x+rw,k+.28,z-rd],[x-rw,k+.28,z-rd],[x-rw,k+.48,z],[x+rw,k+.48,z],dim(cotto,.90),P.coppi,1,1)
  }else if(style===2){
    // Squat stone chimney with wide weathered grey slate rain slab on corner piers
    for(const sx of [-1,1])for(const sz of [-1,1]){
      m.box(x+sx*(w*.36),k+.13,z+sz*(d*.36),.09,.24,.09,0x6e665c,P.wall,0,1,'ut')
    }
    m.box(x,k+.27,z,w+.24,.08,d+.22,0x5a5d5b,P.slate,1.2,.8,'u')
  }else if(style===3){
    // Stepped twin chimney flue with contrasting height companion pot
    m.box(x+w*.58,y+h*.34-.22,z,w*.68,h*.68+.44,d*.78,dim(paint,.80),P.plaster,1.6,.72,'ut')
    m.box(x,k+.14,z,w-.04,.20,d-.04,vent,0,0,1,'ut')
    m.box(x,k+.26,z,w+.16,.09,d+.14,cotto,P.coppi,.95,.72,'u')
    m.frustum(x+w*.58,y+h*.68,z,.14,.14,.38,.76,0x9b573e,0,6)
  }else{
    // Classic plastered stack with louvered vent and oversailing terracotta cap
    m.box(x,k+.145,z,w-.044,.211,d-.035,vent,0,0,1,'ut')
    m.box(x,k+.271,z,w+.171,.107,d+.129,seed%2?cotto:paint,P.coppi,.97,.683,'u')
  }
}

function altana(m,w,d,H,tint,seed){
  const a=w/2,b=d/2,c=dim(tint,.893),r=rng(seed+913)
  // Weathered terracotta-tiled rooftop terrace with stucco parapet & stone coping
  m.box(0,H,0,w+.16,.254,d+.19,0xb07c5e,P.paving,2,.56,'u')
  for(const s of [-1,1]){
    m.box(0,H+.285,s*b,w+.19,.469,.208,c,P.plaster,2.416,.63,'u')
    m.box(s*a,H+.285,0,.208,.469,d,c,P.plaster,2.416,.63,'u')
    m.box(0,H+.554,s*b,w+.299,.098,.278,0xe2d3be)
    m.box(s*a,H+.554,0,.278,.098,d+.12,0xe2d3be)
  }
  // Open weathered chestnut-timber slatted pergola (NO flat green P.leaves slab!
  // Warm terracotta floor tiles & shadows remain clearly visible between slats).
  const span=w*.365,len=d*.285,wood=seed%2?0x584431:0x4b3b2d
  const prevLayer=m.layer
  m.layer='trim'
  for(const s of [-1,1]){
    for(const x of [-span,span])m.box(x,H+1.38,s*len,.11,2.68,.11,wood,P.timber,1.5,.85,'ut')
    m.box(0,H+2.66,s*len,2*span+.44,.14,.12,wood,P.timber,1.786)
  }
  const slats=m.compact?6:9
  for(let i=0;i<slats;i++){
    const x=(i/(slats-1)*2-1)*span
    m.box(x,H+2.77,0,.09,.09,2*len+.42,eaves,P.timber,1.4,.85,'s')
  }
  if(!m.compact){
    // Terracotta corner urns with tiny dark olive rosemary tufts + stair-head flue
    for(const sx of [-1,1]){
      const px=sx*(a-.55),pz=b-.52
      m.frustum(px,H+.13,pz,.22,.22,.44,1.25,0xa95c40,P.coppi,6)
      m.rings(3,5,P.leaves,1,(t,ang)=>{
        const rad=.28*Math.sin(t*Math.PI)*(0.85+.25*Math.sin(ang*3+seed))
        return [px+Math.cos(ang)*rad,H+.54+t*.48,pz+Math.sin(ang)*rad,dim(0x314228,.82+.22*t)]
      })
    }
    // Small roofed stair-access kiosk / chimney at the rear corner
    const kx=(seed%2?1:-1)*(a-1.15),kz=-b+.95
    m.box(kx,H+1.18,kz,1.55,2.10,1.35,dim(c,.95),P.plaster,2.8,.78,'u')
    m.face([kx-.92,H+2.24,kz+.84],[kx+.92,H+2.24,kz+.84],[kx+.92,H+2.68,kz-.84],[kx-.92,H+2.68,kz-.84],cotto,P.coppi,1.2,1.2)
    flue(m,-kx*.6,H+.25,kz,c,seed+41+Math.floor(r()*17))
  }
  m.layer=prevLayer
}

// A gable toward the water, sometimes set on a longer one-way pitch.
// Return the roof height where the chimney comes through the tiles.
function gable(m,w,d,H,rise,tint,trim,paint,lean){
  const a=w/2+.38,b=d/2+.49
  const ridge=lean?a:0,top=H+rise
  const y=x=>top-rise*abs(x-ridge)/(a+ridge)
  const high=y(ridge)
  const gableWall=(x,z)=>[x,y(x),z]
  const end=w*.5
  for(const s of [-1,1]){
    const z=s*d*.5,t=s*b
    if(lean){
      m.face([-end,H,z],[end,H,z],gableWall(end,z),gableWall(-end,z),paint,P.plaster,w/2.95,rise/2.95)
    }else{
      m.face([-end,H,z],[end,H,z],gableWall(end,z),gableWall(-end,z),paint,P.plaster,w/3.11,.12)
      m.face(gableWall(-end,z),gableWall(end,z),[0,top,z],null,paint,P.plaster,w/3.11,rise/3.11)
    }
    m.beam([-a,H,t],[ridge,high,t],.133,eaves,P.timber,.172)
    if(!lean)m.beam([a,H,t],[0,high,t],.133,eaves,P.timber,.172)
    const x=end*s
    m.face([x,H,-z],[x,H,z],gableWall(x,z),gableWall(x,-z),paint,P.plaster,d/3.11,(y(x)-H)/3.11)
  }
  for(const k of lean?[-1]:[-1,1]){
    const e=k*a
    m.face([e,H,b],[e,H,-b],[ridge,top,-b],[ridge,top,b],tint,P.coppi,2*b/tileSpan,hypot(e-ridge,rise)/tileSpan)
    gutter(m,[e,H-.04,-b],[e,H-.04,b])
  }
  // Sun-bleached pale Lombardy terracotta half-round ridge colmo
  m.box(ridge,top+.06,0,.24,.18,2*b+.18,dim(0xc89a78,.90),P.coppi,1.22,.72,'u')
  if(!lean&&rise>1.171){
    // A pair of attic vents cut into the limewash under the ridge.
    for(const s of [-1,1]){
      const x=s*.447
      m.front(x,H+.578,d*.5+.014,.472,.61,dim(trim,.745))
      m.front(x,H+.578,d*.5+.022,.367,.512,0x313632,P.louvre)
    }
  }
  return y
}

function padiglione(m,w,d,H,rise,tint,hip,paint,side){
  const a=w/2+.50,b=d/2+.58
  const ridge=max(.217,a-hip*b),top=H+rise
  for(const s of [-1,1]){
    m.face([-a,H,s*b],[a,H,s*b],[ridge,top,0],[-ridge,top,0],tint,P.coppi,2*a/tileSpan,hypot(b,rise)/tileSpan,1,0,0,(a-ridge)/tileSpan)
    if(hip){
      m.face([a*s,H,b],[a*s,H,-b],[ridge*s,top,0],null,dim(tint,.94),P.coppi,2*b/tileSpan,hypot(a-ridge,rise)/tileSpan)
      // Sun-bleached terracotta hip colmi rolls breaking the clean diagonal roof fold.
      for(const z of [b,-b])m.beam([a*s,H+.03,z],[ridge*s,top+.05,0],.21,dim(0xc89a78,.92),P.coppi,.16)
    }else{
      const x=w*.5*s
      m.face([x,H,d*.5],[x,H,-d*.5],[x,top,0],null,paint,P.plaster,2,1)
    }
    if(s===1||side)gutter(m,[-a,H-.042,s*b],[a,H-.042,s*b])
  }
  m.box(0,top+.055,0,2*ridge+.18,.17,.25,dim(0xc89a78,.92),P.coppi,1.071,.82,'u')
  return (x,z)=>H+rise*min(1-abs(z)/b,(a-abs(x))/(a-ridge||1e-4))
}

// Raised Lombardy corner stair-tower / roof belvedere breaking flat rooflines.
function torretta(m,w,d,H,tint,color,trim,r){
  const side=r()<.5?-1:1
  const tw=min(3.4,max(2.3,w*.38)),td=min(3.4,max(2.3,d*.42))
  const th=2.15+r()*1.15,cx=side*(w*.5-tw*.52-.15),cz=(r()-.45)*(d*.22)
  m.box(cx,H+th*.5-.2,cz,tw,th+.4,td,dim(color,.96),P.plaster,3.1,.78,'u')
  m.box(cx,H+th-.12,cz,tw+.22,.16,td+.22,trim,P.plaster,3)
  // Small louvered attic opening on the lake-facing turret wall.
  m.front(cx,H+th*.55,cz+td*.5+.025,.78,.96,0x2c322f,P.louvre)
  const capH=.85+r()*.55,a=tw*.5+.32,b=td*.5+.32
  for(const s of [-1,1]){
    m.face([cx-a,H+th,cz+s*b],[cx+a,H+th,cz+s*b],[cx,H+th+capH,cz],null,tint,P.coppi,2,1.5)
    m.face([cx+s*a,H+th,cz+b],[cx+s*a,H+th,cz-b],[cx,H+th+capH,cz],null,dim(tint,.92),P.coppi,2,1.5)
  }
}

// Projecting lake-facing cross-gable dormer cutting through a pitched roof.
function dormer(m,w,d,H,rise,tint,color,trim,r){
  const dw=min(2.8,max(1.85,w*.32)),dh=min(rise*.86,1.65)
  const dx=(r()-.5)*max(0,w-dw-1.4),dz=d*.24
  m.box(dx,H+dh*.46,dz,dw,dh*.92,d*.44,color,P.plaster,3,.8,'u')
  m.front(dx,H+dh*.44,dz+d*.22+.022,dw*.48,dh*.58,0x2d3330,P.louvre)
  const e=dw*.5+.26,peak=H+dh+.58,z0=dz-d*.22,z1=dz+d*.22+.26
  for(const s of [-1,1]){
    m.face([dx+s*e,H+dh*.88,z1],[dx+s*e,H+dh*.88,z0],[dx,peak,z0],[dx,peak,z1],dim(tint,.95),P.coppi,1.6,1.2)
  }
  m.face([dx-dw*.5,H+dh*.88,dz+d*.22],[dx+dw*.5,H+dh*.88,dz+d*.22],[dx,peak,dz+d*.22],null,color,P.plaster,1.5,1)
  m.box(dx,peak+.03,dz+.1,.12,.1,z1-z0+.1,dim(cotto,.85),P.coppi,1,.8,'u')
}

// Cast-iron framed Lombardy roof skylight / attic hatch (abbaino) emitted on
// m.layer='detail' (0 T33 structure verts, opaqueMat HSR, breaks ruler-clean slopes).
function skylight(m,cx,cz,topFn,w,d,seed){
  const y0=topFn(cx,cz+.42),y1=topFn(cx,cz-.42)
  const lift=.09,frame=0x48433d,glass=0x263440
  const hw=.46,hd=.42
  m.face([cx-hw,y0+lift,cz+hd],[cx+hw,y0+lift,cz+hd],[cx+hw,y1+lift,cz-hd],[cx-hw,y1+lift,cz-hd],glass,P.hotel,1,1,.78)
  m.beam([cx-hw,y0+lift,cz+hd],[cx+hw,y0+lift,cz+hd],.075,frame,0,.09)
  m.beam([cx-hw,y1+lift,cz-hd],[cx+hw,y1+lift,cz-hd],.075,frame,0,.09)
  m.beam([cx-hw,y0+lift,cz+hd],[cx-hw,y1+lift,cz-hd],.075,frame,0,.09)
  m.beam([cx+hw,y0+lift,cz+hd],[cx+hw,y1+lift,cz-hd],.075,frame,0,.09)
  m.beam([cx,y0+lift+.01,cz+hd],[cx,y1+lift+.01,cz-hd],.04,frame,0,.04)
  if(seed%2===0)m.beam([cx-hw,(y0+y1)*.5+lift+.01,cz],[cx+hw,(y0+y1)*.5+lift+.01,cz],.04,frame,0,.04)
}

export function tetto(m,opts,H,trim,seed){
  const {w,d,tint,color,near}=opts,r=rng(seed+5237)
  const alt=!near&&opts.form==='altana'
  if(alt)return altana(m,w,d,H,color,seed)
  // Stepped split-level roofline: raise one irregular wing 1.4-2.4 m higher
  // with its own ridge so adjacent houses never form uniform straight bands.
  if((!near&&opts.form==='stepped'&&w>5.2)||(near&&!m.compact&&opts.form==='stepped'&&w>7.8)){
    const split=.42+r()*.20,wA=w*split,wB=w-wA,lift=1.35+r()*1.15
    const xA=-w*.5+wA*.5,xB=w*.5-wB*.5,hi=seed%2
    const riseA=near?min(2.35,max(1.1,d*(.24+r()*.22))):min(3.75,max(1.55,(d*.5+.54)*(.44+r()*.28)))
    const riseB=near?min(2.45,max(1.1,d*(.24+r()*.22))):min(3.55,max(1.45,(d*.5+.54)*(.42+r()*.26)))
    // Higher wing masonry riser + independent eaves/roof
    const xHi=hi?xA:xB,wHi=hi?wA:wB,xLo=hi?xB:xA,wLo=hi?wB:wA
    const addition=near&&opts.lot===8
    m.box(xHi,H+lift*.5,0,wHi+.08,lift+.2,d+.04,addition?0xe8bf8e:dim(color,.97),P.plaster,3.1,.78,'u')
    if(addition){
      // Shuttered granary windows in the raised wing overlooking
      // the quay. Set the stone jambs slightly proud of the plaster.
      const z=d*.5+.026,y=H+lift*.49
      for(let j=-1;j<=1;j++){
        const x=xHi+j*wHi*.267
        m.front(x,y,z,.75,.83,0xbea47f)
        m.front(x,y,z+.014,.612,.703,0x39402b,P.louvre)
        m.box(x,y-.422,z+.08,.856,.092,.21,0x998567,P.plaster,1,.76,'b')
      }
    }
    m.box(xHi,H+lift-.07,0,wHi+.88,.14,d+1.06,eaves,P.timber,2,1,'t')
    const aH=wHi*.5+.46,bH=d*.5+.54,topH=H+lift+riseA,ridgeH=max(.2,aH-.55*bH)
    for(const s of [-1,1]){
      m.face([xHi-aH,H+lift,s*bH],[xHi+aH,H+lift,s*bH],[xHi+ridgeH,topH,0],[xHi-ridgeH,topH,0],tint,P.coppi,2*aH/tileSpan,hypot(bH,riseA)/tileSpan,1,0,0,(aH-ridgeH)/tileSpan)
      m.face([xHi+aH*s,H+lift,bH],[xHi+aH*s,H+lift,-bH],[xHi+ridgeH*s,topH,0],null,dim(tint,.93),P.coppi,2*bH/tileSpan,hypot(aH-ridgeH,riseA)/tileSpan)
      for(const z of [bH,-bH])m.beam([xHi+aH*s,H+lift+.03,z],[xHi+ridgeH*s,topH+.05,0],.20,dim(0xc89a78,.90),P.coppi,.16)
    }
    m.box(xHi,topH+.05,0,2*ridgeH+.18,.16,.24,dim(0xc89a78,.92),P.coppi,1,.82,'u')
    // Lower wing contrasting hip/shed roof
    const tintLo=dim(tint,.88+r()*.22)
    m.box(xLo,H-.07,0,wLo+.84,.14,d+1.06,eaves,P.timber,2,1,'t')
    const aL=wLo*.5+.44,bL=d*.5+.54,topL=H+riseB,ridgeL=max(.2,aL-.45*bL)
    for(const s of [-1,1]){
      m.face([xLo-aL,H,s*bL],[xLo+aL,H,s*bL],[xLo+ridgeL,topL,0],[xLo-ridgeL,topL,0],tintLo,P.coppi,2*aL/tileSpan,hypot(bL,riseB)/tileSpan,1,0,0,(aL-ridgeL)/tileSpan)
      m.face([xLo+aL*s,H,bL],[xLo+aL*s,H,-bL],[xLo+ridgeL*s,topL,0],null,dim(tintLo,.94),P.coppi,2*bL/tileSpan,hypot(aL-ridgeL,riseB)/tileSpan)
      for(const z of [bL,-bL])m.beam([xLo+aL*s,H+.03,z],[xLo+ridgeL*s,topL+.05,0],.20,dim(0xc89a78,.90),P.coppi,.16)
    }
    m.box(xLo,topL+.05,0,2*ridgeL+.18,.16,.24,dim(0xc89a78,.92),P.coppi,1,.82,'u')
    flue(m,xHi+(r()-.5)*wHi*.35,H+lift+riseA*.65,(r()-.34)*d*.28,trim,seed+191,near?0:.35)
    if(!m.compact){
      const prevL=m.layer;m.layer='detail'
      if(wLo>2.8)flue(m,xLo+(r()-.5)*wLo*.32,H+riseB*.62,(r()-.34)*d*.26,color,seed+439,near?0:.35)
      const topLo=(x,z)=>H+riseB*min(1-abs(z)/bL,(aL-abs(x-xLo))/(aL-ridgeL||1e-4))
      if(d>6.4&&wLo>3.0)skylight(m,xLo,d*.22,topLo,wLo,d,seed+7)
      m.layer=prevL
    }
    return
  }
  const cross=opts.form==='gable'||opts.form==='lean'
  const lean=opts.form==='lean'
  const half=cross?w*.5:d*.5
  const rise=(!near&&!cross)?min(3.85,max(1.50,(half+.58)*(.42+r()*.32))):
    min(2.85,max(1.08,half*(.25+r()*.31)))*(lean?1.153:1)+(near?(seed%5-2)*.14:0)
  const hip=opts.form==='ridge'||opts.form==='dormer'?0:.52+r()*.44
  m.box(0,H-.074,0,w+(cross?.76:1.00),.143,d+(cross?.98:1.18),eaves,P.timber,2,1,'t')
  const top=cross?gable(m,w,d,H,rise,tint,trim,color,lean):
    padiglione(m,w,d,H,rise,tint,hip,color,near)
  if(!near&&opts.form==='turret'&&w>4.6)torretta(m,w,d,H+rise*.22,dim(tint,.92),color,trim,r)
  else if(opts.form==='dormer'&&!cross&&((!near&&w>5.5)||(near&&!m.compact&&w>7.8)))dormer(m,w,d,H,rise,tint,color,trim,r)
  const vents=near&&w>9.5?3:w>7.8&&seed%3!==0?2:seed%7===4?0:1
  for(let k=0;k<vents;k++){
    const x=(k===2?0:(k||seed%2&&vents<2?1:-1))*(.09+.24*r())*w
    const z=near?(r()-.54)*d*.465:(r()-.34)*d*.36
    flue(m,x,top(x,z),z,(seed+k)%3?trim:color,seed+723*k+k*13,near?0:.35)
  }
  if(!m.compact){
    // Extra foreground/upper-roof skylights, companion chimneys & clay ridge breathers
    // emitted strictly on detail layer (0 T33 structure verts, 0 extra batches!).
    const prevL=m.layer;m.layer='detail'
    if(!cross&&(w>6.4||d>7.4)&&seed%5!==0){
      const sx=(seed%2?1:-1)*min(w*.22,1.9),sz=(seed%3===0?-1:1)*d*.22
      skylight(m,sx,sz,top,w,d,seed)
      if(near&&w>10.5)skylight(m,-sx*.9,d*.22,top,w,d,seed+31)
    }
    if(w>7.2&&(near||seed%3===0)){
      const cx=(seed%2?-1:1)*w*.28,cz=(seed%3===1?-.16:.18)*d
      flue(m,cx,top(cx,cz),cz,color,seed+1187,near?0:.35)
    }
    // Staggered clay ridge breather tiles along foreground/upper ridge colmo
    if(!cross&&w>5.8){
      const ridgeHalf=max(.2,w*.5+.50-hip*(d*.5+.58))
      const caps=w>9.5?3:2
      for(let c=0;c<caps;c++){
        const rx=(c/(caps-1||1)*2-1)*min(ridgeHalf*.68,w*.28)
        m.frustum(rx,H+rise+.10,0,.11,.11,.24,.72,0xa86246,P.coppi,5)
      }
    }
    m.layer=prevL
  }
  if(near&&!cross){
    for(let i=-w*.5;i<=w*.5;i+=.598)
      m.box(i,H-.213,d*.5+.184,.079,.148,.442,0x5e402a,P.boards,1.245,.64,'but')
  }
}
