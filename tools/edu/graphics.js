export const W=1920,H=1080
export const white='#f8f9ff',soft='#c8d1e4',mute='#a1aec8',ink='#0a0f20',line='#3b4763'
export const mint='#72eed1',sky='#82c5ff',gold='#ffd186',lilac='#c2a9ff',coral='#ff9783'
export const clamp=x=>Math.max(0,Math.min(1,x))
const mix=(a,b,t)=>a+(b-a)*t
export const ease=x=>clamp(x)**2*(3-2*clamp(x))
export const smooth=(a,b,t)=>ease((t-a)/(b-a))
export const number=(x,n=0)=>x.toLocaleString('en-NZ',{minimumFractionDigits:n,maximumFractionDigits:n})
export const rad=a=>a*Math.PI/180
export function canvas(w=W,h=H){
  const el=document.createElement('canvas')
  el.width=w;el.height=h
  const g=el.getContext('2d',{willReadFrequently:true,alpha:false})
  g.imageSmoothingQuality='high'
  return g
}
export function field(){
  const g=canvas()
  g.fillStyle='#0b1124';g.fillRect(0,0,W,H)
  for(const [x,y,r,c] of [[1680,50,1640,'#261f43'],[80,1120,1320,'#0b2935']]){
    const q=g.createRadialGradient(x,y,0,x,y,r)
    q.addColorStop(0,c);q.addColorStop(1,c+'00')
    g.fillStyle=q;g.fillRect(0,0,W,H)
  }
  g.strokeStyle='#c4bef11a';g.lineWidth=.8
  g.beginPath()
  for(let x=-48;x<W;x+=84){g.moveTo(x+.5,0);g.lineTo(x+.5,H)}
  for(let y=-48;y<H;y+=84){g.moveTo(0,y+.5);g.lineTo(W,y+.5)}
  g.stroke()
  return g.canvas
}
const sans='system-ui, "Helvetica Neue", sans-serif'
const fixed='"Menlo", monospace'
export function artist(g,entrance=0){
  function local(fn){g.save();fn();g.restore()}
  function alpha(value,fn){
    if(value>0)local(()=>{g.globalAlpha*=clamp(value);fn()})
  }
  function intro(t,fn,delay=.18,lift=19){
    // Let the previous line leave before another title occupies its space.
    const start=Math.max(entrance,delay)
    const a=smooth(start,Math.max(delay+.61,start+.48),t)
    alpha(a,()=>{g.translate(0,(1-a)*lift);fn()})
  }
  function rect(x,y,w,h,c,r=0,stroke=0){
    if(w<=0||h<=0)return
    g.beginPath();g.roundRect(x,y,w,h,r)
    if(stroke){g.strokeStyle=c;g.lineWidth=stroke;g.stroke()}
    else {g.fillStyle=c;g.fill()}
  }
  function path(points,c,w=2,dash=[],fill=false,closed=false){
    local(()=>{
      g.beginPath()
      for(const [x,y] of points)g.lineTo(x,y)
      if(closed)g.closePath()
      g.lineJoin=g.lineCap='round'
      g.setLineDash(dash)
      if(fill){g.fillStyle=c;g.fill()}
      else{g.strokeStyle=c;g.lineWidth=w;g.stroke()}
    })
  }
  function rule(x,y,X,Y,c,w=2,dash=[]){path([[x,y],[X,Y]],c,w,dash)}
  function disc(x,y,r,c,stroke=0,a=0,b=2*Math.PI){
    if(r<=0)return
    g.beginPath();g.arc(x,y,r,a,b)
    if(stroke){g.strokeStyle=c;g.lineWidth=stroke;g.stroke()}
    else {g.fillStyle=c;g.fill()}
  }
  function text(str,x,y,size=44,colour=white,weight=540,opts={}){
    if(typeof str!=='string'||![x,y,size].every(Number.isFinite)||/NaN|undefined/.test(str)){
      throw Error('Invalid type or position: '+JSON.stringify({str,x,y,size}))
    }
    const {face=sans,align='left',track=face===fixed?0:size>59?-size*.022:-size*.009,max}=opts
    g.textAlign=align;g.textBaseline='alphabetic';g.fillStyle=colour
    g.letterSpacing=track+'px'
    const font=()=>{g.font=weight+' '+size+'px '+face}
    font()
    let width=g.measureText(str).width
    if(max&&width>max){
      size=Math.floor(size*max/width)
      if(size<26)throw Error('Type too small: '+str+' at '+size)
      font()
      width=g.measureText(str).width
    }
    const left=align==='center'?x-width/2:align==='right'?x-width:x
    if(!Number.isFinite(left)||left<10||left+width>W-10||y>H-4)throw Error('Type outside frame: '+str+' '+left+' '+width+' '+y)
    g.fillText(str,x,y)
    return width
  }
  const mono=(s,x,y,size=33,c=white,o={})=>text(s,x,y,size,c,600,{face:fixed,track:-.5,...o})
  const label=(s,x,y,c=mint,o={})=>text(s,x,y,28,c,700,{track:2.3,...o})
  function lines(s,x,y,size,c=soft,weight=490,gap=size*1.25,o={}){
    for(const [i,row] of s.split('\n').entries())text(row,x,y+i*gap,size,c,weight,o)
  }
  function tint(x1,y1,x2,y2,stops){
    const q=g.createLinearGradient(x1,y1,x2,y2)
    for(const [a,c] of stops)q.addColorStop(a,c)
    g.fillStyle=q;g.fillRect(0,0,W,H)
  }
  const shade=(side='top',n=.5,amount=.9)=>{
    const horizontal=['left','right'].includes(side)
    const x=side==='right'?W:0,y=side==='bottom'?H:0
    const endX=horizontal?(side==='left'?W*n:W*(1-n)):x
    const endY=horizontal?y:side==='top'?H*n:H*(1-n)
    alpha(amount,()=>tint(x,y,endX,endY,[[0,'#080d1dfd'],[.45,'#090e20c9'],[.78,'#090e2056'],[1,'#090e2000']]))
  }
  function clip(x,y,w,h,r,fn){
    if(w<=0||h<=0)return
    local(()=>{g.beginPath();g.roundRect(x,y,w,h,r);g.clip();fn()})
  }
  // Source centre is normalised. Crops are editorial reframings only.
  function photo(img,x=0,y=0,w=W,h=H,{cx=.5,cy=.5,zoom=1,r=0,edge=false,nearest=false}={}){
    const scale=Math.max(w/img.width,h/img.height)*zoom
    const sw=w/scale,sh=h/scale
    const left=Math.max(0,Math.min(img.width-sw,cx*img.width-sw/2))
    const top=Math.max(0,Math.min(img.height-sh,cy*img.height-sh/2))
    const paint=()=>{g.imageSmoothingEnabled=!nearest;g.drawImage(img,left,top,sw,sh,x,y,w,h)}
    if(!r)local(paint)
    else clip(x,y,w,h,r,paint)
    if(edge)rect(x,y,w,h,'#d2e8ff38',r,2)
  }
  function topic(s,t,c=mint,x=98,y=97){
    intro(t,()=>{
      rule(x,y-10,x+56,y-10,c,4)
      label(s,x+76,y,c)
    },.09,0)
  }
  function heading(t,k,title,sub,c=mint){
    topic(k,t,c)
    intro(t,()=>text(title,95,199,86,white,745,{max:1725}))
    if(sub)intro(t,()=>lines(sub,98,271,43,soft,470,54,{max:1718}),.38)
  }
  function pin(x,y,c,t=1,r=11){
    disc(x,y,r+4,'#0b1226c0')
    disc(x,y,r,c)
    disc(x,y,r+8,c,2.4)
    const p=t%1
    alpha(1-p,()=>disc(x,y,r+8+p*25,c,3))
  }
  function note({x,y,X,Y,title,value,c=mint,side=1,t=1,w=370}){
    const q=smooth(.0,.73,t),mid=X-side*55
    if(!q)return
    alpha(q,()=>{
      const stem=[[x,y],[mix(x,mid,q),mix(y,Y,q)],[mix(x,X,q),mix(y,Y,q)]]
      path(stem,'#0a10239c',7);path(stem,c,3.1)
      pin(x,y,c,t*.53,9)
    })
    const a=side===1?X:X-w
    alpha(smooth(.35,.89,t),()=>{
      rect(a,Y-64,w,128,'#080f21f2',11)
      rect(a,Y-64,w,128,c+'77',11,1.8)
      label(title,a+24,Y-18,c,{track:1.8,max:w-42})
      text(value,a+22,Y+39,51,white,655,{max:w-40})
    })
  }
  function track(x,y,w,q,c=mint){
    rule(x,y,x+w,y,'#65728b',7)
    rule(x,y,x+q*w,y,c,8)
    disc(x+w*q,y,17,ink)
    disc(x+w*q,y,14,c)
    disc(x+w*q,y,6,ink)
  }
  function slider(title,q,c=mint,{x=99,y=899,w=850}={}){
    rect(x,y,w,122,'#0a1023ee',15)
    text(title,x+30,y+52,38,white,610)
    mono(Math.round(q*100)+'%',x+w-33,y+52,38,c,{align:'right'})
    track(x+35,y+88,w-70,q,c)
  }
  function pointer(x,y,s,c=mint){
    const width=textMeasure(s,29,670,1.7)+51
    rect(x,y-43,width,61,'#080e20ec',7)
    text(s,x+25,y,29,c,670,{track:1.7})
  }
  function textMeasure(s,size,weight=580,track=0){
    g.font=weight+' '+size+'px '+sans
    g.letterSpacing=track+'px'
    return g.measureText(s).width
  }
  function wipe(old,now,q,c,show=true,{x=0,y=0,w=W,h=H,o={}}={}){
    photo(old,x,y,w,h,o)
    clip(x,y,w*q,h,0,()=>photo(now,x,y,w,h,o))
    if(show&&q>.001&&q<.999){
      const X=x+w*q
      rule(X,y,X,y+h,ink+'bb',7)
      rule(X,y,X,y+h,c,3)
      disc(X,y+h*.52,21,ink)
      disc(X,y+h*.52,20,c,3)
      for(const dx of [-4,4])rule(X+dx,y+h*.52-7,X+dx,y+h*.52+7,c,2.5)
    }
  }
  return {g,local,alpha,intro,rect,path,rule,disc,text,mono,label,lines,tint,shade,clip,photo,topic,heading,pin,note,track,slider,pointer,wipe}
}
