// Chapter integration helpers. CORE owns the persistent group, floating
// origin and terrain swap; FX only maps positions into that space.

export function isChapterContext(context){
  return context?.scene?.name==='dz-core-persistent'
}

export function chapterRenderPosition(position,state,context){
  const chapter=isChapterContext(context)
  if(chapter&&state?.sceneMode!=='terrain'){
    // Planet flight rebases the persistent group by -origin, so FX
    // children stay in absolute chapter coordinates.
    return {x:position[0],y:position[1],z:position[2]}
  }
  const rendered=context?.toRender?.(position)
  if(rendered)return rendered
  return {x:position[0],y:position[1],z:position[2]}
}
