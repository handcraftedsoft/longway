// Dual-band receiver in the open car. Decals, dial and ribs use one
// small sheet. The red pointer is a separate part behind a bowed lens.
import * as T from 'three/webgpu'
import {texture,uv} from 'three/tsl'
import {piece,block} from '../automobile.js'
import {artwork,turned} from '../trim.js'

const centre=.046,spacing=.074
export const spindle=[centre-spacing,.001,.0235]

function printing(light){
  const ink=artwork(1152,384,c=>{
    const glass=c.createLinearGradient(0,0,0,236)
    for(const [at,colour] of [[0,'#0a0b0a'],[.19,'#282421'],[.39,'#302a24'],[.98,'#181512']])
      glass.addColorStop(at,colour)
    c.fillStyle=glass
    c.fillRect(0,0,1152,238)
    c.fillStyle='#d0c497'
    c.textAlign='center'
    c.font='600 30px Arial'
    c.fillText('AM',59,106)
    c.fillText('FM',59,201)
    for(let i=0;i<=100;i++){
      const x=128+i*9.71
      const h=i%10===0?25:i%5===0?17:10
      c.fillRect(x,116-h,1.9,h)
      c.fillRect(x,124,1.9,h)
    }
    c.fillRect(98,114,1014,2)
    c.fillRect(97,124,1015,2)
    c.font='600 38px Arial'
    for(const [x,k] of [[127,55],[307,63],[514,75],[706,91],[872,110],[1007,132],[1090,160]])
      c.fillText(k,x,79)
    c.font='600 48px Arial'
    for(let j=0;j<=5;j++)c.fillText(88+j*4,128+j*194.2,202)
    c.font='500 27px Arial'
    c.fillStyle='#ddd7c5'
    c.fillText('S T E R E O',576,30)
    c.fillStyle='#a93f28'
    c.fillRect(477,12,18,18)
    c.fillStyle='#080809'
    c.fillRect(0,239,1152,145)
    c.fillStyle='#e6deca'
    c.font='500 51px Arial'
    for(const [k,title] of ['◀◀','AM','■','FM','▶▶'].entries())
      c.fillText(title,98+192*k,301)
    for(let j=0;j<30;j++){
      c.fillStyle=j%2===0?'#48443d':'#1e1c19'
      c.fillRect(0,323+j*2,1152,2)
    }
  })
  const face=new T.MeshBasicNodeMaterial()
  const scale=uv().y.smoothstep(.37,.39)
  const band=uv().y.smoothstep(.711,.941)
  const print=texture(ink).rgb
  face.colorNode=print.mul(scale.mul(.095).add(.137))
    .add(light.polish(1.634,.052,.206).mul(scale.mul(band).mul(.73).add(.26)))
  return face
}

function label(frame,face,x,y,z,w,h,left,top,right,bottom){
  const grid=new T.PlaneGeometry(w,h)
  const st=grid.attributes.uv
  for(let i=0;i<st.count;i++)
    st.setXY(i,(left+(right-left)*st.getX(i))/1152,1.-(bottom+(top-bottom)*st.getY(i))/384)
  const panel=piece(frame,grid,face,x,y,z)
  panel.castShadow=false
}

function knob(frame,x,{pad,black,bakelite,metal}){
  turned(frame,black,x,.001,.004,[[0,0],[18,0],[17,5.3],[15,6.7],[0,6.8]])
  turned(frame,metal,x,.001,.007,[[10.5,3.2],[14.8,3.3],[14.5,4.3],[10.5,5],[0,5]])
  const grip=turned(frame,bakelite,x,.001,0,[[0,10.7],[14.1,11.1],[15.4,12],
    [15.7,12.9],[15.7,18.7],[15.32,19.7],[14.4,20.8],[12,21],[0,21]],96)
  const vertex=grip.geometry.attributes.position,st=grip.geometry.attributes.uv
  for(let i=0;i<vertex.count;i++){
    const z=vertex.getZ(i)
    const channel=Math.round(st.getX(i)*96)%2===1
    if(channel&&z>.0123&&z<.019)
      vertex.setXY(i,vertex.getX(i)*.963,vertex.getY(i)*.963)
  }
  grip.geometry.computeVertexNormals()
  turned(frame,metal,x,.001,0,[[12.8,19.3],[14.2,20.4],[14.5,21.18],[13.88,22.52],
    [13.2,23.03],[12.1,23.12],[11.53,22.9],[11.31,21.9],[11.12,20.9]],56)
  turned(frame,pad,x,.001,0,[[0,21],[11.8,21.1],[11.43,21.87],[10.96,22.32],
    [9,22.72],[0,spindle[2]*1000]],48)
}

export function receiver(frame,trim,light){
  const {metal,bakelite,black,diamond}=trim
  const face=printing(light)
  // A stepped return under the chrome strip leaves the fine grille
  // visible around the two spindles. The printed scale is set back.
  block(frame,black,centre,-.001,.0012,.195,.054,.006,.0027)
  block(frame,metal,centre,-.001,.003,.19,.051,.007,.0027)
  block(frame,bakelite,centre,-.001,.0056,.185,.046,.0038,.0015)
  label(frame,face,centre,-.001,.00762,.182,.0435,2,324,1149,381)
  block(frame,metal,centre,.009,.009,.112,.0267,.005,.00154)
  block(frame,black,centre,.009,.0101,.109,.0248,.0039,.00107)
  label(frame,face,centre,.009,.01225,.1058,.0223,1,2,1150,235)
  const pointer=block(frame,diamond,.057,.009,.01262,.00089,.0216,.00052,.00019)
  const lens=new T.MeshBasicNodeMaterial({transparent:true,opacity:.121,depthWrite:false})
  lens.colorNode=light.polish(.933,.201,.464)
  const glass=new T.PlaneGeometry(.107,.0235,1,5),p=glass.attributes.position
  for(let i=0;i<p.count;i++)p.setZ(i,.00068-.00054*(p.getY(i)/.01175)**2)
  glass.computeVertexNormals()
  piece(frame,glass,lens,centre,.009,.01302).castShadow=false
  for(const side of [-1,1])knob(frame,centre+side*spacing,trim)
  for(let i=0;i<5;i++){
    const x=centre+(i-2)*.0206,z=i===3?.0136:.0186
    block(frame,metal,x,-.0128,z-.0046,.0203,.012,.011,.0011)
    block(frame,bakelite,x,-.0128,z+.0003,.0199,.0109,.0035,.00132)
    label(frame,face,x,-.0128,z+.00216,.0172,.0077,i*192+6,241,i*192+185,319)
  }
  return pointer
}
