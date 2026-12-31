// Run inside the game page. Check the bound GPU textures, since the
// requested preset alone cannot detect a smaller allocation or resize.
export function liveCharts(){
  const {rt,quality}=window.endlessRoad
  const {renderer,cube,sun,light,views}=rt.world
  const size=map=>{
    const {width,height,depthOrArrayLayers}=renderer.backend.get(map).texture
    return [width,height,depthOrArrayLayers]
  }
  return {quality,compact:views.compact,scale:rt.profile.scale,
    cube:size(cube.texture),sun:size(sun.levels[1].node.value),sky:size(light.skyChart.value)}
}

export function requireDesktopHigh(charts){
  const {quality,compact,scale,cube,sun,sky}=charts
  if(quality!=='high'||compact||scale!==1||cube[0]!==512||cube[1]!==512||cube[2]!==6||
      sun[0]!==4096||sun[1]!==4096||sky[0]!==5120||sky[1]!==2400){
    throw Error('Desktop High texture mismatch '+JSON.stringify(charts))
  }
}
