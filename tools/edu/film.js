import {canvas,artist,field,ease,smooth,mint,gold,sky,lilac,coral,white,soft,number} from './graphics.js'
import {scenes} from './timeline.mjs'
import {landscape} from './landscape.js'
import {vehicle} from './vehicle.js'
import {exposure} from './exposure.js'
import {driving} from './driving.js'

const chapters=['mapLand','mapAir','mapCar','mapLens','mapSound']
const start=key=>scenes.find(s=>s.key===key).start
const questions=['What builds this view?','Where does the sunlight stop?','Why does the sky appear on the car?','How do fine details survive?','What makes a gear change feel real?']
const chaptersText=['Terrain and road','Atmosphere and sunlight','Bodywork and cockpit','Trees and camera','Motion and sound']
const fps=30
const boards=new Set([...chapters,'grid','ridge','chip','compare','sightline','shell','cube','angle','mirror','dials',
  'tree','samples','history','wheel','gears','lever','mount','engine','concert','stack'])
const closing=new Set(['cockpit','chase','drone','end'])
const transition=key=>key==='deep'?8:chapters.includes(key)?19:closing.has(key)?22:16
export async function film(){
  const f=await (await fetch('/media/facts.json')).json()
  const grid=field(),store=new Map()
  const mark=new Image();mark.src='/public/mark.svg';await mark.decode()
  const output=canvas(),still=canvas(),stage=canvas()
  let prior,models
  async function load(url){
    if(!store.has(url)){
      const response=await fetch(url)
      if(!response.ok)throw Error('Missing '+url)
      store.set(url,await createImageBitmap(await response.blob()))
    }
    const img=store.get(url)
    store.delete(url);store.set(url,img)
    return img
  }
  const plate=name=>load('/media/plates/'+name+'.png')
  const shot=(name,i,suffix='')=>load('/media/motion/'+name+'/'+String(Math.round(i)).padStart(4,'0')+suffix+(suffix?'.png':'.jpg'))
  const model=async()=>{
    if(!models){
      models=await (await import('./mesh.js')).studies()
      if(models.tris!==557590||models.near!==2000||models.far!==536)throw Error('Mesh counts changed')
    }
    return models
  }
  async function draw(target,scene,i){
    const {key,duration}=scene
    const t=i/fps,u=i/(duration*fps-1)
    target.save()
    target.drawImage(grid,0,0)
    const entrance=key==='opening'||key==='deep'||closing.has(key)?0:transition(key)*.91/fps
    const ctx={...artist(target,entrance),f,shot,plate,model,t,u,i,duration,key,mark}
    if(key==='opening'){
      const {photo,shade,topic,alpha,lines,mono,rule,label}=ctx
      photo(await shot('hero',i))
      const q=smooth(.85,2,t)*smooth(11.91,10.23,t)
      alpha(q,()=>{
        shade('top',.65,.92)
        topic('NEW ZEALAND    /    THREE.JS + WEBGPU IN THE BROWSER',t,mint,103,120)
        target.translate(0,24*(1-smooth(.97,2.22,t)))
        lines('How Endless Road\ndraws the Southern Alps',96,257,121,white,760,121)
      })
      alpha(smooth(0,1,t)*smooth(13,12.2,t),()=>{
        shade('bottom',.25,.82)
        rule(104,908,104,1007,mint,5)
        label('CAMERA TO CAR',136,937,mint)
        mono(f.hero[i].distance.toFixed(2)+' m',132,1006,54)
      })
    }else if(key==='deep'){
      const {wipe,shade,topic,intro,text,lines,note,alpha,rect,label,photo}=ctx
      const [hero,z]=await Promise.all([plate('hero'),plate('z')])
      const q=smooth(3.1,5.65,t)*smooth(9.72,8.1,t)
      wipe(hero,z,q,mint)
      shade('left',.48,.8)
      topic('TASMAN VALLEY    /    PAUSED VIEW',t,mint,98,110)
      intro(t,()=>lines('How deep is\nthis frame?',94,224,96,white,750,100))
      alpha(smooth(3.59,4.48,t)*smooth(9.28,8.36,t),()=>{
        text('Camera depth',98,406,45,soft,560)
        const bar=target.createLinearGradient(99,0,565,0)
        for(const [k,c] of ['#fde2a6','#67e5d5','#4b93b2','#264b74','#080f23'].entries())bar.addColorStop(k/4,c)
        rect(99,445,466,16,bar,5)
        label('NEAR',98,508,white);label('FAR',563,508,white,{align:'right'})
      })
      const [peak,car]=f.probes
      note({...car,X:515,Y:805,side:-1,w:340,title:'REAR PLATE',value:number(car.metres,2)+' m',t:t-.5,c:gold})
      note({...peak,X:1394,Y:244,w:408,title:'SNOWY RIDGE',value:number(peak.metres/1000,2)+' km',t:t-1.67,c:mint})
    }else if(chapters.includes(key)){
      await map(ctx,chapters.indexOf(key))
    }else if(scene.start<start('mapCar'))await landscape(ctx)
    else if(scene.start<start('mapLens'))await vehicle(ctx)
    else if(scene.start<start('mapSound'))await exposure(ctx)
    else await driving(ctx)
    target.restore()
    while(store.size>20){
      const [name,img]=store.entries().next().value
      img.close();store.delete(name)
    }
  }
  return async(key,i,blend=true)=>{
    const id=scenes.findIndex(s=>s.key===key),scene=scenes[id]
    const len=transition(key)
    if(i<0||i>=scene.duration*fps)throw Error('Outside '+key)
    if(blend&&i<len&&id>0&&prior!==id-1){
      await draw(still,scenes[id-1],scenes[id-1].duration*fps-1)
      prior=id-1
    }
    await draw(stage,scene,i)
    if(blend&&i<len&&id>0){
      // Preserve picture-to-picture dissolves. During a chart change,
      // briefly expose the common grid to separate the two diagrams.
      const p=(i+1)/len
      const turn=boards.has(key)&&boards.has(scenes[id-1].key)
      if(turn){
        output.drawImage(grid,0,0)
        output.globalAlpha=1-smooth(0,.65,p)
      }
      output.drawImage(still.canvas,0,0)
      output.globalAlpha=turn?smooth(.35,1,p):ease(p)
    }
    output.drawImage(stage.canvas,0,0)
    output.globalAlpha=1
    if(key!=='end'||i<90){
      output.globalAlpha=key==='end'?smooth(90,72,i):1
      output.drawImage(mark,1788,947,72,72)
      output.globalAlpha=1
    }
    return output
  }
}
async function map(ctx,active){
  const {g,f,t,alpha,rule,rect,label,text,path,disc,photo,plate,shot,intro,topic}=ctx
  const colours=[mint,gold,sky,lilac,coral]
  const tone=colours[active]
  const [land,air,car,pines,cam,hand,hero]=await Promise.all([
    shot('ice',120),shot('sun',234),shot('front',75),shot('pines',81),shot('cabin',64),shot('hand',104),plate('hero')])
  topic('0'+(active+1)+'    /    '+chaptersText[active].toUpperCase(),t,tone)
  intro(t,()=>text(questions[active],94,210,86,white,745,{max:1720}))
  const roots=['Terrain & road','Sun & sky','Car & cabin','Vegetation']
  const visible=smooth(.23,.93,t)
  // Travel along the cubic itself so the highlight stays on the wire.
  function wire(x,y,X,Y,n,reverse=false){
    const c=colours[n],a=x+(X-x)*.54,b=x+(X-x)*.46
    const lit=active===n
    g.beginPath();g.moveTo(x,y);g.bezierCurveTo(a,y,b,Y,X,Y)
    g.strokeStyle=lit?c:c+'78';g.lineWidth=lit?5:3;g.stroke()
    disc(x,y,7,c);disc(X,Y,7,c)
    const q=(t*.37+n*.17)%1
    const u=reverse?1-q:q
    const px=x*(1-u)**3+3*u*(1-u)**2*a+3*u*u*(1-u)*b+u**3*X
    const py=y+(Y-y)*ease(u)
    if(lit){
      disc(px,py,18,c+'32');disc(px,py,8,c);disc(px,py,4,white)
    }
  }
  function node(img,x,y,w,h,name,n,lit=active===n){
    const c=colours[n]
    rect(x,y,w,h,lit?'#1b2941':'#10192d',13)
    const a=lit?.82+.17*Math.sin(3*t):.37
    alpha(a,()=>rect(x,y,w,h,lit?c:'#8295b7',13,lit?4:2))
    alpha(lit?1:.74,()=>photo(img,x+12,y+12,134,h-24,{r:6}))
    text(name,x+173,y+h/2+13,40,lit?white:soft,650,{max:w-188})
  }
  alpha(visible,()=>{
    for(let n=0;n<4;n++)node([land,air,car,pines][n],101,309+n*163,492,125,roots[n],n)
    node(cam,829,477,417,141,'Camera',3)
    node(hand,829,798,417,141,'Gearbox',4)
    rect(1427,309,396,370,'#10192d',14)
    photo(hero,1438,320,374,265,{r:9})
    text('One frame',1625,646,43,white,650,{align:'center'})
    rect(1427,798,396,141,'#10192d',14)
    rect(1427,798,396,141,active===4?coral:'#354463',14,active===4?4:2)
    for(let i=0;i<38;i++){
      const level=f.peaks[(Math.floor(t*85)+i*2)%f.peaks.length]
      const dy=Math.min(48,level*374)
      rule(1454+i*3.9,868-dy,1454+i*3.9,868+dy,coral,2.7)
    }
    text('Sound',1655,882,42,white,650)
    for(let i=0;i<4;i++)wire(593,371.5+i*163,829,501+31*i,i)
    wire(1246,548,1427,498,active===4?3:active)
    wire(1246,868,1427,868,4)
    wire(829,868,593,720,4)
  })
}
