// Shared by the scenery worker and the fixed-step contact survey.
// Leave the gap in the railing at the boat landing clear of ironwork.
export const lamps=compact=>Array.from({length:17},(_,i)=>{
  const u=389+23.4*i,seed=Math.round(u)
  const byOven=!compact&&seed===483
  return {u:byOven?478.6:u,off:compact?4.81:byOven?4.94:4.771,seed}
})
export const alleys=compact=>compact?[424,492,636,682]:[384,418,452,486,518,544,596,630,666,704,742]
export const firstStep=8.453
export const parking=[
  [1331.5,10.4,.54,0xc7baab,4,false],
  [1336.5,12.6,.50,0x56604d,0,false],
  [1341.8,14.8,.46,0x621f1c,3,true],
  [1347.2,17.0,.42,0x34404e,2,false],
  [1334.5,16.8,.48,0xc99c4a,0,true],
  [1340.5,19.0,.44,0x4c6252,1,true],
  [1347.0,21.2,.40,0xdfd6c3,2,true]
]
export const parkedSize=style=>({length:style===1?4.30:style===2?3.86:4.02,width:style===2?1.652:1.616})
