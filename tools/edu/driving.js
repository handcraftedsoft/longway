import {W,H,clamp,smooth,number,ink,white,mute,line,soft,sky,gold,mint,lilac,coral} from './graphics.js'
import {solos} from './timeline.mjs'

// Tooth counts and relative rates are the gearbox's. The outlines are
// schematic and the pair turns slowly so the teeth remain readable.
function gear(ctx,n,x,y,angle,c){
  const {path,disc,mono,rule}=ctx,r=n*5.1
  const point=(u,radius)=>{
    const a=angle+Math.PI*2*u/n
    return [x+radius*Math.cos(a),y+radius*Math.sin(a)]
  }
  const outline=[]
  for(let i=0;i<n;i++)for(const [u,v] of [[-.5,-6],[-.31,-6],[-.17,6],[.17,6],[.31,-6]]){
    outline.push(point(i+u,r+v))
  }
  path(outline,c+'24',0,[],true)
  path(outline,c,3.2,[],false,true)
  disc(x,y,r-17,c+'77',1.6)
  for(let i=0;i<6;i++)rule(...point(i*n/6,64),...point(i*n/6,r-29),c+'66',9)
  disc(x,y,53,ink)
  disc(x,y,53,c+'a7',2)
  mono(String(n),x,y+16,43,c,{align:'center'})
}
function gearing(ctx){
  const {f,t,intro,rule,label,text,mono,alpha}=ctx
  rule(963,350,963,838,line,2)
  for(let j=0;j<2;j++){
    const [a,b]=f.teeth[j],centre=j?1397:531
    const c=j?coral:sky
    const phase=t*.44
    intro(t,()=>{
      label('WHEEL SIDE',centre-b*5.1,390,c,{align:'center',track:1.4})
      label('ENGINE SIDE',centre+a*5.1,390,soft,{align:'center',track:1.4})
      gear(ctx,a,centre-b*5.1,581,phase,c)
      gear(ctx,b,centre+a*5.1,581,Math.PI+Math.PI/b-phase*a/b,soft)
      text((j?'Third':'Fourth')+'    '+number(f.rpm[j])+' rpm',centre,827,66,white,724,{align:'center'})
    },.3+j*1.14)
  }
  alpha(smooth(1.12,1.69,t)*smooth(5.59,4.91,t),()=>{
    label('TOOTH COUNTS    /    ROTATION SLOWED',960,970,mute,{align:'center'})
  })
  alpha(smooth(5.63,6.35,t),()=>{
    text('A short burst of throttle raises the revs before the clutch takes hold.',960,975,46,soft,540,{align:'center'})
  })
}

