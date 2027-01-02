// Centralized A/B feature flags for the Endless Road realism simulation experiment.
// Defaults to all three realism features ON on this experiment branch, while
// supporting granular URL toggles (?simPhysics=0|1, ?simAudio=0|1, ?simParticles=0|1,
// ?realism=0|1, ?wet=0|1, ?simWorker=0|1) and live runtime toggling in Settings.

function parseBool(params,keys,fallback){
  if(!params)return fallback
  for(const key of keys){
    if(!params.has(key))continue
    const raw=String(params.get(key)||'').trim().toLowerCase()
    if(raw==='0'||raw==='false'||raw==='off'||raw==='no')return false
    if(raw===''||raw==='1'||raw==='true'||raw==='on'||raw==='yes')return true
  }
  return fallback
}

export function parseRealismFlags(params){
  const master=parseBool(params,['realism','sim'],true)
  return {
    physics:parseBool(params,['simPhysics','physics'],master),
    audio:parseBool(params,['simAudio','engineSound','audioSim'],master),
    particles:parseBool(params,['simParticles','particles'],master),
    wet:parseBool(params,['wet','wetRoad'],false),
    worker:parseBool(params,['simWorker','worker'],true)
  }
}

export function realismQuery(flags){
  const q=new URLSearchParams()
  q.set('simPhysics',flags.physics?'1':'0')
  q.set('simAudio',flags.audio?'1':'0')
  q.set('simParticles',flags.particles?'1':'0')
  if(flags.wet)q.set('wet','1')
  if(flags.worker===false)q.set('simWorker','0')
  return q.toString()
}
