// The high hillside uses slices through real tree meshes. Rasterise
// offline so an entire stand keeps the same one cutout batch as the
// foreground branches. The source glTF and scans stay in .cache.
import sharp from 'sharp'
import {readFile,writeFile,mkdir,access} from 'node:fs/promises'
import {execFileSync} from 'node:child_process'

const trees=['island_tree_02','island_tree_01','tree_small_02','island_tree_03']
const plates='.cache/v3/plates'
const {min,max,abs,floor,sqrt,round}=Math

async function treeModel(id){
  const dir=plates+'/'+id+'/'
  await mkdir(dir+'textures',{recursive:true})
  async function disk(name,url){
    const file=dir+name
    try{await access(file)}catch{
      execFileSync('curl',['-fsSL','--retry','3','--max-time','240',url,'-o',file])
    }
    return file
  }
  const api=JSON.parse(await readFile(await disk('files.json','https://api.polyhaven.com/files/'+id)))
  const g=api.gltf['1k'].gltf
  const model=JSON.parse(await readFile(await disk('tree.gltf',g.url)))
  const name=model.buffers[0].uri
  const bin=await disk(name,g.include[name].url)
  const images=[]
  for(const {uri} of model.images){
    if(!uri.includes('diff_'))continue
    const filename=await disk(uri,g.include[uri].url)
    let alpha
    if(uri.includes('leaves_'))alpha=await disk('alpha.jpg',api.leaves_alpha['1k'].jpg.url)
    images.push({uri,filename,alpha})
  }
  return {model,bin,images}
}

if(process.argv.includes('--fetch')){
  for(const name of trees){
    const {model}=await treeModel(name)
    console.log(name,model.meshes.length)
  }
}

