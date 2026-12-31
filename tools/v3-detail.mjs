// Native-pixel crops for visual review. These are small subject matches,
// not a full-frame image similarity measure or a substitute for driving.
import sharp from 'sharp'
import {writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

export const areas={
  'porto-lario-turnoff':[
    ['Lake highlights',[1810,310,95,37],[1468,327,87,43]],
    ['Opposite slope',[1630,136,119,48],[1318,151,127,56]],
    ['Exposed asphalt',[1094,889,149,130],[985,805,200,144]],
    ['Overhanging leaves',[151,3,464,141],[119,9,390,124]]
  ],
  'porto-lario-chase':[
    ['Stone wall',[1748,377,169,200],[1465,287,165,221]],
    ['Asphalt in shade',[133,864,413,193],[111,761,361,174]]
  ],
  'quay-street-chase':[
    ['Upper ridge',[860,40,72,53],[751,61,57,42]],
    ['Lakeside pavement',[1364,941,440,120],[1254,878,329,96]]
  ],
  'dolomites-pass-target':[
    ['Uphill wheel and arch',[1717,657,199,168],[1249,466,187,139]],
    ['Door and quarter panel',[846,730,497,157],[634,503,414,141]],
    ['Upper door paint',[893,758,92,15],[670,532,92,9]],
    ['Underbody and rear pipe',[1163,940,286,70],[918,635,224,56]],
    ['Pass shoulder',[90,951,422,117],[202,797,431,128]]
  ],
  'kea-rack-target':[
    ['Eye, crown and beak',[534,120,449,307],[407,87,416,303]],
    ['Mantle and coverts',[810,383,477,251],[631,292,407,237]],
    ['Feet and luggage rail',[743,711,364,198],[568,631,359,201]]
  ],
  'quay-drone-target':[
    ['Open water',[1430,926,470,145],[1187,843,400,133]]
  ]
}
const round=x=>Math.round(x*100)/100
export function cropStats(rgb,width,height){
  assert.ok(Number.isInteger(width)&&width>1&&Number.isInteger(height)&&height>0)
  const count=width*height
  assert.equal(rgb.length,3*count)
  const hist=new Uint32Array(256)
  let delta=0,high=0
  const channels=[0,0,0]
  for(let k=0;k<count;k++){
    const i=3*k
    const y=Math.round(.2126*rgb[i]+.7152*rgb[i+1]+.0722*rgb[i+2])
    hist[y]++
    if(y>242)high++
    for(let j=0;j<3;j++)channels[j]+=rgb[i+j]
    if(k%width!==0)delta+=Math.abs(rgb[i+1]-rgb[i-2])
  }
  function q(p){
    let rank=Math.ceil(p*count)
    for(let i=0;i<256;i++)if((rank-=hist[i])<=0)return i
  }
  return {p05:q(.05),p50:q(.50),p99:q(.99),above242:round(100*high/count),
    edgeG:round(delta/(count-height)),rgb:channels.map(c=>round(c/count))}
}
export async function measureViews(shots,tag,prior,root,output){
  const w=608,h=184,pad=12,line=32
  const labels=prior?['Denis',prior,tag]:['Denis',tag]
  const results=[],layers=[]
  const width=(w+pad)*labels.length+pad
  const text=(s,left,top)=>{
    const safe=s.replaceAll('&','&amp;').replaceAll('<','&lt;')
    const svg='<svg width="'+w+'" height="'+line+'"><text x="0" y="22" fill="#e8e6e0" font-family="system-ui,sans-serif" font-size="16">'+safe+'</text></svg>'
    layers.push({input:Buffer.from(svg),left,top})
  }
  let row=pad
  for(const {id,ref} of shots){
    if(!areas[id])continue
    const files=[ref,...labels.slice(1).map(t=>root+'/'+t+'/'+id+'.jpg')]
    const images=await Promise.all(files.map(f=>sharp(f).toColourspace('srgb').removeAlpha().raw().toBuffer({resolveWithObject:true})))
    for(const [name,view,target] of areas[id]){
      const record={id,name,crops:[]}
      results.push(record)
      for(const [i,image] of images.entries()){
        const [x,y,cw,ch]=i?view:target
        const left=pad+i*(w+pad)
        const crop=sharp(image.data,{raw:image.info}).extract({left:x,top:y,width:cw,height:ch})
        const stats=cropStats(await crop.clone().raw().toBuffer(),cw,ch)
        record.crops.push({source:labels[i],x,y,width:cw,height:ch,...stats})
        text(labels[i]+'    /    '+name,left,row)
        layers.push({input:await crop.resize(w,h,{fit:'contain',background:'#141416'}).png().toBuffer(),left,top:row+line})
        text('Y p05 / p50 / p99    '+[stats.p05,stats.p50,stats.p99].join(' / ')+
          '       Y > 242    '+stats.above242+'%       ΔG    '+stats.edgeG,left,row+line+h)
      }
      row+=2*line+h+pad
    }
  }
  if(!results.length)return
  await sharp({create:{width,height:row,channels:3,background:'#141416'}}).composite(layers).jpeg({quality:95}).toFile(output+'.jpg')
  await writeFile(output+'.json',JSON.stringify(results,null,2)+'\n')
}
