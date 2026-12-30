// Self-made procedural multi-strand hair-card texture atlas generator (CC0 / original).
// Produces public/textures/hair-cards.webp (1024x1024 RGBA) with 4 silky coherent hair lock columns:
//   Col 0 (u 0.00..0.25): Dense inner silky volume lock (~95 fine coherent strands)
//   Col 1 (u 0.25..0.50): Mid flowing wavy curly lock (~70 fine strands + silky wisps)
//   Col 2 (u 0.50..0.75): Airy wind-separated lock (~48 fine strands, sunlit backlit gaps)
//   Col 3 (u 0.75..1.00): Delicate flyaway / backlit halo wisps (~26 fine hairs)
//
// Channels:
//   R = per-strand melanin / luminance variation (root honey -> mid golden -> pale sunlit tips)
//   G = strand depth / micro self-occlusion (back strands darker, surface strands bright)
//   B = per-strand tangent shift & flow angle jitter (Marschner R/TRT highlight sparkle breakup)
//   A = 2x supersampled crisp anti-aliased strand alpha (feathered root, staggered sharp tips, zero box edges)
import sharp from 'sharp'
import {mkdirSync} from 'node:fs'

const W=1024,H=1024,SS=2
const SW=W*SS,SH=H*SS
const COL=SW/4 // 512px per column at 2x supersample

function rng(seed){
  let a=seed>>>0
  return ()=>{
    a=(a+0x6D2B79F5)>>>0
    let t=Math.imul(a^(a>>>15),1|a)
    t=(t+Math.imul(t^(t>>>7),61|t))^t
    return ((t^(t>>>14))>>>0)/4294967296
  }
}

const rBuf=new Float32Array(SW*SH)
const gBuf=new Float32Array(SW*SH)
const bBuf=new Float32Array(SW*SH)
const aBuf=new Float32Array(SW*SH)

function drawStrand(colIdx,cfg){
  const x0=colIdx*COL
  const margin=14 // strict column bleed guard in supersampled px
  const rootY=cfg.rootY*SH
  const tipY=cfg.tipY*SH
  const yStart=Math.max(0,Math.floor(rootY))
  const yEnd=Math.min(SH-1,Math.ceil(tipY))
  const len=Math.max(1,tipY-rootY)

  for(let y=yStart;y<=yEnd;y++){
    const t=(y-rootY)/len // 0 root -> 1 tip
    // Cohesive lock S-wave + gentle natural curl + tip taper pull toward clump centerline
    const lockWave=Math.sin(t*cfg.lockFreq*Math.PI*2+cfg.lockPhase)*cfg.lockAmp*COL*(0.15+0.85*t)
    const subWave=Math.sin(t*cfg.waveFreq*Math.PI*2+cfg.wavePhase)*cfg.waveAmp*COL*(0.2+0.8*t)
    // Natural lock convergence toward pointed tip (strands softly gather instead of fanning out like a box!)
    const converge=1-cfg.converge*Math.pow(t,1.5)
    const localU=cfg.clumpCenter+(cfg.uOffset*converge)+cfg.drift*t*t
    let cx=x0+localU*COL+lockWave+subWave
    // Smoothly soft-clamp inside column margin so ZERO strands are ever cut mid-curve
    const lo=x0+margin,hi=x0+COL-margin
    if(cx<lo)cx=lo+(cx-lo)*0.12
    if(cx>hi)cx=hi+(cx-hi)*0.12
    if(cx<x0+4||cx>x0+COL-4)continue

    const rootFade=Math.min(1,t/0.065)
    const tipFade=Math.min(1,(1-t)/0.09)
    const tipTaper=1-Math.pow(Math.max(0,(t-0.48)/0.52),1.6)
    const halfW=Math.max(0.55,cfg.width*SS*(0.65+0.35*Math.sin(t*Math.PI*0.85))*tipTaper)
    const covY=rootFade*tipFade*cfg.opacity
    // Natural blonde melanin gradient: warmer deeper honey near root, brighter golden toward tips
    const colTone=Math.min(1,cfg.shade*(0.76+0.28*Math.pow(t,0.75)))

    const xi0=Math.max(x0+2,Math.floor(cx-halfW-1.5))
    const xi1=Math.min(x0+COL-3,Math.ceil(cx+halfW+1.5))
    for(let x=xi0;x<=xi1;x++){
      const d=Math.abs(x-cx)
      const profile=Math.max(0,1-Math.pow(d/(halfW+0.75),2.0))
      if(profile<=0.002)continue
      const a=Math.min(1,profile*covY)
      const cyl=0.84+0.16*(1-Math.min(1,d/Math.max(0.45,halfW)))
      const idx=y*SW+x
      const prevA=aBuf[idx]
      const outA=a+prevA*(1-a)
      if(outA>1e-5){
        const wNew=a/outA
        const wOld=(prevA*(1-a))/outA
        rBuf[idx]=colTone*cyl*wNew+rBuf[idx]*wOld
        gBuf[idx]=cfg.depth*cyl*wNew+gBuf[idx]*wOld
        bBuf[idx]=cfg.shift*wNew+bBuf[idx]*wOld
        aBuf[idx]=outA
      }
    }
  }
}

