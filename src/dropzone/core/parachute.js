import * as T from 'three/webgpu'

// Placeholder canopy. FX replaces the cloth when that module loads.
export function createPlaceholderChute(scene){
  const group=new T.Group()
  group.name='dz-core-chute-placeholder'
  const canopy=new T.Mesh(
    new T.SphereGeometry(3.4,20,12,0,Math.PI*2,0,Math.PI*.55),
    new T.MeshStandardMaterial({color:0xf0efe8,roughness:.7,side:T.DoubleSide})
  )
  canopy.position.y=6.2
  group.add(canopy)
  const lineMat=new T.LineBasicMaterial({color:0xd9d3c5})
  for(let i=0;i<8;i++){
    const a=i/8*Math.PI*2
    const geo=new T.BufferGeometry().setFromPoints([
      new T.Vector3(Math.cos(a)*3.1,6.1,Math.sin(a)*3.1),
      new T.Vector3(0,.2,0)
    ])
    group.add(new T.Line(geo,lineMat))
  }
  group.visible=false
  scene.add(group)
  return {
    group,
    update(state,toRender){
      // Drop Zone integration stub: fx — FX owns the canopy, and this
      // update would otherwise re-show the placeholder every frame.
      if(group.userData.replacedByFx){
        group.visible=false
        return
      }
      const chute=state.chute
      const open=chute.state==='deploying'||chute.state==='open'||chute.state==='landed'||chute.state==='cutaway'
      group.visible=open
      if(!open)return
      const pos=chute.position||state.playerPosition
      const render=toRender(pos)
      group.position.copy(render)
      const inflate=chute.state==='deploying'?Math.max(.15,chute.progress):1
      canopy.scale.setScalar(inflate)
    },
    dispose(){scene.remove(group)}
  }
}
