import {W,H,clamp,smooth,number,rad,white,soft,mute,ink,line,mint,gold,sky,coral} from './graphics.js'

// Orthographic diagram of the 2,145 heights at the tip of the opening
// peak. Use exactly the loader's ridge bits, even on the back slope.
function relief({g,t,f,u,alpha,label,disc}){
  const {verts,rows}=f.patch
  const lift=smooth(1.2,5.65,t),a=rad(26+40*u),b=rad(54-32*lift)
  const view=verts.map(([X,Y,Z])=>{
    const x=X+112.5,z=Z+11306.25,y=(Y-2676.9375)*lift
    const h=x*Math.cos(a)-z*Math.sin(a),w=x*Math.sin(a)+z*Math.cos(a)
    return [1374+1.24*h,645+(w*Math.sin(b)-y*Math.cos(b))*1.24,w*Math.cos(b)+y*Math.sin(b),Y]
  })
  const triangles=[]
  function tri(a,b,c){
    const p=view[a],q=view[b],r=view[c]
    triangles.push([p,q,r,p[2]+q[2]+r[2]])
  }
  for(let v=0;v<64;v++)for(let u=0;u<32;u++){
    const i=v*33+u,d=(rows[v]>>>u)&1
    tri(i,i+1,d?i+34:i+33)
    tri(i+33,d?i:i+1,i+34)
  }
  triangles.sort((a,b)=>a[3]-b[3])
  const strength=smooth(.4,2,t)
  alpha(strength,()=>{
    g.lineWidth=1.1;g.lineJoin='round'
    for(const [p,q,r] of triangles){
      const val=clamp(((p[3]+q[3]+r[3])/3-2450)/457)
      const edge=clamp(Math.abs(q[3]-r[3])*.05)
      const light=lift*(val*.86+.14*edge)
      g.fillStyle='rgb('+Math.round(12+28*light)+','+Math.round(33+108*light)+','+Math.round(54+106*light)+')'
      g.strokeStyle='rgba(135,248,227,'+(.33+.43*light)+')'
      g.beginPath();g.moveTo(p[0],p[1]);g.lineTo(q[0],q[1]);g.lineTo(r[0],r[1])
      g.closePath();g.fill();g.stroke()
    }
  })
  alpha(1-strength,()=>{for(const [x,y] of view)disc(x,y,1.65,mint)})
}
function profile({g,alpha,rect,path,disc,text,label,rule,f,t}){
  const scale=1.43
  const x=offset=>960+offset*220
  const y=mm=>778-(mm-64)*scale
  const p=f.ribbon.map(([z,h])=>[x(z),y(h)])
  const q=smooth(1.5,6.8,t)
  path([...p,[p.at(-1)[0],957],[p[0][0],957]],'#72eed111',0,[],true)
  path(p,white,4)
  for(const [a,b] of p)disc(a,b,5.6,mint)
  const delta=x(3.25*q),z=y(64-39*q)
  rule(x(0),y(64),delta,y(64),soft,2,[7,7])
  rule(x(0),y(64),delta,z,mint,6)
  rule(delta,y(64),delta,z,gold,4)
  disc(delta,z,9,gold)
  rule(x(0),741,x(3.25),741,mute,1.7)
  for(const p of [0,3.25])rule(x(p),732,x(p),750,white,2)
  rect(1225,711,185,52,ink,6)
  text('3.25 m',1318,751,38,white,610,{align:'center'})
  text('1.2% fall',x(-1.63),754,41,mint,660,{align:'center'})
  alpha(smooth(2.3,4.3,t),()=>{
    text(Math.round(39*q)+' mm',delta-22,z+70,46,gold,660,{align:'right'})
  })
  label('HEIGHT EXAGGERATED',101,1005,mute)
}
export async function landscape(ctx){
  const {g,f,t,i,u,key,plate,shot,photo,heading,label,mono,text,lines,rect,rule,path,disc,alpha,intro,shade,pin,note,local,clip,pointer,slider,topic}=ctx
  if(key==='linz'){
    photo(await shot('ice',i))
    shade('bottom',.59,.98)
    topic('01    /    THE SOUTHERN ALPS',t,mint,100,704)
    intro(t,()=>text('The skyline starts with a laser survey',94,810,82,white,735))
    intro(t,()=>lines('New Zealand’s LINZ survey gives heights on a 1 m grid.\nWe resample and reshape them around the road.',99,892,44,soft,500,58),.47)
  }else if(key==='grid'){
    heading(t,'01    /    ELEVATION','One patch of the peak','Each stored height lifts a point in the mesh.')
    const peak=await plate('hero')
    const x=99,y=360,w=835,h=437
    const cx=1144,cy=164,scale=1.53
    clip(x,y,w,h,14,()=>g.drawImage(peak,x+w/2-cx*scale,y+h/2-cy*scale,1920*scale,1080*scale))
    rect(x,y,w,h,'#b8e5ff4d',14,2)
    const left=x+w/2-19*scale,top=y+h/2-39*scale
    const right=left+35*scale,base=top+62*scale
    rect(left,top,right-left,base-top,mint+'27')
    rect(left,top,right-left,base-top,mint,2,3)
    alpha(smooth(1,2,t),()=>{
      path([[right,top],[x+w,401],[1056,401]],mint,2.2,[8,8])
      path([[right,base],[x+w,745],[1056,745]],mint,2.2,[8,8])
    })
    intro(t,()=>{
      label('GAME ELEVATION GRID',100,876,mint)
      text('33 × 65 = 2,145 heights',96,959,63,white,700)
    },.62)
    relief(ctx)
  }else if(key==='ridge'){
    heading(t,'01    /    TRIANGLES','Which corners should meet?','Within this cell, the game joins the pair closest in height.')
    const p=[[295,443],[822,443],[295,840],[822,840]]
    const [A,B,C,D]=f.patch.corners,win=smooth(5.4,6.16,t)
    const test=smooth(1.5,3,t),choose=smooth(4.7,6.34,t)
    alpha(.3+.7*win,()=>{
      path([p[0],p[1],p[3]],'#72eed121',0,[],true)
      path([p[0],p[2],p[3]],'#82c5ff15',0,[],true)
    })
    path([p[0],p[1],p[3],p[2]],'#97abc9',3,[],false,true)
    alpha(1-win*.74,()=>rule(822,443,822-527*test,443+397*test,gold,5,[13,11]))
    rule(295,443,295+527*choose,443+397*choose,mint,7)
    for(const [j,[x,y]] of p.entries()){
      const c=[0,3].includes(j)?mint:gold
      disc(x,y,18,ink);disc(x,y,14,c)
      mono(number(f.patch.corners[j],2)+' m',x,y+(j<2?-43:81),39,c,{align:'center'})
    }
    label('MODEL HEIGHTS',558,995,mute,{align:'center'})
    rule(1035,370,1035,951,line,2)
    intro(t,()=>{
      label('FIRST DIAGONAL',1122,423,gold)
      mono(number(C,2)+' − '+number(B,2),1120,496,44,soft)
      text(number(C-B,2)+' m',1117,591,73,gold,730)
    },1.6)
    intro(t,()=>{
      label('CHOSEN DIAGONAL',1122,735,mint)
      mono(number(A,2)+' − '+number(D,2),1120,808,44,soft)
      text(number(A-D,2)+' m',1117,903,73,mint,730)
    },5.1)
  }else if(key==='route'){
    const img=await shot('survey',i)
    photo(img,0,0,W,679,{cy:.592})
    shade('left',.72,.88)
    rect(0,677,W,403,'#0b1223f7')
    topic('01    /    ROAD PLACEMENT',t)
    intro(t,()=>lines('A route of\nits own',94,222,101,white,750,102))
    intro(t,()=>lines('The drive links distant places.\nA fictional centreline sets\nthe bends and climbs.',99,423,45,soft,510,57),.55)
    const a=132,b=1778,d=b-a
    const pt=f.profile.map(([x],j)=>[a+d*j/(f.profile.length-1),848-.031*x])
    path(pt,line,5)
    const q=smooth(.6,8.1,t)
    clip(a-10,695,d*q+12,230,0,()=>path(pt,mint,5))
    for(const [j,c] of f.chapters.entries()){
      const [x,y]=pt[c.start/30]
      const z=j<2||j===4?923:725
      rule(x,y,x,z+(z>y?-41:15),mute,2)
      disc(x,y,10,ink);disc(x,y,7,x<=a+q*d?mint:mute)
      text(c.name,j===0?88:j===1?x+18:x,z,34,white,610,{align:j?'center':'left'})
    }
    pin(...pt[Math.round(q*(pt.length-1))],mint,t*.8,8)
    mono('32.4 km',1750,932,35,mint,{align:'right'})
    label('PLAN VIEW    /    LATERAL SCALE COMPRESSED',100,1011,mute,{track:1.7})
  }else if(key==='street'){
    photo(await shot('road',i),0,0,W,650,{cy:.52})
    shade('top',.41,.92)
    topic('01    /    ROAD PROFILE',t)
    intro(t,()=>text('The tyres follow the road’s crown',94,199,82,white,745))
    intro(t,()=>text('The wheel positions and the road mesh use the same height profile.',98,267,43,soft,510),.47)
    rect(0,646,W,434,'#0b1021fa')
    profile(ctx)
  }else if(key==='chip'){
    heading(t,'01    /    CHIP SEAL','Where does the grit come from?','Two slopes tell the shader how each stone catches the light.')
    const tiles=await Promise.all(['packed','red','green','blue'].map(plate))
    const names=['Packed RGB','Brightness','X slope','Y slope']
    const colours=[white,coral,mint,sky]
    for(const [j,img] of tiles.entries()){
      const x=100+442*j
      intro(t,()=>{
        photo(img,x,374,394,394,{r:10,edge:true,zoom:1+.17*u})
        const c=colours[j]
        if(j){
          rect(x,809,58,57,c,8)
          mono(['','R','G','B'][j],x+29,851,37,ink,{align:'center'})
        }else{
          disc(x+30,825,17,coral);disc(x+16,848,17,mint);disc(x+44,848,17,sky)
        }
        text(names[j],x+79,851,41,c,620)
      },.66+j*.37,36)
    }
    alpha(smooth(2,3.12,t),()=>mono('seal.webp    /    2,048 × 2,048 px    /    matching crops',100,971,32,soft))
  }else if(key==='haze'){
    const q=smooth(2.5,8.5,t)
    const amt=Math.round(100*q)
    photo(await shot('veil',amt))
    shade('top',.42,.95);shade('bottom',.28,.65)
    heading(t,'02    /    AERIAL PERSPECTIVE','Why do the far ridges look blue?','Light scattered along the view ray softens distant rock.',gold)
    intro(t,()=>slider('Mountain haze',amt/100,gold),.51)
  }else if(key==='compare'){
    const old=f.before.find(x=>x.s===29680),now=f.current.find(x=>x.s===old.s)
    const [a,b]=await Promise.all([plate('before'+old.s),plate('current'+old.s)])
    heading(t,'02    /    THE SOLAR DISC','Can sunlight leak through rock?','The old haze let the sun show through. Now the ridge blocks it even in mist.',gold)
    const scale=2.23+.46*u
    for(let j=0;j<2;j++){
      const s=j?now:old,src=j?b:a,c=j?mint:gold
      const x=99+j*882,y=362,w=840,h=456
      clip(x,y,w,h,13,()=>g.drawImage(src,x+w*.5-s.x*scale,y+h*.52-s.y*scale,W*scale,H*scale))
      rect(x,y,w,h,'#dbefff70',13,1.5)
      pointer(x+21,y+63,j?'CURRENT':'BEFORE THE FIX',c)
      const X=x+w*.5,Y=y+h*.52
      alpha(smooth(1.18,2.15,t),()=>{
        disc(X,Y,47,ink+'88',6);disc(X,Y,47,c,3)
        rule(X,Y+47,X,Y+104,ink+'d2',5);rule(X,Y+47,X,Y+104,c,2.5)
        rect(X-115,Y+102,230,62,'#080f21ee',6)
        mono(number(s.peak,2),X,Y+146,40,c,{align:'center'})
      })
    }
    text('Peak red in the HDR buffer',99,909,42,white,635)
    text('32 × 24 pixels around the sun’s projected centre',99,979,38,soft,475)
  }else if(key==='sightline'){
    const {pose,measured,nearest,tan,sections}=f.section
    const pic=await plate('current29680')
    heading(t,'02    /    ONE PIXEL','What lies between us and the sun?','The shader adds mist to the ridge’s colour while keeping the rock opaque.',gold)
    const toScreen=(x,y)=>[185+x*.292,833-y*.536]
    const ray=x=>toScreen(x,x*tan)
    const end=5460,hit=ray(nearest.t)
    const terrain=sections.filter(([a])=>a[0]<end).map(([p])=>toScreen(...p))
    const shade=g.createLinearGradient(0,463,0,929)
    shade.addColorStop(0,'#456591');shade.addColorStop(1,'#142946')
    path([...terrain,[terrain.at(-1)[0],924],[terrain[0][0],924]],shade,1,[],true)
    path(terrain,sky,4)
    const [X,Y]=ray(end),[x,y]=ray(0)
    rule(x,y,X,Y,gold+'87',2.5,[9,12])
    const progress=smooth(1.4,5.55,t)
    const curr=ray(nearest.t*progress)
    rule(x,y,...curr,gold,5)
    disc(...curr,7,gold)
    alpha(.25+.13*Math.sin(t*2),()=>disc(X,Y,43,gold))
    disc(X,Y,26,gold)
    label('SUN',X-53,Y-44,gold)
    local(()=>{
      g.translate(x,y)
      g.rotate(Math.atan2(Y-y,X-x))
      rect(-63,-24,47,48,white,8)
      path([[-22,-10],[0,-23],[0,23],[-22,10]],white,0,[],true)
      disc(-40,0,10,ink)
    })
    label('CAMERA',101,761,white)
    const {x:cx,y:cy}=pose
    clip(99,346,523,302,12,()=>g.drawImage(pic,360-cx*.752,497-cy*.752,W*.752,H*.752))
    rect(99,346,523,302,'#f1fbff99',12,2)
    pointer(115,405,'CAMERA VIEW',gold)
    disc(360,497,29,ink+'c9',7);disc(360,497,29,gold,3)
    note({x:hit[0],y:hit[1],X:1126,Y:413,title:'FIRST RIDGE HIT',value:number(measured/1000,2)+' km',w:385,c:gold,t:t-5.22,side:-1})
    label('MOUNTAIN MESH    /    HEIGHT EXAGGERATED',100,1007,mute)
  }else if(key==='sun'){
    const {x,y,peak}=f.sun[i].sun
    photo(await shot('sun',i))
    shade('right',.55,1)
    topic('02    /    LINE OF SIGHT',t,gold,1108,138)
    intro(t,()=>lines('Watch the sun\nclear the ridge',1101,257,86,white,745,94))
    intro(t,()=>lines('As the road turns, the\nridge hides less of the\ndisc and its halo.',1108,452,46,soft,490,59),.37)
    const r=42
    alpha(smooth(.12,.67,t)*smooth(11.5,9.6,t),()=>{
      for(let j=0;j<4;j++){
        const a=j*Math.PI/2
        disc(x,y,r,'#0e162dda',6,a+.3,a+1.27)
        disc(x,y,r,gold,3,a+.3,a+1.27)
      }
      rect(1099,736,607,178,'#0b1124ed',13)
      label('PEAK RED    /    LINEAR HDR',1131,792,gold)
      mono(number(peak,2),1127,875,65,white)
      const bars=f.sun.slice(0,i+1).map((o,j)=>[1371+j*301/359,866-o.sun.peak*.58])
      path(bars,gold,3)
      disc(...bars.at(-1),5,gold)
    })
  }else throw Error('Unexpected landscape scene '+key)
}
