import * as T from 'three/webgpu'
import {normalGeometry,positionGeometry,texture,vec3} from 'three/tsl'
import {block,piece,sweep} from '../automobile.js'
import {turned,emboss} from '../trim.js'
import {threadLine} from './dashboard.js'

const centre=.039
function moquette(a){
  const m=new T.MeshStandardNodeMaterial({roughness:.962})
  const p=positionGeometry
  // Tri-planar carpet pile eliminates vertical stretching along footwell walls & tunnel sides
  const a1=normalGeometry.abs()
  const a2=a1.mul(a1)
  const an=a2.mul(a2)
  const w=an.div(an.x.add(an.y).add(an.z).max(.001))
  const pile=texture(a['valdora-saddle'],p.yz.mul(3.9)).rgb.mul(w.x)
    .add(texture(a['valdora-saddle'],p.xz.mul(3.9)).rgb.mul(w.y))
    .add(texture(a['valdora-saddle'],p.xy.mul(3.9)).rgb.mul(w.z))
  const grain=pile.r.sub(.5).mul(2.4).add(pile.b.sub(.5).mul(.465))
  const edge=p.x.sub(centre).abs().sub(.401).abs().smoothstep(.167,.286)
  const shade=p.z.smoothstep(-.629,.048).mul(.59).add(.332)
  m.colorNode=vec3(new T.Color(0xab7939)).mul(grain.add(1)).mul(shade).mul(edge.mul(-.393).add(1))
  m.emissiveNode=m.colorNode.mul(.096)
  m.normalNode=emboss(grain.mul(.00094))
  return m
}

function pedals(parent,{metal,bakelite,black}){
  for(const [x,w,h] of [[-.422,.071,.099],[-.315,.071,.099],[-.229,.042,.152]]){
    const frame=new T.Group()
    frame.position.set(x,.461,-.529)
    frame.rotation.x=-.44
    parent.add(frame)
    if(w>.06){
      sweep(frame,bakelite,[[0,0,-.012],[0,.089,-.012],[.022,.15,-.044],[.031,.192,-.097]],.0075)
    }
    block(frame,metal,0,0,0,w,h,.009,.004)
    block(frame,black,0,0,.005,w-.005,h-.005,.009,.004)
    for(let i=-1;i<=1;i++){
      const x=i*(w-.017)*.441
      block(frame,bakelite,x,0,.009,(w-.014)*.29,h-.013,.0044,.0021)
    }
  }
}

function ashtray(dash,{black,metal,bakelite,cord,alloy,ashtrayAlloy}){
  const top=new T.Group()
  top.position.set(centre,.577,.061)
  top.rotation.x=-Math.PI*.5
  dash.add(top)
  block(top,cord,0,0,.0005,.161,.093,.005,.0023)
  block(top,metal,0,0,.002,.155,.089,.006,.0029)
  block(top,black,0,0,.004,.145,.078,.004,.0017)
  block(top,ashtrayAlloy||alloy,0,0,.0057,.14,.073,.003,.0013)
  block(top,bakelite,0,-.003,.007,.117,.044,.0014,.00062)
  for(let i=-7;i<8;i++)block(top,metal,i*.0076,-.003,.0076,.001,.038,.0009,.00044)
  block(top,metal,0,.027,.009,.13,.008,.011,.002)
  block(top,black,0,.028,.0135,.112,.003,.003,.001)
}

function brake(dash,{metal,cord,bakelite,upholstery}){
  const lever=new T.Group()
  lever.position.set(-.091,.53,.022)
  lever.rotation.x=-Math.PI+.256
  dash.add(lever)
  turned(lever,cord,0,0,0,[[0,-96],[14,-98],[23,-43],[20,26],[16,53],[0,54]],24)
  turned(lever,upholstery,0,0,0,[[15,-87],[18,-50],[19,3],[14,48],[9,61],[4,63]],24)
  turned(lever,metal,0,0,0,[[6,54],[7,80],[7,126],[5,183],[5,195],[4,197],[0,197]],24)
  const profile=[[0,95],[12,95],[14,97],[15,103]]
  for(let i=0;i<4;i++)profile.push([13,108+i*19],[12,112+i*19],[14,121+i*19])
  turned(lever,bakelite,0,0,0,profile.concat([[15,184],[13,189],[0,189]]),32)
}

export function tunnel(dash,a,trim){
  const {black,cord,upholstery,seam,bakelite,metal}=trim
  const rug=moquette(a)
  for(const side of [-1,1]){
    const x=centre+.398*side
    // Bind the carpet at both sides of the toe board and turn the
    // leather over the lip of the footwell below the dashboard.
    block(dash,rug,x,.393,-.351,.544,.022,.681,.011)
    block(dash,rug,x,.528,-.651,.543,.298,.051,.024).rotation.x=-.289
    block(dash,rug,centre+.721*side,.466,-.431,.045,.173,.526,.024)
    block(dash,rug,centre+.118*side,.454,-.493,.038,.165,.414,.017)
    block(dash,upholstery,centre+.139*side,.54,-.414,.021,.311,.344,.01)
    const start=centre+side*.158,end=centre+side*.619
    sweep(dash,cord,[[start,.405,-.038],[start,.405,-.546],[start+side*.033,.405,-.603],
      [end-side*.033,.405,-.604],[end,.405,-.559],[end,.405,-.026]],.0031,40)
    block(dash,bakelite,x,.406,-.303,.349,.009,.419,.0041)
    block(dash,black,x,.411,-.303,.339,.005,.407,.0023)
    for(let i=-11;i<=11;i++)block(dash,bakelite,x+i*.0138,.413,-.303,.0058,.0024,.383,.001)
    const vent=new T.Group()
    vent.position.set(centre+side*.15,.582,-.468)
    vent.rotation.y=side*Math.PI*.5
    dash.add(vent)
    turned(vent,black,0,0,0,[[0,-6],[37,-4],[39,0],[37,4],[27,5],[0,5]],32)
    turned(vent,bakelite,0,0,0,[[27,3],[31,2],[31,6],[25,10],[12,8],[0,8]],32)
    turned(vent,metal,0,0,0,[[0,9],[2,9],[2,13],[0,13]],16)
    for(const dx of [.079,.0837]){
      const line=centre+dx*side
      threadLine(dash,seam,[line,.577,-.235],[line,.577,.41],.0041,.00041,[0,1,0])
    }
    const edge=centre+side*.087
    sweep(dash,cord,[[edge,.577,-.23],[edge,.577,.028],[edge,.577,.432]],.00072,5)
  }
  pedals(dash,trim)
  ashtray(dash,trim)
  brake(dash,trim)
}
