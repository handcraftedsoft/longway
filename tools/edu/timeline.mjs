// Times in seconds. Each start includes the short dissolve over the
// final frame of the previous shot.
const edit=[
  ['opening',13,'The Southern Alps in a browser'],['deep',10],
  ['mapLand',7,'Survey, road and chip seal'],['linz',10],['grid',11],['ridge',12],['route',11],['street',10],['chip',10],
  ['mapAir',6,'Air, light and the hidden sun'],['haze',11],['compare',12],['sightline',12],['sun',12],
  ['mapCar',6,'The 912, reflections and instruments'],['shell',10],['front',10],['cube',11],['coat',11],['angle',10],['mirror',11],['dials',10],
  ['mapLens',6,'Pine needles, pixels and the shutter'],['forest',10],['tree',10],['samples',12],['history',10],['spin',11],['wheel',10],
  ['mapSound',6,'Gears, the driver and the flat-four'],['gears',11],['lever',11],['mount',11],['engine',10],['concert',11],
  ['stack',17,'Rebuilding the opening frame'],
  ['cockpit',9,'Back on the road'],['chase',8],['drone',10],['end',10]
]
let clock=0
export const scenes=edit.map(([key,duration,chapter])=>{
  const start=clock
  clock+=duration
  return {key,duration,start,end:clock,chapter}
})
export const length=clock
export const chapters=scenes.filter(s=>s.chapter)
// Times relative to the 'engine' cut. Centre each excerpt on the same
// part of the sound bank used for the magnified waveform in the picture.
export const solos=['low','cruise','pulling','high'].map((name,i)=>({name,start:1.2+i*2,duration:1.96}))
export function tc(seconds){
  return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(Math.floor(seconds)%60).padStart(2,'0')
}
