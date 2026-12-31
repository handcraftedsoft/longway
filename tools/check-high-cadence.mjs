// Validate the primary render target on *each* exposure, in addition to
// the canvas and the regular cadence gate. A native canvas or a native
// sample at each one-second checkpoint can conceal adaptive rescaling.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

export function desktopCadence(trace){
  const {width,height,quality,samples,duration,seconds,acquired,overwrites}=trace
  if(!samples?.length||!seconds?.length||!(duration>0))throw Error('Empty drive')
  const sizes={},gpu=[]
  let native=0,previous=0,maxGap=0
  for(const row of samples){
    const key=row.width+'x'+row.height
    sizes[key]=(sizes[key]??0)+1
    if(row.width===1920&&row.height===1080&&row.scale===1&&row.cube>=512&&row.quality==='high')native++
    if(!Number.isFinite(row.t)||row.t<previous||row.t>duration)throw Error('Invalid exposure time')
    maxGap=Math.max(maxGap,row.t-previous)
    previous=row.t
    if(Number.isFinite(row.gpu))gpu.push(row.gpu)
  }
  maxGap=Math.max(maxGap,duration-previous)
  gpu.sort((a,b)=>a-b)
  const gpu95=gpu[Math.round(.95*(gpu.length-1))]
  const total=samples.length,missed=seconds.at(-1).dropped
  const fps=1000*acquired/duration
  const nativeHigh=width===1920&&height===1080&&quality==='high'&&native===total
  const holds=nativeHigh&&acquired===total&&overwrites===0&&missed===0&&
    total>=240&&fps>=23.85&&maxGap<=65&&gpu95<=41.7
  return {native,total,nativePct:100*native/total,sizes,fps,maxGap,missed,overwrites,
    gpu50:gpu[Math.round(.5*(gpu.length-1))],gpu95,holds}
}

if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(process.argv.length<3)throw Error('Pass one or more tools/performance.mjs trace paths')
  for(const file of process.argv.slice(2)){
    const result=desktopCadence(JSON.parse(readFileSync(file)))
    console.log(file,JSON.stringify(result))
    if(!result.holds)process.exitCode=1
  }
}
