// Runs real-time Desktop High driving benchmarks (tools/performance.mjs, N=12s, PIPELINES=1)
// across Harbour, Porto Lario Quay, Silver Forest, and Passo delle Torri (Driver & Chase),
// aggregates cadence + GPU/CPU/pipeline metrics, and generates a dated frame-time chart SVG/PNG.
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import {desktopCadence} from './check-high-cadence.mjs'

const TAG=process.argv[2]||'baseline'
const URL_BASE=process.env.URL_BASE||'http://127.0.0.1:4321/'
const N=process.env.N||'12'
const OUT_DIR=process.env.OUT_DIR||path.join(process.env.HOME,'x_progress/gpu_exp')
const FILTER=process.env.ONLY?new Set(process.env.ONLY.split(',')):null

const CASES=[
  {id:'harbour-driver', name:'Harbour (710-780m) Driver',  query:'car=targa&color=1&branch=harbour&u=710&view=2&quality=high&intro=0&rolling&cruise=1'},
  {id:'harbour-chase',  name:'Harbour (710-780m) Chase',   query:'car=targa&color=1&branch=harbour&u=710&view=1&quality=high&intro=0&rolling&cruise=1'},
  {id:'porto-driver',   name:'Porto Lario (455m) Driver',  query:'car=targa&color=1&branch=harbour&u=455&view=2&quality=high&intro=0&rolling&cruise=1'},
  {id:'porto-chase',    name:'Porto Lario (455m) Chase',   query:'car=targa&color=1&branch=harbour&u=455&view=1&quality=high&intro=0&rolling&cruise=1'},
  {id:'forest-driver',  name:'Silver Forest (16600m) Driver', query:'car=targa&color=1&s=16600&view=2&quality=high&intro=0&rolling&cruise=1'},
  {id:'forest-chase',   name:'Silver Forest (16600m) Chase',  query:'car=targa&color=1&s=16600&view=1&quality=high&intro=0&rolling&cruise=1'},
  {id:'pass-driver',    name:'Passo Torri (1140m) Driver', query:'car=targa&color=1&branch=pass&u=1140&view=2&quality=high&intro=0&rolling&cruise=1'},
  {id:'pass-chase',     name:'Passo Torri (1140m) Chase',  query:'car=targa&color=1&branch=pass&u=1140&view=1&quality=high&intro=0&rolling&cruise=1'},
].filter(c=>!FILTER||FILTER.has(c.id))

function q(arr,p){
  const a=arr.filter(Number.isFinite).sort((x,y)=>x-y)
  return a.length?a[Math.round(p*(a.length-1))]:0
}
function avg(arr){
  const a=arr.filter(Number.isFinite)
  return a.length?a.reduce((s,v)=>s+v,0)/a.length:0
}

const results={}
for(const c of CASES){
  const traceName=`${TAG}-${c.id}`
  console.log(`\n>>> [${TAG}] ${c.name}`)
  const r=spawnSync(process.execPath,['tools/performance.mjs'],{
    env:{...process.env,URL_BASE,W:'1920',N,NAME:traceName,PIPELINES:'1',QUERY:c.query},
    stdio:'inherit'
  })
  if(r.status!==0)throw new Error(`performance.mjs failed on ${c.id} (status ${r.status})`)
  const trace=JSON.parse(fs.readFileSync(`.cache/bench/${traceName}.json`,'utf8'))
  const cad=desktopCadence(trace)
  const gpus=trace.samples.map(s=>s.gpu)
  const cpus=trace.samples.map(s=>s.cpu)
  const periods=trace.samples.slice(1).map((s,i)=>s.t-trace.samples[i].t)
  const sync=(trace.pipelines||[]).filter(p=>!p.method.endsWith('Async'))
  results[c.id]={
    id:c.id,name:c.name,traceFile:`.cache/bench/${traceName}.json`,
    fps:+cad.fps.toFixed(2),holds:cad.holds,nativePct:cad.nativePct,
    missed:cad.missed,overwrites:cad.overwrites,
    maxGap:+cad.maxGap.toFixed(1),p95Gap:+q(periods,0.95).toFixed(1),
    gpuAvg:+avg(gpus).toFixed(2),gpuP50:+q(gpus,0.5).toFixed(2),gpuP95:+q(gpus,0.95).toFixed(2),gpuMax:+q(gpus,1).toFixed(2),
    cpuAvg:+avg(cpus).toFixed(2),cpuP50:+q(cpus,0.5).toFixed(2),cpuP95:+q(cpus,0.95).toFixed(2),
    drawsAvg:+avg(trace.samples.map(s=>s.draws)).toFixed(1),
    pipelinesTotal:(trace.pipelines||[]).length,
    syncPipelines:sync.length,
    syncEvents:sync.map(e=>({s:+e.s.toFixed(1),mesh:e.mesh,material:e.material,vertices:e.vertices,label:e.label})),
    longTasks:(trace.longTasks||[]).length,
    gpuSeries:gpus.map(x=>Number.isFinite(x)?+x.toFixed(2):0),
    cpuSeries:cpus.map(x=>Number.isFinite(x)?+x.toFixed(2):0),
  }
}