function gate(ctx,state){
  const {f,t,i,path,rule,disc,label,mono,rect,pin}=ctx
  const x=1534,y=590
  const point=knob=>[x+knob[0]/.038*164,y+(knob[2]+.146)/.044*111]
  for(let k=-1;k<=1;k++)rule(x+164*k,y-111,x+164*k,y+111,line,13)
  rule(x-164,y,x+164,y,line,13)
  for(const [j,name] of ['R','2','4','1','3','5'].entries()){
    const X=x+164*(j%3-1),Y=y+(j<3?-165:193)
    const hot=Number(name)===state.gear
    mono(name,X,Y,47,hot?coral:name==='R'?mute:white,{align:'center'})
  }
  const p=point(state.knob)
  path(f.slow.slice(0,i+1).map(v=>point(v.knob)),coral,7)
  pin(...p,coral,t*.78,13)
  rect(1277,838,515,111,'#1e273d',12)
  label('GEAR',1310,907,soft)
  mono(state.gear?String(state.gear):'N',1484,914,60,coral,{align:'center'})
  for(let n=0;n<18;n++){
    const v=(n+.5)/18
    rect(1559+11.5*n,880,6.3,39,v<state.clutch?mint:line,2)
  }
  label('CLUTCH',1661,869,mint,{align:'center',track:1.6})
}
function chart(ctx){
  const {f,t,i,path,rule,disc,mono,label,text,rect,alpha}=ctx
  const x=1196,w=589,X=x+i*w/(f.slow.length-1)
  label('CLUTCH ENGAGEMENT',x,405,mint)
  label('FORE–AFT SHIFT',x,705,coral)
  const s=f.slow[i]
  const value=Math.round(s.surge*100000)/100||0
  for(const [j,[y,v,c]] of [[564,s=>s.clutch*90,mint],[848,s=>s.surge*1000*62,coral]].entries()){
    const curve=f.slow.map((s,k)=>[x+w*k/(f.slow.length-1),y-v(s)])
    rule(x,y,x+w,y,line,2)
    path(curve,c+'58',4)
    path(curve.slice(0,i+1),c,4)
    disc(...curve[i],9,c)
  }
  rule(X,449,X,592,white+'94',2)
  rule(X,724,X,943,white+'94',2)
  mono(Math.round(100*s.clutch)+'%',x+w,407,38,white,{align:'right'})
  mono((value>0?'+':'')+number(value,2)+' mm',x+w,707,38,white,{align:'right'})
  alpha(smooth(.4,1.1,t),()=>text('Engine vibration and clutch recoil',x,1002,33,soft,536,{max:w}))
}
function soundbank(ctx){
  const {f,t,path,rule,rect,mono,text,label,alpha,intro}=ctx
  for(const [j,{name,start,duration}] of solos.entries()){
    const {shape,rpm}=f.loops.find(v=>v.name===name)
    const hot=smooth(start-.23,start+.13,t)*smooth(start+duration+.22,start+duration-.09,t)
    const y=405+147*j,x=677,w=1077
    const c=[mint,sky,gold,coral][j]
    const samples=shape.map((v,k)=>[x+k/(shape.length-1)*w,y-v*111])
    intro(t,()=>{
      alpha(hot,()=>rect(97,y-63,1716,128,c+'18',10))
      text(['Low','Cruise','Pulling','High'][j],126,y+16,48,white,633)
      mono(number(rpm)+' rpm',625,y+15,42,c,{align:'right'})
      rule(x,y,x+w,y,line,1.4)
      alpha(.6+.4*hot,()=>path(samples,c,1.75+1.45*hot))
      alpha(hot,()=>{
        rect(97,y-57,7,115,c,3)
        const q=clamp((t-start)/duration)
        rule(126,y+46,126+484*q,y+46,c,4)
      })
    },.28+j*.21)
  }
  label('FOUR EXCERPTS    /    80 ms OF EACH WAVEFORM',100,1000,mute,{track:1.4})
}
function envelope(ctx){
  const {i,f,g,path,disc,label,mono,rect,rule,clip}=ctx
  const peaks=f.peaks
  const x=100,w=1647,y=901
  const top=peaks.map((p,j)=>[x+w*j/(peaks.length-1),y-904*p])
  const shape=[...top,...top.map(([u,v])=>[u,2*y-v]).reverse()]
  const X=x+i/330*w
  label('IN-GAME AUDIO',x,781,coral)
  mono('GEAR  '+(f.drive[i].gear||'N'),1083,783,41,white)
  mono(number(f.drive[i].rpm)+' rpm',1809,783,47,coral,{align:'right'})
  path(shape,'#62718f',1,[],true)
  clip(x,y-103,X-x,210,0,()=>path(shape,coral,1,[],true))
  rule(X,y-99,X,y+102,white,3)
  disc(X,y-98,6,white)
}
async function stack(ctx){
  const {t,wipe,plate,intro,rect,label,rule,shade,text,alpha,disc}=ctx
  const names=['land','ribbon','wire','build0','build1','build2','build3','build4']
  const stages=['Terrain mesh','Road mesh','Car mesh','Lit surfaces and vegetation','Reflections and clear coat','Shadows','Aerial perspective','Colour grade and grain']
  const n=Math.min(7,Math.floor(t/2))
  const q=n?smooth(.05,1.43,t-n*2):1
  const [a,b]=await Promise.all([plate(names[Math.max(0,n-1)]),plate(names[n])])
  const c=[sky,gold,mint,lilac,sky,coral,gold,mint][n]
  wipe(a,b,q,c)
  const visible=smooth(.22,.96,t)*smooth(16.85,15.71,t)
  alpha(visible,()=>{
    shade('top',.36,.89)
    label(n<3?'THE OPENING FRAME    /    MESH STUDY':'THE OPENING FRAME    /    RENDER CONTROLS',99,104,c)
    const phase=t-2*n
    const mix=smooth(0,.37,phase)
    if(n)alpha(1-mix,()=>text(stages[n-1],95,195,78,white,740))
    alpha(n?mix:1,()=>text(stages[n],95,195,78,white,740))
    for(let j=0;j<8;j++){
      const x=1250+72*j
      rule(x,97,x+51,97,j<=n?c:'#8393a7',6)
    }
  })
}

