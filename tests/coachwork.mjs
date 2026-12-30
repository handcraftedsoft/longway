import assert from 'node:assert/strict'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'
import {Box3,Matrix4,Vector3} from 'three'

export async function coachwork(name){
  await MeshoptDecoder.ready
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
  const model=(await io.read('public/models/'+name+'.glb')).getRoot()
  const node=name=>model.listNodes().find(n=>n.getName()===name)
  function vertices(name){
    const part=node(name)
    const basis=new Matrix4().fromArray(part.getWorldMatrix())
    const primitive=part.getMesh().listPrimitives()[0]
    const xyz=primitive.getAttribute('POSITION'),st=primitive.getAttribute('TEXCOORD_0')
    return Array.from({length:xyz.getCount()},(_,i)=>({
      p:new Vector3().fromArray(xyz.getElement(i,[])).applyMatrix4(basis),
      uv:st?.getElement(i,[])
    }))
  }
  const bounds=name=>new Box3().setFromPoints(vertices(name).map(v=>v.p))
  return {io,model,node,vertices,bounds}
}

export function checkFaces(model){
  // Meshopt can round both sides of a tiny feature to the same point.
  // Run on the decoded file and include trim, gasket ends and glass.
  const u=new Vector3(),v=new Vector3(),sum=new Vector3()
  for(const part of model.listNodes()){
    if(!part.getMesh())continue
    const matrix=new Matrix4().fromArray(part.getWorldMatrix())
    for(const mesh of part.getMesh().listPrimitives()){
      const position=mesh.getAttribute('POSITION'),normal=mesh.getAttribute('NORMAL')
      const index=mesh.getIndices().getArray()
      const p=[],n=[]
      for(let i=0;i<position.getCount();i++){
        const direction=new Vector3().fromArray(normal.getElement(i,[]))
        assert.ok(direction.length()>.995)
        p.push(new Vector3().fromArray(position.getElement(i,[])).applyMatrix4(matrix).multiplyScalar(1000))
        n.push(direction.transformDirection(matrix))
      }
      for(let i=0;i<index.length;i+=3){
        const a=index[i],b=index[i+1],c=index[i+2]
        const face=u.subVectors(p[b],p[a]).cross(v.subVectors(p[c],p[a]))
        if(!(face.lengthSq()>1e-20&&face.dot(sum.addVectors(n[a],n[b]).add(n[c]))>0)){
          assert.fail('Empty or folded face '+i/3+' on '+part.getName()+' near '+p[a].toArray()+' mm')
        }
      }
    }
  }
}
