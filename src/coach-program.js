import {Fn,If,float,uniform,vec3,vec4,output,materialColor,materialEmissive,materialNormal,materialRoughness,materialMetalness} from 'three/tsl'

// The key is constant over a draw. Keep an identical binding layout
// for each finish in a family, so Metal can reuse the pipeline. Unlike
// a per-pixel blend, a uniform branch shades only the selected surface.
function choose(key,nodes,as){
  const unique=new Map()
  nodes.forEach((node,i)=>{
    if(!unique.has(node))unique.set(node,[])
    unique.get(node).push(i)
  })
  if(unique.size===1)return nodes[0]
  const entries=[...unique].sort((a,b)=>a[1].length-b[1].length)
  return Fn(()=>{
    const value=as().toVar()
    let chain
    for(const [node,indices] of entries.slice(0,-1)){
      const use=indices.map(i=>key.equal(i)).reduce((a,b)=>a.or(b))
      const assign=()=>{value.assign(as(node))}
      chain=chain?chain.ElseIf(use,assign):If(use,assign)
    }
    chain.Else(()=>{value.assign(as(entries.at(-1)[0]))})
    return value
  })()
}

export function sharedFinish(group){
  const ids=new Map(group.map((m,i)=>[m,i]))
  const key=uniform(0).onObjectUpdate(({material})=>ids.get(material))
  for(const [field,as,fallback] of [
    ['colorNode',vec3,materialColor],
    ['normalNode',vec3,materialNormal],
    ['aoNode',float,float(1)],
    ['emissiveNode',vec3,materialEmissive],
    ['metalnessNode',float,materialMetalness],
    ['roughnessNode',float,materialRoughness],
    ['outputNode',vec4,output],
    ['receiverNode',float,float(1)]
  ]){
    if(!group.some(m=>m[field]))continue
    const node=choose(key,group.map(m=>m[field]??fallback),as)
    for(const m of group)m[field]=node
  }
}

export function coachPrograms(mat,spyder){
  const group=(...names)=>sharedFinish(names.map(k=>mat[k]))
  group('black','shut','disc','rubber','leather','hide','enamel',...(spyder?['welt']:['wood','top']))
  group('rim','steel',...(spyder?[]:['chrome','mirror']))
  group('grille','grilleSilver')
  group('tyre','tread','sidewall')
  group('amber','prism','ruby','reflector')
}