export async function driving(ctx){
  const {key,t,u,i,f,g,shot,mark,photo,intro,heading,topic,text,lines,label,mono,disc,rule,rect,shade,alpha,clip,pointer}=ctx
  if(key==='gears'){
    heading(t,'05    /    FIVE-SPEED MANUAL','Why blip the throttle?','At the same road speed of 18 m/s, third gear needs more engine revs.',coral)
    gearing(ctx)
  }else if(key==='lever'){
    const state=f.slow[i]
    photo(await shot('slow',i),98,350,1088,612,{r:14,edge:true})
    heading(t,'05    /    THE DOWNSHIFT','One path for hand and lever','The driver’s hand follows the gear knob through neutral and into third.',coral)
    pointer(120,417,'⅛ SPEED',coral)
    gate(ctx,state)
  }else if(key==='mount'){
    const frame=await shot('mount',i)
    heading(t,'05    /    ENGINE MOUNTS','Why does the view shudder?','As the clutch grips, a simulated spring nudges the body and the camera.',coral)
    photo(frame,98,369,1017,572,{r:14,edge:true})
    pointer(121,435,'⅛ SPEED',coral)
    chart(ctx)
  }else if(key==='engine'){
    heading(t,'05    /    THE AIR-COOLED FLAT-FOUR','What makes the engine note change?','Eight loops follow the revs. Engine load changes the mix. Listen for four of them.',coral)
    soundbank(ctx)
  }else if(key==='concert'){
    const [hand,tach]=await Promise.all([shot('hand',i),shot('tach',i)])
    topic('05    /    REAL TIME',t,coral)
    intro(t,()=>text('Listen for the two shifts',95,197,85,white,740))
    photo(hand,99,260,845,475,{r:12,edge:true})
    photo(tach,976,260,845,475,{r:12,edge:true})
    envelope(ctx)
  }else if(key==='stack'){
    await stack(ctx)
  }else if(['cockpit','chase','drone'].includes(key)){
    const [take,offset,view,place]={
      cockpit:['valley',0,'Cockpit','Tasman Valley'],
      chase:['mist',30,'Chase','Lake Pūkaki'],
      drone:['lake',30,'Drone','Lake Pūkaki']
    }[key]
    photo(await shot(take,i+offset))
    alpha(smooth(.47,1.21,t)*smooth(4.8,3.72,t),()=>{
      shade('bottom',.31,.76)
      rule(101,884,101,1006,mint,5)
      label(place.toUpperCase(),136,916,mint)
      text(view,132,1001,65,white,690)
    })
  }else if(key==='end'){
    photo(await shot('coast',i))
    const fade=smooth(.83,4.6,t)
    alpha(fade*.78,()=>rect(0,0,W,H,'#080e20'))
    alpha(smooth(7.75,9.98,t)*.85,()=>rect(0,0,W,H,'#0a1024'))
    intro(t,()=>g.drawImage(mark,889,222,142,142),2.39,15)
    intro(t,()=>text('Endless Road',960,555,142,white,760,{align:'center'}),2.57)
    intro(t,()=>{
      rule(820,637,1100,637,mint,4)
      text('A fan-made, non-commercial tribute.',960,744,49,soft,510,{align:'center'})
      text('No affiliation with Porsche AG.',960,811,49,soft,510,{align:'center'})
    },3.05)
  }else throw Error('Unexpected driving scene '+key)
}
