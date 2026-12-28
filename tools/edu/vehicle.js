import {W,H,smooth,number,rad,white,soft,mute,ink,line,sky} from './graphics.js'

function weight(angle){
  return .079+.83*(1-Math.cos(rad(angle)))**5
}
function fresnel(ctx){
  const {t,alpha,rule,text,mono,disc,label,path}=ctx
  const a=90*smooth(1.15,8.04,t)
  const x=n=>113+n*6.55,y=w=>852-350*w
  const chart=Array.from({length:91},(_,j)=>[x(j),y(weight(j))])
  rule(113,854,730,854,mute,2)
  rule(113,503,113,854,mute,2)
  path(chart,line,6)
  path([...chart.slice(0,Math.ceil(a)),[x(a),y(weight(a))]],sky,6)
  const w=weight(a)
  rule(x(a),y(w),x(a),854,sky,2,[6,7])
  disc(x(a),y(w),13,ink);disc(x(a),y(w),9,sky)
  mono('0°',110,907,34,soft)
  mono('90°',710,907,34,soft,{align:'right'})
  label('FACE ON',111,967,mute)
  label('GRAZING',709,967,mute,{align:'right'})
  alpha(smooth(.5,1,t),()=>{
    label('REFLECTION WEIGHT',151,565,sky)
    mono(number(w,3),147,650,70,white)
    mono(number(a,1)+'°',407,648,47,sky)
  })
}