const specs=[
  // Col 0: Dense silky volume lock (~96 fine strands across 3 tight coherent sub-bundles)
  {count:96,clumps:3,spread:0.20,baseW:1.85,wVar:0.85,lockAmp:0.042,lockFreq:0.85,waveAmp:0.018,converge:0.42,tipMin:0.72,tipMax:0.99,rootMax:0.04,opMin:0.72,opMax:0.98,flyaways:10},
  // Col 1: Mid flowing wavy curly lock (~72 fine strands, pronounced graceful S-wave + wispy tips)
  {count:72,clumps:3,spread:0.18,baseW:1.65,wVar:0.75,lockAmp:0.068,lockFreq:1.10,waveAmp:0.025,converge:0.48,tipMin:0.62,tipMax:0.98,rootMax:0.06,opMin:0.68,opMax:0.96,flyaways:12},
  // Col 2: Airy wind-separated sunlit lock (~52 fine strands, clean sky slits between 3 airy sub-wisps)
  {count:52,clumps:3,spread:0.15,baseW:1.40,wVar:0.65,lockAmp:0.072,lockFreq:1.15,waveAmp:0.032,converge:0.35,tipMin:0.55,tipMax:0.98,rootMax:0.09,opMin:0.64,opMax:0.94,flyaways:12},
  // Col 3: Ultra-fine backlit flyaway halo wisps (~28 delicate sunlit hairs)
  {count:28,clumps:2,spread:0.24,baseW:1.05,wVar:0.45,lockAmp:0.065,lockFreq:1.05,waveAmp:0.042,converge:0.18,tipMin:0.42,tipMax:0.97,rootMax:0.14,opMin:0.55,opMax:0.88,flyaways:12}
]