fs.mkdirSync(OUT_DIR,{recursive:true})
const summaryPath=path.join(OUT_DIR,`20270101-bench-${TAG}.json`)
fs.writeFileSync(summaryPath,JSON.stringify({tag:TAG,timestamp:new Date().toISOString(),results},null,2)+'\n')

// Render a crisp frame-time chart PNG for all cases in this run
const cols=2,rows=Math.ceil(CASES.length/cols),cw=760,ch=220,pad=24
const W=cols*cw+(cols+1)*pad,H=rows*ch+(rows+1)*pad+50
let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">`
svg+=`<rect width="${W}" height="${H}" fill="#111318"/>`
svg+=`<text x="${pad}" y="34" fill="#eef1f6" font-family="system-ui,sans-serif" font-size="22" font-weight="700">Endless Road GPU Experiment — Frame Timings (${TAG}) — 1920x1080 Native High</text>`
CASES.forEach((c,idx)=>{
  const r=results[c.id]
  const col=idx%cols,row=Math.floor(idx/cols)
  const ox=pad+col*(cw+pad),oy=56+pad+row*(ch+pad)
  const gx=ox+48,gy=oy+34,gw=cw-64,gh=ch-58
  const maxY=48
  svg+=`<rect x="${ox}" y="${oy}" width="${cw}" height="${ch}" rx="8" fill="#181c24" stroke="#2c3340"/>`
  svg+=`<text x="${ox+12}" y="${oy+22}" fill="#e6eaf2" font-family="system-ui,sans-serif" font-size="12" font-weight="600">${r.name} | GPU p50=${r.gpuP50} p95=${r.gpuP95} max=${r.gpuMax}ms | CPU p95=${r.cpuP95}ms | ${r.fps}fps | sync=${r.syncPipelines}</text>`
  // Grid lines (10, 20, 30, 41.7ms budget)
  for(const yVal of [10,20,30,41.7]){
    const y=gy+gh-(yVal/maxY)*gh
    const color=yVal>40?'#e05252':'#2a3140'
    const dash=yVal>40?'4,4':'2,4'
    svg+=`<line x1="${gx}" y1="${y.toFixed(1)}" x2="${gx+gw}" y2="${y.toFixed(1)}" stroke="${color}" stroke-dasharray="${dash}"/>`
    svg+=`<text x="${gx-6}" y="${(y+4).toFixed(1)}" text-anchor="end" fill="${yVal>40?'#f07171':'#8a94a6'}" font-family="monospace" font-size="10">${yVal}ms</text>`
  }
  const poly=(series,stroke)=>{
    if(!series.length)return ''
    const pts=series.map((v,i)=>{
      const x=gx+(i/Math.max(1,series.length-1))*gw
      const y=gy+gh-(Math.min(maxY,v)/maxY)*gh
      return `${x.toFixed(1)},${y.toFixed(1)}`
    }).join(' ')
    return `<polyline fill="none" stroke="${stroke}" stroke-width="1.6" points="${pts}"/>`
  }
  svg+=poly(r.gpuSeries,'#4cc9f0')
  svg+=poly(r.cpuSeries,'#f4a261')
  svg+=`<text x="${gx+gw-140}" y="${gy+14}" fill="#4cc9f0" font-family="monospace" font-size="11">■ GPU ms</text>`
  svg+=`<text x="${gx+gw-70}" y="${gy+14}" fill="#f4a261" font-family="monospace" font-size="11">■ CPU ms</text>`
})
svg+=`</svg>`
const chartPath=path.join(OUT_DIR,`20270101-frametimes-${TAG}.png`)
await sharp(Buffer.from(svg)).png().toFile(chartPath)
console.log('\nSummary table:')
console.table(Object.values(results).map(r=>({
  id:r.id,fps:r.fps,holds:r.holds,gpuAvg:r.gpuAvg,gpuP50:r.gpuP50,gpuP95:r.gpuP95,gpuMax:r.gpuMax,
  cpuP95:r.cpuP95,p95Gap:r.p95Gap,maxGap:r.maxGap,draws:r.drawsAvg,sync:r.syncPipelines
})))
console.log('Saved:',summaryPath)
console.log('Chart:',chartPath)
