// Original façade and wayfinding artwork. A small shelf of repeatable
// textures keeps the entire district on a single material and one draw
// per level. No DOM, font fetch or run-time Canvas raster on the phone.
import sharp from 'sharp'
import {pattern as P} from '../src/italy/patterns.js'
import {rng,noise} from '../src/route.js'

const rand=rng(73136),r=a=>rand()*a
const rect=(x,y,w,h,fill,rr=0)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rr}" fill="${fill}"/>`
const disc=(x,y,rr,fill)=>`<circle cx="${x}" cy="${y}" r="${rr}" fill="${fill}"/>`
const path=(d,fill,stroke='none',w=1)=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}"/>`
const text=(x,y,t,px,color,family='Arial',weight=700)=>`<text text-anchor="middle" x="${x}" y="${y}" fill="${color}" font-family="${family}" font-size="${px}" font-weight="${weight}">${t}</text>`
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('')
const grey=n=>`rgb(${n},${n},${n})`
const ground=c=>rect(-12,-12,280,280,c)
const tiles=[]
const set=(cell,content)=>tiles[cell]=content
const windowGlass='<linearGradient id="pane" x1="0" y1="0" x2=".17" y2="1"><stop stop-color="#778587"/><stop offset=".31" stop-color="#565c59"/><stop offset=".42" stop-color="#222d31"/><stop offset=".64" stop-color="#101718"/><stop offset="1" stop-color="#424339"/></linearGradient>'
const shadow='<linearGradient id="eaves" x1="0" y1="0" x2=".15" y2="1"><stop stop-color="#0b1115" stop-opacity=".73"/><stop offset=".5" stop-color="#1a1f20" stop-opacity=".15"/><stop offset="1" stop-opacity="0"/></linearGradient>'
const terracotta='<linearGradient id="cotto"><stop stop-color="#60271d"/><stop offset=".16" stop-color="#a2492c"/><stop offset=".5" stop-color="#eaa477"/><stop offset=".95" stop-color="#ae4831"/></linearGradient>'
const ivory='#ffefd1',timber='#593626',lime='#fffdf1',iron='#1f2524'
set(P.plain,ground('#fff'))
set(P.plaster,ground('#fdfbf6')+repeat(43,()=>disc(r(256),r(256),1+r(3),grey(184+r(66)))))
function masonry(pavers){
  let lines=ground(pavers?'#766e64':'#514c47')
  let rows=pavers?8:9
  for(let i=0;i<rows;i++){
    const h=256/rows,y=i*h
    const n=pavers?5:4+Math.floor(r(4))
    const shift=r(60)
    let x=-shift
    for(let j=0;j<n;j++){
      const w=j===n-1?256-shift-x:(.58+r(.84))*(256-shift-x)/(n-j)
      const light=pavers?165+r(72):116+r(94)
      const tile=`rgb(${light},${light*(.91+r(.085))},${light*(.84+r(.145))})`
      const block=pavers?rect(x+.55,y+1,w-1.2,h-1.9,tile,2):path(
        `M${x+1} ${y+4} l${w*.51} -3 L${x+w-4} ${y+2} l3 4 v${h-10} l-3 3 L${x+5} ${y+h-2} l-4 -4 Z`,tile)
      const edge=path(`M${x+2} ${y+5} L${x+w-4} ${y+2}`,'none',grey(light+18),1.8)
      lines+=block+edge+`<g transform="translate(256)">${block+edge}</g>`
      x+=w
    }
  }
  return lines
}
set(P.wall,masonry(false))
set(P.paving,masonry(true))
set(P.coppi,ground('#7d3d29')+repeat(8,j=>repeat(13,i=>{
  const x=i*256/13-9,y=j*32
  return `<g opacity="${.6+r(.4)}">${rect(x,y,18,30,'url(#cotto)',2)}${rect(x+1,y+1,16,2.6,'#dfa27a',1)}</g>`
})))
set(P.timber,ground('#534238')+repeat(8,i=>rect(0,i*32,256,30,grey(184+r(70)))+
  repeat(19,()=>rect(r(256)-28,i*32+r(30),r(132),.35+r(.8),grey(133+r(95)),.37))))
