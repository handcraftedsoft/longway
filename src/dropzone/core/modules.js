// Drop Zone integration stub: core
// Vite glob keeps the build working before the other branches are merged.
const optional=import.meta.glob(['../fx/index.js','../hud/index.js'])

export async function loadOptionalModules(context){
  const loaded={fx:null,hud:null}
  const fxLoader=optional['../fx/index.js']
  const hudLoader=optional['../hud/index.js']
  if(fxLoader){
    try{
      const mod=await fxLoader()
      loaded.fx=await mod.createFx(context)
    }catch(error){
      console.warn('Drop Zone FX module failed to load',error)
    }
  }
  if(hudLoader){
    try{
      const mod=await hudLoader()
      loaded.hud=await mod.createHud(context)
    }catch(error){
      console.warn('Drop Zone HUD module failed to load',error)
    }
  }
  return loaded
}