for(let c=0;c<4;c++){
  const rand=rng(202607+c*104729)
  const sp=specs[c]
  const lockPhase=rand()*Math.PI*2
  // Sub-bundle centers evenly placed inside [0.24..0.76]
  const centers=Array.from({length:sp.clumps},(_,k)=>{
    const t=sp.clumps===1?0.5:k/(sp.clumps-1)
    return 0.25+t*0.50+(rand()-0.5)*0.04
  })
  const clumpPhase=centers.map(()=>lockPhase+(rand()-0.5)*0.55)
  const strands=[]

  // Add subtle soft inner filler glow ONLY in Col 0/1 core so base volume never looks sparse when backlit
  if(c<=1){
    for(let b=0;b<14;b++){
      const ci=b%sp.clumps
      strands.push({
        clumpCenter:centers[ci],
        uOffset:(rand()-0.5)*sp.spread*1.2,
        rootY:rand()*0.03,
        tipY:0.62+rand()*0.26,
        width:sp.baseW*2.2,
        lockAmp:sp.lockAmp,lockFreq:sp.lockFreq,lockPhase,
        waveAmp:sp.waveAmp*0.6,waveFreq:0.9+rand()*0.5,wavePhase:clumpPhase[ci],
        converge:sp.converge+0.12,
        drift:(rand()-0.5)*0.03,
        shade:0.62+0.18*rand(),
        depth:0.15+0.20*rand(),
        shift:0.35+0.30*rand(),
        opacity:c===0?0.42:0.28
      })
    }
  }

  for(let i=0;i<sp.count;i++){
    const ci=i%sp.clumps
    const depth=0.25+0.75*(i/Math.max(1,sp.count-1))
    const g=(rand()+rand()+rand())/3-0.5 // concentrated around bundle core
    strands.push({
      clumpCenter:centers[ci],
      uOffset:g*sp.spread*2.2,
      rootY:rand()*sp.rootMax,
      tipY:sp.tipMin+rand()*(sp.tipMax-sp.tipMin),
      width:sp.baseW+(rand()-0.45)*sp.wVar,
      lockAmp:sp.lockAmp*(0.85+0.30*rand()),
      lockFreq:sp.lockFreq*(0.92+0.16*rand()),
      lockPhase,
      waveAmp:sp.waveAmp*(0.6+0.8*rand()),
      waveFreq:1.0+rand()*1.1,
      wavePhase:clumpPhase[ci]+(rand()-0.5)*0.9,
      converge:sp.converge*(0.7+0.6*rand()),
      drift:(rand()-0.5)*0.055,
      shade:0.62+0.38*rand(),
      depth,
      shift:0.10+0.80*rand(),
      opacity:sp.opMin+rand()*(sp.opMax-sp.opMin)
    })
  }

  // Delicate flyaway outer hairs gently drifting off the main lock wave (never harsh zig-zags)
  for(let f=0;f<sp.flyaways;f++){
    const side=f%2===0?-1:1
    strands.push({
      clumpCenter:0.5+side*(0.16+rand()*0.18),
      uOffset:(rand()-0.5)*0.08,
      rootY:0.04+rand()*0.22,
      tipY:0.50+rand()*0.46,
      width:0.85+rand()*0.65,
      lockAmp:sp.lockAmp*(0.95+0.35*rand()),
      lockFreq:sp.lockFreq*(0.85+0.30*rand()),
      lockPhase:lockPhase+(rand()-0.5)*0.8,
      waveAmp:sp.waveAmp*(1.2+0.8*rand()),
      waveFreq:1.1+rand()*1.0,
      wavePhase:rand()*Math.PI*2,
      converge:0.05,
      drift:side*(0.06+rand()*0.10),
      shade:0.78+0.22*rand(),
      depth:0.82+0.18*rand(),
      shift:0.08+0.84*rand(),
      opacity:0.52+0.34*rand()
    })
  }

  strands.sort((a,b)=>a.depth-b.depth)
  for(const s of strands)drawStrand(c,s)
}

const out=Buffer.alloc(W*H*4)
for(let y=0;y<H;y++){
  for(let x=0;x<W;x++){
    let r=0,g=0,b=0,a=0,wSum=0
    for(let dy=0;dy<SS;dy++){
      for(let dx=0;dx<SS;dx++){
        const idx=(y*SS+dy)*SW+(x*SS+dx)
        const sa=aBuf[idx]
        a+=sa
        if(sa>1e-5){
          r+=rBuf[idx]*sa
          g+=gBuf[idx]*sa
          b+=bBuf[idx]*sa
          wSum+=sa
        }
      }
    }
    const alpha=a/(SS*SS)
    const o=(y*W+x)*4
    if(wSum>1e-5){
      out[o]=Math.round(Math.min(1,r/wSum)*255)
      out[o+1]=Math.round(Math.min(1,g/wSum)*255)
      out[o+2]=Math.round(Math.min(1,b/wSum)*255)
    }else{
      out[o]=206;out[o+1]=148;out[o+2]=128
    }
    out[o+3]=Math.round(Math.min(1,alpha)*255)
  }
}

mkdirSync('public/textures',{recursive:true})
mkdirSync('.cache/hair-interior',{recursive:true})
await sharp(out,{raw:{width:W,height:H,channels:4}})
  .webp({quality:94,alphaQuality:96,effort:5})
  .toFile('public/textures/hair-cards.webp')

const preview=Buffer.alloc(W*H*3)
for(let i=0;i<W*H;i++){
  const a=out[i*4+3]/255
  const tone=out[i*4]/255
  const occ=out[i*4+1]/255
  const hr=Math.min(255,Math.round((0.92*tone*(0.52+0.48*occ))*255))
  const hg=Math.min(255,Math.round((0.76*tone*(0.48+0.52*occ))*255))
  const hb=Math.min(255,Math.round((0.46*tone*(0.44+0.56*occ))*255))
  preview[i*3]=Math.round(hr*a+20*(1-a))
  preview[i*3+1]=Math.round(hg*a+22*(1-a))
  preview[i*3+2]=Math.round(hb*a+28*(1-a))
}
await sharp(preview,{raw:{width:W,height:H,channels:3}})
  .jpeg({quality:93})
  .toFile('.cache/hair-interior/hair-cards-preview.jpg')

console.log('regenerated public/textures/hair-cards.webp')