set(P.slate,ground('#5a5756')+repeat(10,j=>repeat(9,i=>rect(i*32-(j%2)*16,25.6*j,30.5,24,grey(129+r(94)),2))))
function shutter(x,y,w,h,tint){
  return rect(x,y,w,h,'#111815')+rect(x+1,y+1,w-3,h-2,tint)+
    repeat(2,j=>rect(x+6,y+7+j*h*.48,w-13,h*.446,'#101714')+
    repeat(10,i=>rect(x+7,y+9+j*h*.48+i*(h*.044),w-15,h*.029,tint)))
}
set(P.shutter,shutter(0,0,256,256,'#fdf8ee')+repeat(2,i=>rect(2,27+193*i,39,7,'#434343')))
function panes(x,y,w,h,tint,n=2,m=4){
  return rect(x-3,y-3,w+6,h+6,iron)+rect(x,y,w,h,tint)+repeat(n,i=>repeat(m,j=>{
    const a=x+4+i*(w-5)/n,b=y+4+j*(h-5)/m
    const u=(w-5)/n-3,v=(h-5)/m-3
    const room=j===m-1&&i===n-1
    return rect(a,b,u,v,'url(#pane)')+rect(a,b,1.5,v,'#827d69')+
      '<g opacity="'+(.085+r(.3))+'">'+
      path(`M${a+u} ${b} v${v} h${-u*.34} L${a} ${b+v*.12} V${b}Z`,room?'#714022':'#0c161c')+'</g>'
  }))
}
;[P.olive,P.ocean,P.oxblood,P.hotel].forEach((idx,i)=>{
  const tint=['#344d40','#345663','#78483a',timber][i]
  let out=ground(iron)+rect(4,3,248,250,i===3?'#d7c09d':tint,1)
  if(i===3)out+=rect(13,6,230,240,'#948269')+panes(22,12,212,221,ivory,3,4)
  else out+=rect(59,0,138,253,'#dfc398')+rect(61,1,134,241,'#6c533d')+
    panes(73,9,110,226,i===2?'#98684b':'#ead8b8')+
    shutter(0,0,57,254,tint)+shutter(199,0,57,254,tint)
  set(idx,out+rect(0,0,256,121,'url(#eaves)'))
})
function arch(x,y,w,h,color){
  return path(`M${x} ${y+h} V${y+w/2} a${w/2} ${w/2} 0 0 1 ${w} 0 V${y+h} Z`,color)
}
set(P.arcade,ground('#f0d8b5')+arch(10,5,236,272,'#987b61')+arch(16,12,224,254,iron)+
  arch(24,19,208,249,'url(#pane)')+panes(26,94,204,165,'#845335',4,2)+rect(0,0,256,138,'url(#eaves)'))
set(P.door,ground('#34261f')+repeat(2,i=>rect(3+i*127,3,123,250,timber)+repeat(3,j=>
  rect(12+127*i,12+j*80,105,69,'#895331')+rect(15+127*i,14+j*80,99,63,'#47271a')+
  rect(21+127*i,18+j*80,88,55,'#67391d'))+disc(111+i*32,144,5,'#d69d51'))+rect(0,0,256,126,'url(#eaves)'))
set(P.arch,ground('#efdbb4')+arch(7,4,242,270,'#947d62')+arch(14,11,228,270,iron)+arch(24,25,208,270,'#090f13')+
  repeat(6,i=>rect(26,132+i*21,204,11,'#403329'))+rect(0,0,256,130,'url(#eaves)'))
set(P.clock,ground('#bf9866')+disc(128,128,126,'#403c32')+disc(128,128,119,ivory)+
  repeat(60,i=>`<g transform="rotate(${i*6} 128 128)">${rect(126,10,3,i%5?6:12,iron)}</g>`)+
  repeat(12,i=>text(128+89*Math.sin((i+1)*Math.PI/6),136-89*Math.cos((i+1)*Math.PI/6),i+1,23,iron,'Georgia'))+
  path('M184 96L128 128L51 76','none',iron,6)+disc(128,128,8,timber))
