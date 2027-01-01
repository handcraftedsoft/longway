// Chapter integration helpers. CORE owns the persistent group, floating
// origin and terrain swap; FX only maps positions into that space.

export function isChapterContext(context){
  return context?.scene?.name==='dz-core-persistent'
}

function chapterRebased(context){
  const group=context?.scene
  const p=group?.position
  if(!p)return false
  return Math.abs(p.x)>1e-4||Math.abs(p.y)>1e-4||Math.abs(p.z)>1e-4
}

export function chapterRenderPosition(position,state,context){
  const chapter=isChapterContext(context)
  // CORE keeps rebasing until the terrain world is actually swapped in.
  // sceneMode can already say terrain while the group is still shifted,
  // and mapping through toRender then would subtract the origin twice.
  if(chapter&&(state?.sceneMode!=='terrain'||chapterRebased(context))){
    return {x:position[0],y:position[1],z:position[2]}
  }
  const rendered=context?.toRender?.(position)
  if(rendered)return rendered
  return {x:position[0],y:position[1],z:position[2]}
}
