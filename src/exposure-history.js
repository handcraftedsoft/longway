import {Matrix4} from 'three/webgpu'

// A cubemap, wing mirror or water reflection must never advance the
// main camera's previous pose. Keep full precision through rebases.
export function exposureHistory(){
  const poses=new WeakMap(),view=new Matrix4(),now=new Matrix4()
  let serial=0,origin=0,primary
  function pose(object,camera){
    // Auxiliary cameras may share this pipeline, never its exposure history.
    if(camera!==primary)return object.matrixWorld
    let data=poses.get(object)
    if(!data){
      data={last:new Matrix4(),transform:new Matrix4(),n:-1}
      poses.set(object,data)
    }
    if(data.n!==serial){
      const old=data.n===serial-1
      // Most objects carry the tile translation in matrixWorld. Compute-
      // generated roots and mountain vertices carry it in positionLocal.
      if(old&&object.userData.bakedOrigin)data.last.elements[14]+=data.origin-origin
      data.transform.multiplyMatrices(view,old?data.last:object.matrixWorld)
      data.origin=origin
      data.last.copy(object.matrixWorld)
      data.n=serial
    }
    return data.transform
  }
  function start(camera,cut,offset){
    primary=camera
    origin=offset
    now.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    if(cut)view.copy(now)
    serial++
  }
  function end(corridor){
    // A district can be completely behind a ridge for one exposure.
    // The hidden mesh had no uniform update. Remember where it was
    // for the next frame, including rebases and the boats' heave.
    if(corridor)for(const {group,district} of corridor.values()){
      if(!group.visible||!district)continue
      for(const mesh of district){
        if(mesh.visible&&mesh.layers.mask===0&&mesh.geometry.userData.strips)pose(mesh,primary)
      }
    }
    view.copy(now)
  }
  return {start,pose,end}
}