function shop(name,sub,bg,ink){
  return ground(bg)+rect(4,5,248,246,ink,14)+rect(6,10,244,236,bg,12)+
    '<g transform="scale(1 1.94)">'+text(128,49,sub,18,ink,'Georgia',500)+text(128,103,name,31,ink,'Georgia')+'</g>'
}
set(P.inn,shop('RIFUGIO','ALBERGO  •  1936','#422b22','#f2d4a4'))
set(P.cafe,shop('CAFFÈ','G E L A T E R I A','#234a43',ivory))
function sign(pass,exit){
  const color=exit?'#733d27':'#154982'
  const arrow=path('M207 123L238 92 M209 92H238V122','none',lime,7)
  const label=pass?'P. delle Torri':'Porto Lario'
  return ground(lime)+rect(3,4,250,248,color,10)+rect(6,9,244,238,lime,8)+rect(8,13,240,230,color,6)+
    `<g transform="translate(0 22) scale(1 1.64)">${text(103,57,label,25,lime)}${text(103,105,exit?(pass?'2,7 km':'1 km'):'150 m',22,lime,'Arial',500)}</g>`+arrow
}
set(P.porto,sign(false,false))
set(P.torri,sign(true,false))
// Correct for the 2.8 × 1.1 m panel aspect, including the arrow stroke.
// Use a separate stream for the enamel chips so the old walls stay fixed.
function portExit(){
  const chip=rng(382679)
  const brown='#703f2a',enamel='#f8f3e7'
  return ground('#654632')+
    '<g transform="scale(1 2.54545)">'+
    rect(1,1,254,98.57,enamel,4.5)+rect(3,3,250,94.57,brown,3.2)+
    text(99,41,'Porto Lario',26,enamel)+text(99,79,'1 km',21.5,enamel)+
    path('M204 55L239 29 M215 29H239V49','none',enamel,5.8)+
    '<g opacity=".47">'+repeat(159,()=>{
      const x=4+248*chip(),y=chip()<.57?92-19*chip():6+87*chip()
      return disc(x,y,.16+.86*chip()**4,chip()>.37?'#e6d8bd':'#281b15')
    })+'</g></g>'
}
set(P.portExit,portExit())
set(P.passExit,sign(true,true))
set(P.arrival,ground('#172023')+rect(3,9,250,238,lime)+
  `<g transform="scale(1 2.69)">${text(128,59,'PORTO LARIO',33,iron)}</g>`)
set(P.summit,ground(lime)+rect(5,8,246,240,'#5e3627')+text(128,80,'PASSO',35,lime)+
  text(128,141,'DELLE TORRI',35,lime)+text(128,210,'m  2243',36,ivory,'Arial',500))
for(const [idx,left] of [[P.left,true],[P.right,false]])set(idx,ground('#15171a')+
  repeat(3,i=>`<g transform="translate(${i*85+3} 0)">${path(left?'M 51 0H80L34 128L80 256H51L4 128Z':'M 4 0H34L80 128L34 256H4L50 128Z',lime)}</g>`))
set(P.pole,ground('#ff6c11')+rect(0,32,256,22,iron)+rect(0,61,256,26,lime)+rect(0,93,256,26,iron)+rect(0,169,256,53,lime))
set(P.trails,ground('#ede9da')+rect(0,10,47,236,'#ca2d1f')+rect(0,93,47,70,lime)+
  text(23,137,'42',22,iron)+text(150,103,'Le Torri',34,iron)+text(147,177,'Belvedere',30,iron))