const size=768
const area=size*size
const clamp=x=>min(max(x,0),1)
const byte=v=>round(255*clamp(v/255))
const wrap=(q,n)=>floor((q-floor(q))*n)
async function bake(id){
  const {model,bin,images}=await treeModel(id)
  const raw=await readFile(bin)
  function get(index,d){
    const a=model.accessors[index],b=model.bufferViews[a.bufferView]
    const Type={5126:Float32Array,5123:Uint16Array,5125:Uint32Array}[a.componentType]
    return new Type(raw.buffer,raw.byteOffset+b.byteOffset+(a.byteOffset||0),a.count*d)
  }
  const items=[]
  const lo=[1e6,1e6,1e6],hi=[-1e6,-1e6,-1e6]
  for(const {attributes,material,indices} of model.meshes[0].primitives){
    const at=model.materials[material].pbrMetallicRoughness.baseColorTexture.index
    const {uri}=model.images[model.textures[at].source]
    const src=images.find(i=>i.uri===uri)
    const {data,info}=await sharp(src.filename).removeAlpha().raw().toBuffer({resolveWithObject:true})
    const mask=src.alpha?await sharp(src.alpha).greyscale().raw().toBuffer():null
    const p=get(attributes.POSITION,3),uv=get(attributes.TEXCOORD_0,2)
    const n=get(attributes.NORMAL,3),faces=get(indices,1)
    items.push({p,uv,n,faces,data,width:info.width,height:info.height,mask})
    for(let i=0;i<p.length;i+=3)for(let k=0;k<3;k++){
      lo[k]=min(lo[k],p[i+k]);hi[k]=max(hi[k],p[i+k])
    }
  }
  // Normalise the three axes independently to fit each tree in one
  // metre of atlas space. The stand restores its crown diameter.
  const a=hi.map((v,i)=>.962/(v-lo[i]))
  const light=new Float32Array(area)
  for(const {p} of items)for(let i=0;i<p.length;i+=3){
    const x=p[i]=(p[i]-lo[0])*a[0]+.019
    const y=p[i+1]=(p[i+1]-lo[1])*a[1]+.019
    const z=p[i+2]=(p[i+2]-lo[2])*a[2]+.019
    // The hill rises to the west. Attenuate diffuse light through
    // the sun-facing crowns, without burning a cast shadow into them.
    const k=floor((x+.43*y)*.69*size)+size*floor((z-.34*y+.34)*.74*size)
    light[k]=max(light[k],y)
  }
  const out=Buffer.alloc(area*4*8)
  const depth=new Float32Array(area*8)
  for(const {p,uv,n,faces,data,width,height,mask} of items){
    const weight=new Float32Array(p.length/3)
    for(let i=0;i<p.length;i+=3){
      const x=p[i],y=p[i+1],z=p[i+2]
      const k=floor((x+.43*y)*.69*size)+size*floor((z-.34*y+.34)*.74*size)
      let sum=0
      for(let j=-1;j<=1;j++)for(let h=-1;h<=1;h++){
        const delta=light[k+size*j+h]-y
        sum+=delta<=.021?1:clamp(1-delta*3.91)*.871
      }
      const d=abs(-.416*n[i]+.798*n[i+1]+.392*n[i+2])
      weight[i/3]=(.653+.467*d)*(.413+sum*.074)*(.78+.334*y)
    }
    for(const [u,v,t,slot,maxSlices] of [[0,1,2,0,3],[2,1,0,3,3],[0,2,1,6,2]]){
      for(let f=0;f<faces.length;f+=3){
        const i=faces[f],j=faces[f+1],k=faces[f+2]
        const a=i*3,b=j*3,c=k*3
        const dist=(p[a+t]+p[b+t]+p[c+t])/3
        if(t===1&&dist<.263)continue
        const index=t===1?(dist<.674?0:1):min(floor(dist*maxSlices),maxSlices-1)
        const offset=area*(slot+index)
        const x0=size*p[a+u],x1=size*p[b+u],x2=size*p[c+u]
        const y0=size*(1-p[a+v]),y1=size*(1-p[b+v]),y2=size*(1-p[c+v])
        const det=(y1-y2)*(x0-x2)+(x2-x1)*(y0-y2)
        if(abs(det)<.0001)continue
        const left=Math.ceil(min(x0,x1,x2)),right=floor(max(x0,x1,x2))
        const top=Math.ceil(min(y0,y1,y2)),bottom=floor(max(y0,y1,y2))
        for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
          const l=((y1-y2)*(x-x2)+(x2-x1)*(y-y2))/det
          const m=((y2-y0)*(x-x2)+(x0-x2)*(y-y2))/det
          const h=1-l-m
          if(min(l,m,h)<0)continue
          const dst=offset+y*size+x
          const z=l*p[a+t]+m*p[b+t]+h*p[c+t]
          if(z<depth[dst])continue
          const tx=wrap(l*uv[2*i]+m*uv[2*j]+h*uv[2*k],width)
          const ty=wrap(l*uv[2*i+1]+m*uv[2*j+1]+h*uv[2*k+1],height)
          const q=tx+ty*width
          if(mask&&mask[q]<95)continue
          const shade=l*weight[i]+m*weight[j]+h*weight[k]
          const base=q*3
          const value=dst*4
          const g=data[base+1]
          out[value]=byte(shade*(mask?.761*data[base]+.273*g:data[base]))
          out[value+1]=byte(g*shade*(mask?1.177:1))
          out[value+2]=byte(shade*(mask?.879*data[base+2]+.176*g:data[base+2]))
          out[value+3]=255
          depth[dst]=z
        }
      }
    }
  }
  const cells=[]
  for(let i=0;i<8;i++){
    const image=out.subarray(4*area*i,4*area*(i+1))
    const final=await sharp(image,{raw:{width:size,height:size,channels:4}}).resize(256,256).raw().toBuffer()
    for(let k=3;k<final.length;k+=4)final[k]=byte(255*sqrt(final[k]/255))
    cells.push({input:final,raw:{width:256,height:256,channels:4},left:256*i,top:trees.indexOf(id)*256})
  }
  return cells
}
export async function grove(){
  const cells=[]
  for(const id of trees)cells.push(...await bake(id))
  return sharp({create:{width:2048,height:1024,channels:4,background:'#00000000'}}).composite(cells)
    .png().toBuffer()
}
if(process.argv.includes('--grove'))await writeFile(plates+'/grove.png',await grove())