export async function vehicle(ctx){
  const {g,t,u,i,key,f,model,shot,plate,rect,rule,path,disc,text,mono,lines,label,alpha,local,shade,photo,clip,intro,topic,heading,pointer,slider}=ctx
  if(key==='shell'){
    const m=await model()
    const q=smooth(0,6.45,t),clay=smooth(3.25,6.02,t)
    const span=6.17-.64*q
    const car=m.project('car',rad(46*(1-q)),rad(11*(1-q)),span,{clay,gain:.68})
    g.drawImage(car,0,23)
    heading(t,'03    /    THE CAR MODEL','1969 Porsche 912 Targa',number(f.tris)+' triangles in the base model.',sky)
    const base=960-.07*W/span,a=base-1.134*W/span,b=base+1.134*W/span,h=563+.34*W/span
    alpha(smooth(6.33,7.3,t),()=>{
      for(const x of [a,b]){
        rule(x,h,x,956,ink,6)
        rule(x,h,x,956,sky,2.4)
        disc(x,h,12,ink);disc(x,h,7,sky)
      }
      rule(a,929,b,929,sky,3)
      for(const x of [a,b])rule(x,918,x,940,sky,5)
      rect(base-282,882,564,89,ink,12)
      text('Wheelbase',base-249,943,43,soft,570)
      mono('2,268 mm',base+249,943,47,sky,{align:'right'})
    })
    alpha(1-smooth(5.0,6.1,t),()=>pointer(99,979,'MESH STUDY',sky))
  }else if(key==='front'){
    photo(await shot('front',i))
    shade('top',.35,.98);shade('bottom',.29,.96)
    topic('03    /    MATERIALS',t,sky,99,96)
    intro(t,()=>text('How smooth is the surface?',94,187,81,white,745))
    intro(t,()=>{
      label('BASE ROUGHNESS',100,910,sky)
      text('Paint',98,989,52,white,660);mono('0.305',260,989,53,sky)
      rule(470,938,470,995,soft,2)
      text('Chrome',533,989,52,white,660);mono('0.117',772,989,53,sky)
    },.4)
    intro(t,()=>lines('Lower roughness gives a\nsharper highlight.',1105,930,45,white,560,56),2.35)
  }else if(key==='cube'){
    const faces=await Promise.all(Array.from({length:6},(_,i)=>plate('cube'+i)))
    topic('03    /    REFLECTIONS',t,sky)
    intro(t,()=>lines('Six views from\none point',93,258,84,white,740,91,{max:650}))
    intro(t,()=>lines('The car hides while a\ncamera looks out in all\nsix directions.',98,476,48,soft,480,61),.38)
    intro(t,()=>lines('Together the images\nform a cube around\nthe car.',98,706,48,soft,480,61),2.23)
    intro(t,()=>{
      rule(100,907,630,907,line,2)
      mono('512 × 512 px per face',98,977,37,sky)
    },3.7)
    const directions=['−X','+X','+Y','−Y','+Z','−Z']
    for(const [j,img] of faces.entries()){
      const x=751+j%3*364,y=160+Math.floor(j/3)*385
      intro(t,()=>{
        photo(img,x,y,338,338,{r:11,edge:true})
        const q=smooth(.6+j*.62,1.23+j*.62,t)*smooth(2.62+j*.62,2.05+j*.62,t)
        alpha(.14+.86*q,()=>rect(x,y,338,338,sky,11,3.5))
        rect(x+17,y+250,89,66,'#090f22e8',8)
        mono(directions[j],x+61,y+297,38,white,{align:'center'})
      },.18+j*.3,27)
    }
    label('REFLECTION PROBE    /    DESKTOP HIGH',751,108,sky)
  }else if(key==='coat'){
    const amt=Math.round(100*smooth(2.15,7.69,t))
    photo(await shot('finish',amt))
    // Leave the reflection at the right edge clear of the headline.
    local(()=>{
      g.scale(1,.43)
      const grad=g.createRadialGradient(467,0,135,467,0,1270)
      grad.addColorStop(0,'#080f21f8')
      grad.addColorStop(.57,'#080f21b9')
      grad.addColorStop(1,'#080f2100')
      g.fillStyle=grad;g.fillRect(0,0,W,H/.43)
    })
    shade('bottom',.36,.78)
    heading(t,'03    /    CLEAR COAT','Watch the sky slide into place','The paint, glass and chrome all sample that cube.',sky)
    intro(t,()=>slider('Reflections and clear coat',amt/100,sky,{w:906}),.67)
  }else if(key==='angle'){
    photo(await shot('glint',i),805,0,W-805,H,{cx:.661})
    rect(805,0,2,H,line)
    topic('03    /    FRESNEL EFFECT',t,sky)
    intro(t,()=>lines('Why does the\nedge shine?',95,214,87,white,746,92))
    intro(t,()=>lines('Look along the paint and its\nreflection gets stronger.',100,387,43,soft,520,54),.37)
    alpha(smooth(.13,.83,t),()=>fresnel(ctx))
  }else if(key==='mirror'){
    const [cab,rear,wing]=await Promise.all([shot('cabin',i),shot('cabin',i,'-rear'),shot('cabin',i,'-wing')])
    heading(t,'03    /    MIRRORS','What’s behind the driver?','Each mirror gets a separate camera view of the road behind.',sky)
    const x=96,y=370,w=1040,h=w*9/16
    photo(cab,x,y,w,h,{r:15,edge:true})
    const a=1210
    intro(t,()=>{
      label('REAR-VIEW MIRROR',a,404,sky)
      photo(rear,a,444,609,167,{r:8,edge:true})
      mono(rear.width+' × '+rear.height+' px',a,667,36,soft)
    },.83)
    intro(t,()=>{
      photo(wing,a,731,224,224,{r:9,edge:true})
      label('WING MIRROR',1479,819,sky)
      mono(wing.width+' × '+wing.height+' px',1477,884,35,soft)
    },2.17)
    const points=[[.79,.214],[.194,.545]]
    for(const [j,[u,v]] of points.entries()){
      const X=x+w*u,Y=y+h*v
      const p=j?[[X,Y+54],[X,989],[1176,989],[1176,844],[a,844]]:
        [[X+124,Y],[1176,Y],[1176,528],[a,528]]
      alpha(smooth(.85+j*1.32,1.73+j*1.32,t),()=>{
        rect(X-(j?54:124),Y-(j?54:46),j?108:248,j?108:92,ink+'a2',j?54:15,7)
        rect(X-(j?54:124),Y-(j?54:46),j?108:248,j?108:92,sky,j?54:15,3)
        path(p,ink+'ba',7);path(p,sky,3)
        disc(...p.at(-1),6,sky)
      })
    }
  }else if(key==='dials'){
    const [tach,faces]=await Promise.all([shot('tach',i),plate('faces')])
    topic('03    /    INSTRUMENTS',t,sky)
    intro(t,()=>text('What moves under the glass?',94,191,80,white,745))
    photo(tach,0,607,1145,473,{cx:.407,cy:.427})
    intro(t,()=>{
      label('PRINTED DIALS AND DIGITS',99,285,sky)
      mono('3,072 × 512 px',1813,285,34,soft,{align:'right'})
      g.drawImage(faces,100,309,1716,286)
    },.41)
    alpha(smooth(1.01,1.87,t),()=>{
      rect(0,606,W,2,sky)
      lines('Seven needles\npivot separately\nunder curved glass.',1218,747,54,white,650,68,{max:640})
    })
  }else throw Error('Unexpected car scene '+key)
}