set(P.hairpin,ground(lime)+path('M128 14L245 238H11Z',lime,'#c92a17',18)+path('M163 210Q163 171 112 158Q79 148 121 102','none',iron,18))
// Quayside plane and cypress crowns are several intersecting masses.
// Deliberately leave cool shadow between their lit sprays. Cluster the
// leaves along shoots so the texture also reads at the lower mip levels.
function leaflet(x,y,a,l,col){
  const c=Math.cos(a)*l,s=Math.sin(a)*l
  return path(`M${x} ${y} q${.33*c-.54*s} ${.33*s+.54*c} ${c} ${s} q${-.6*c+.31*s} ${-s*.6-.31*c} ${-c} ${-s}`,col)
}
function grove(){
  let svg=ground('#10140f')
  for(let i=0;i<156;i++){
    const a=r(6.28),x=r(280)-12,y=r(280)-12
    const g=58+r(103)
    for(let j=0;j<17;j++){
      const t=j/17,k=g+72*t+r(60)
      const A=a+.49*t+(j%2?1:-1)*(.38+r(.96))
      const color=`rgb(${k},${k*(.9+r(.16))},${k*(1.1-t*.39)})`
      svg+=leaflet(x+Math.cos(a)*30*t,y+Math.sin(a)*30*t,A,4+r(14),color)
    }
  }
  return svg
}
// Capitalise on the same plaster behind the vine. The lightest parts
// of the cell pick up the tint of each individual wall in the shader.
function pergola(){
  let mass='',flowers=''
  for(let i=0;i<77;i++){
    const x=r(269)-7,y=7+r(33)+22*Math.sin(.032*x)
    mass+=path(`M${x} -6 Q${x-39} ${y*.45} ${x} ${y}`,'none','#433d26',1+r(4))
    for(let j=0;j<29;j++){
      const a=r(6.28),d=r(29)
      const col=['#293821','#506127','#829238','#202923','#818747','#424b22','#645e26'][r(7)|0]
      mass+=leaflet(x+Math.cos(a)*d,y+Math.sin(a)*d,r(6.28),6+r(22),col)
    }
    if(r(1)>.52)continue
    const len=47+r(126),sag=r(38)-19
    for(let j=0;j<50;j++){
      const t=j/50,dx=(r(2)-1)*(10-t*8),R=1+r(5)*(1-.71*t)
      const face=['#5b4e71','#917ab5','#c4a7e5','#ad89c1','#786398','#dbbce8'][r(6)|0]
      flowers+=disc(x+sag*t+dx,y+len*t+r(4),R,face)
    }
  }
  return ground('#fffefa')+mass+flowers
}
set(P.leaves,grove())
set(P.glicine,pergola())
set(P.rose,ground('#fff5d8')+disc(128,128,126,'#b28361')+disc(128,128,117,ivory)+disc(128,128,104,iron)+
  repeat(12,i=>`<g transform="rotate(${i*30} 128 128)">${disc(128,65,25,'#e8c498')+disc(128,65,19,'#394a49')+disc(128,65,11,'#233132')+rect(125,78,6,36,'#e7cba7')}</g>`)+
  disc(128,128,22,ivory)+disc(128,128,16,'#233132'))
const unit=192
const cells=await Promise.all(tiles.map(async(svg,i)=>{
  const image=Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="384" height="384" viewBox="-4 -4 264 264"><defs>${windowGlass+shadow+terracotta}</defs>${svg}</svg>`)
  return {left:i%8*unit,top:(i>>3)*unit,input:await sharp(image).resize(unit).png().toBuffer()}
}))
const w=8*unit,h=4*unit
const data=await sharp({create:{width:w,height:h,channels:3,background:'#5a5443'}}).composite(cells).removeAlpha().raw().toBuffer()
// Weather the finish without losing the contrast of retroreflective type.
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const tile=(y/unit|0)*8+(x/unit|0)
  if(tile===0)continue
  const rain=noise(x*.05,y*.016)-.5
  const grain=noise(x*.31,y*.32)-.49
  const scale=tile>=16&&tile<31?.18:tile<7||tile===31?1:.54
  const k=1+scale*(.14*rain+.19*grain+.076*(rand()+rand()-1)-.027)
  for(let c=0;c<3;c++){
    const i=(w*y+x)*3+c
    data[i]=Math.max(0,Math.min(255,Math.round(k*data[i])))
  }
}
await sharp(data,{raw:{width:w,height:h,channels:3}}).webp({quality:93,smartSubsample:true}).toFile('public/textures/borghi.webp')
