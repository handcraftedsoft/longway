import * as T from 'three/webgpu'
import {piece,block,consolidate} from './automobile.js'
import {artwork,turned,vinyl} from './trim.js'

const pi=Math.PI
function markings(){
  const map=artwork(1280,256,c=>{
    for(const [i,name] of ['lamp','hazard','fuel','wipe','base'].entries()){
      c.save()
      c.translate(i*256+128,128)
      c.fillStyle=name==='hazard'?'#5e0e05':'#10110f';c.fillRect(-128,-128,256,256)
      c.strokeStyle=c.fillStyle=name==='hazard'?'#ffe6a0':'#efe9d5'
      c.lineWidth=12;c.lineCap='round';c.lineJoin='round'
      const path=spec=>c.stroke(new Path2D(spec))
      if(i===0){
        path('M-6 -69 L-6 65 C101 60 101 -63 -6 -69Z')
        for(let i=-2;i<=2;i++)c.fillRect(-89,i*24-5,61,10)
      }else if(i===1){
        c.beginPath();c.arc(-26,31,37,-pi/2,0);c.stroke()
        for(let j=0;j<=5;j++){
          c.save();c.translate(-26,31);c.rotate(j*.355-.18)
          c.fillRect(-6,-113,12,48);c.restore()
        }
      }else if(i===2){
        path('M-76 67 L46 67 M-60 67 L-60 -68 L28 -68 L28 67 M-58 -17 L27 -17 M30 4 Q51 3 49 25 C48 63 77 56 77 26 L76 -32 L54 -56')
      }else if(i===3){
        path('M-79 -39 Q0 -78 79 -39 L50 36 Q0 14 -50 36Z M0 42 L-45 -17 M-69 -18 L-30 -32')
      }else{
        c.font='600 26px Arial';c.textAlign='center'
        for(const [legend,angle] of [['Warnblinker',0],['Warning',pi]]){
          c.save();c.rotate(angle-.137*(legend.length-1))
          for(const ch of legend){c.fillText(ch,0,-97);c.rotate(.274)}
          c.restore()
        }
      }
      c.restore()
    }
  })
  const material=new T.MeshStandardMaterial({map,roughness:.379})
  material.emissiveMap=map
  material.emissive.setRGB(.16,.141,.116)
  return material
}

export function switches(dash,a,light,metal,bakelite){
  const rubber=vinyl(light,0x292726,.46)
  const labels=markings()
  const y=.667
  function sign(x,y,z,r,i){
    const geo=new T.CircleGeometry(r,52)
    const st=geo.attributes.uv
    for(let j=0;j<st.count;j++)st.setX(j,(i+st.getX(j))/5)
    piece(dash,geo,labels,x,y,z)
  }
  for(const [x,i] of [[-.631,0],[-.594,1],[-.223,3],[-.261,-1]]){
    const z=-.292
    turned(dash,bakelite,x,y,z,[[0,-2],[15.8,-2],[15.9,.2],[15.25,1.2],[0,1.3]])
    if(i===1)sign(x,y,z+.00156,.015,4)
    turned(dash,metal,x,y,z,[[10.2,.8],[10.6,2.8],[9.2,3.5],[0,3.5]])
    turned(dash,bakelite,x,y,z,[[0,2.5],[7.8,3.1],[7.1,5.2],[6.8,10],[5.3,11.2],[5.2,21],[0,21]])
    turned(dash,rubber,x,y,z,[[0,13.1],[10.8,13.2],[13.21,14.2],[14.3,16.9],
      [14.5,21.7],[13.8,23.8],[12.6,25.4],[10.5,26.1],[8.1,26.2],[7.56,25.7],[7.56,25.19],[0,25.19]])
    if(i>=0){
      sign(x,y,z+.02536,.00761,i)
      turned(dash,bakelite,x,y,z,[[7.76,25.09],[7.94,25.34],[7.92,25.89],[7.56,25.68],[7.46,25.33]])
    }
  }
  turned(dash,bakelite,-.624,.744,-.32,[[0,0],[6.5,1],[6,29],[12,32],[13.2,34],[13,36],[11.8,37],[0,37]])
  sign(-.624,.744,-.2825,.0115,2)
  return column(dash,metal,bakelite,rubber)
}

export function column(dash,metal,bakelite,rubber){
  // Column tube, tapered steering boss and turn signal lever.
  const stem=new T.Group()
  stem.position.set(-.322,.774,-.174)
  stem.rotation.x=-.374
  dash.add(stem)
  turned(stem,bakelite,0,0,0,[[0,-221],[31,-216],[31,-111],[34,-104],[35,-81],[34,-78],[35,-76],[35,-35],[32,-31],[0,-31]])
  turned(stem,metal,0,0,0,[[30,-39],[35,-38],[35.7,-35],[33,-33]])
  turned(stem,rubber,0,0,0,[[0,-35],[35,-35],[36,-29],[34,-26],[37,-25],[38,-9],[43,-5],[43,7],[0,7]])
  // Keep the two fulcrums separate from the instrument panel batch.
  // The outboard 44 mm is the textured cap touched by the index finger.
  const stalks=new T.Group()
  stalks.position.copy(stem.position)
  stalks.rotation.copy(stem.rotation)
  for(const s of [-1,1]){
    const pivot=new T.Group(),handle=new T.Group()
    stalks.add(pivot)
    pivot.position.set(s*.022,.003,-.103)
    pivot.add(handle)
    handle.rotation.set(-.091,s*1.186,s*.29)
    turned(handle,bakelite,0,0,0,[[2.8,6],[3.6,38],[3.8,121],[5.8,122],[5.8,138]],20)
    block(handle,rubber,0,0,.142,.0114,.014,.048,.0054)
    for(let j=0;j<4;j++)block(handle,bakelite,0,0,.145+j*.003,.0119,.0146,.0016,.0007)
    consolidate(handle)
  }
  return stalks
}
