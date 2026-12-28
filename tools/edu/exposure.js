import {W,H,smooth,rad,number,ink,white,soft,mute,line,mint,gold,lilac} from './graphics.js'

function samples(ctx,n){
  const {f,g,disc,rule,rect,text,label,mono,alpha,t}=ctx
  const x=110,y=405,size=416
  label('ONE PIXEL',x,365,lilac)
  rect(x,y,size,size,'#1a2340',8)
  for(let i=1;i<4;i++){
    const s=i*size/4
    rule(x+s,y,x+s,y+size,line,1.5,[7,6])
    rule(x,y+s,x+size,y+s,line,1.5,[7,6])
  }
  rect(x,y,size,size,'#d1e2fa8c',8,2)
  const points=f.offset.slice(0,n).map(([u,v])=>[x+size*(u+.5),y+size*(v+.5)])
  for(const [j,p] of points.entries()){
    disc(...p,13,ink)
    disc(...p,9.5,j===0?gold:lilac)
  }
  const hilite=points[Math.floor(t*3.3)%n]
  disc(...hilite,18,white,2)
  mono(n+' / 16',x,899,44,lilac)
  text('positions',x+211,899,42,soft,540)
}

function arc(ctx){
  const {f,t,disc,rule,mono,text,label,alpha,path,pin}=ctx
  const {degrees,checks}=f.wheel
  const x=382,y=743,r=205
  const extent=rad(degrees),a=-Math.PI*.5-extent/2
  const q=smooth(.94,4.03,t)
  const point=(p,radius=r)=>[x+radius*Math.cos(a+extent*p),y+radius*Math.sin(a+extent*p)]
  disc(x,y,r,line,3)
  for(let j=0;j<5;j++){
    const b=a+extent*.5+j*2*Math.PI/5
    rule(x+Math.cos(b)*44,y+Math.sin(b)*44,x+Math.cos(b)*162,y+Math.sin(b)*162,line,14)
  }
  disc(x,y,165,line,5);disc(x,y,42,line,4);disc(x,y,12,mute)
  const edge=point(q)
  for(const p of [0,q])rule(x,y,...point(p),lilac,2.5)
  const coords=[point(0),...[...Array(48)].map((_,j)=>point(q*(j+1)/48))]
  path(coords,lilac,4)
  for(let j=0;j<checks;j++){
    const v=(j+.5)/checks
    if(v>q)break
    disc(...point(v,181),3.1,mint)
  }
  pin(...edge,lilac,t*.61,7)
  alpha(smooth(1.18,1.9,t),()=>{
    const y0=y+74
    text(number(degrees*q,1)+'°',x,y0,57,white,710,{align:'center'})
  })
}
export async function exposure(ctx){
  const {f,i,g,t,u,key,shot,plate,model,photo,clip,rect,rule,disc,path,text,label,mono,lines,heading,intro,alpha,topic,shade,pointer,wipe}=ctx
  if(key==='forest'){
    const [forest,mask]=await Promise.all([shot('pines',i),plate('needles')])
    photo(forest,0,0,W,H,{cx:.36,zoom:1.16})
    shade('left',.65,1)
    topic('04    /    FOLIAGE',t,lilac)
    intro(t,()=>lines('A branch full\nof needles',94,225,86,white,740,95))
    intro(t,()=>lines('Each bough uses two curved\nsurfaces. A mask cuts gaps\nbetween the needles.',98,425,45,white,500,58),.45)
    intro(t,()=>{
      photo(mask,100,649,334,334,{r:11,edge:true})
      label('ALPHA MASK',470,743,lilac)
      lines('White stays.\nBlack drops out.',470,818,42,white,620,56)
    },1.28,24)
  }else if(key==='tree'){
    const m=await model()
    heading(t,'04    /    LEVEL OF DETAIL','How much tree does a pixel need?','When the branches look small on screen, the game uses fewer triangles.',lilac)
    rule(960,359,960,966,line,2)
    for(let j=0;j<2;j++){
      const name=j?'far':'near',x=j?1403:492,w=1160
      const img=m.project(name,rad(-22+78*u),rad(3),1.917,{gain:.95})
      g.drawImage(img,x-w/2,321,w,w*9/16)
      const l=j?1031:99,c=j?gold:mint
      intro(t,()=>{
        label(j?'FAR':'NEAR',l,415,c)
        text(number(m[name]),l-3,511,76,white,713)
        text('triangles',l,575,43,soft,540)
      },j*1.09+.45)
    }
    label('SAME TREE    /    SHOWN AT EQUAL SIZE',959,1021,lilac,{align:'center'})
  }else if(key==='samples'){
    const n=t<1.65?1:t<2.78?2:t<3.95?4:t<5.42?8:16
    const [a,b]=await Promise.all([plate('crown1'),plate('crown'+n)])
    heading(t,'04    /    ANTI-ALIASING ON PAUSE','One pixel, sixteen looks','On High, the paused camera shifts by fractions of a pixel and averages the light.',lilac)
    samples(ctx,n)
    for(let j=0;j<2;j++){
      const x=623+614*j,y=404,w=576,h=420
      label(j?'ACCUMULATED':'FIRST LOOK',x,y-39,j?lilac:gold)
      clip(x,y,w,h,8,()=>{
        g.imageSmoothingEnabled=false
        g.drawImage(j?b:a,998,478,w/6,h/6,x,y,w,h)
      })
      rect(x,y,w,h,'#f3faff6a',9,2)
      const count=j?n:1
      text(count+(count===1?' sample':' samples'),x,899,47,white,640)
    }
    label('MATCHED CROPS    /    6× MAGNIFICATION',102,1008,mute)
  }else if(key==='history'){
    const imgs=await Promise.all([shot('single',i),shot('temporal',i)])
    heading(t,'04    /    TEMPORAL ANTI-ALIASING','What changes in motion?','Motion tells each pixel where to look in the previous frame.',lilac)
    for(let j=0;j<2;j++){
      const x=98+883*j,y=354,w=840,h=492
      clip(x,y,w,h,13,()=>{
        g.imageSmoothingEnabled=false
        g.drawImage(imgs[j],1042-w/8,512-h/8,w/4,h/4,x,y,w,h)
      })
      rect(x,y,w,h,'#edf7ff66',13,2)
      pointer(x+22,y+63,j?'HISTORY ON':'HISTORY OFF',j?lilac:gold)
      const a=x+w-85,b=y+h-47
      rect(a-40,b-40,105,64,'#080f20dc',7)
      mono('4×',a+14,b+6,36,white,{align:'center'})
    }
    intro(t,()=>{
      text('The game checks depth and nearby colours before reusing that sample.',98,957,44,soft,530,{max:1630})
    },1.67)
  }else if(key==='spin'){
    photo(await shot('side',i))
    shade('top',.33,.95);shade('bottom',.31,.98)
    topic('04    /    SHUTTER TIME',t,lilac)
    intro(t,()=>text('How far does a spoke turn?',94,195,82,white,735))
    const q=smooth(5.0,5.57,t)
    alpha(1-q,()=>intro(t,()=>{
      label('ROAD SPEED',100,909,lilac)
      label('EXPOSURE',645,909,lilac)
      label('DISTANCE TRAVELLED',1201,909,lilac)
      mono('18 m/s',98,995,68)
      mono('×',487,995,68,lilac)
      mono('1/48 s',643,995,68)
      mono('=',1044,995,68,lilac)
      mono(number(f.wheel.distance,3)+' m',1198,995,68)
    },.49))
    alpha(q,()=>{
      label('DISTANCE',100,909,lilac)
      label('ROLLING RADIUS',645,909,lilac)
      label('WHEEL ROTATION',1201,909,lilac)
      mono('0.375 m',98,995,65)
      mono('÷',487,995,68,lilac)
      mono(number(f.wheel.rollingRadius,3)+' m',643,995,65)
      mono('≈',1044,995,68,lilac)
      mono('1.194 rad',1170,995,52)
      mono('≈ '+number(f.wheel.degrees,1)+'°',1500,995,50,lilac)
    })
  }else if(key==='wheel'){
    const [a,b]=await Promise.all([plate('wheel0'),plate('wheel1')])
    const q=smooth(3.51,6.75,t)
    wipe(a,b,q,lilac,true,{x:765,y:0,w:1155,h:H,o:{cx:.498}})
    rule(765,0,765,H,line,3)
    topic('04    /    WHEEL BLUR',t,lilac)
    intro(t,()=>lines('Follow the arc',94,217,80,white,745,85,{max:630}))
    intro(t,()=>lines('At this speed the shader\nchecks 32 points along\nthe turn of the wheel.',99,315,45,soft,500,57),.39)
    arc(ctx)
    alpha(1-smooth(3.25,3.69,t),()=>pointer(819,114,'SHUTTER OFF',gold))
    alpha(smooth(4.9,5.37,t),()=>pointer(819,114,'1/48 s EXPOSURE',lilac))
  }else throw Error('Unexpected exposure scene '+key)
}
