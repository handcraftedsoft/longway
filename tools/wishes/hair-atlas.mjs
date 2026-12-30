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
  const margin=24 // generous column bleed guard in supersampled px
  const rootY=cfg.rootY*SH
  const tipY=cfg.tipY*SH
  const yStart=Math.max(0,Math.floor(rootY))
  const yEnd=Math.min(SH-1,Math.ceil(tipY))
  const len=Math.max(1,tipY-rootY)

  for(let y=yStart;y<=yEnd;y++){
    const t=(y-rootY)/len // 0 root -> 1 tip
    // Cohesive S-wave / loose-ringlet curl with subtle organic secondary wobble
    const ampEnv=0.22+0.78*Math.pow(t,0.75)
    const lockWave=Math.sin(t*cfg.lockFreq*Math.PI*2+cfg.lockPhase)*cfg.lockAmp*COL*ampEnv
    const curlLoop=Math.cos(t*cfg.lockFreq*Math.PI*4+cfg.lockPhase*1.3)*cfg.lockAmp*0.26*COL*ampEnv
    const subWave=Math.sin(t*cfg.waveFreq*Math.PI*2+cfg.wavePhase)*cfg.waveAmp*COL*(0.2+0.8*t)
    // Natural lock convergence toward curled pointed tips (never straight broom columns)
    const converge=1-cfg.converge*Math.pow(t,1.35)
    const localU=cfg.clumpCenter+(cfg.uOffset*converge)+cfg.drift*t*t
    let cx=x0+localU*COL+lockWave+curlLoop+subWave
    // C-infinity smooth tanh clamp keeps every curly strand inside column margins with zero elbow kinks
    const colMid=x0+COL*0.5
    const colHalf=COL*0.5-margin
    cx=colMid+Math.tanh((cx-colMid)/colHalf)*colHalf

    const rootFade=Math.min(1,t/(cfg.solidRoot?0.12:0.18))
    const tipFade=Math.pow(Math.max(0,Math.min(1,(1-t)/0.34)),1.15)
    const tipTaper=1-Math.pow(Math.max(0,(t-0.28)/0.72),1.28)
    const halfW=Math.max(0.32,cfg.width*SS*(0.66+0.34*Math.sin(t*Math.PI*0.85))*tipTaper)
    const covY=rootFade*tipFade*cfg.opacity
    // Natural blonde melanin gradient: deeper warm honey root -> sunlit champagne tips
    const colTone=Math.min(1,cfg.shade*(0.76+0.28*Math.pow(t,0.68)))

    const xi0=Math.max(x0+4,Math.floor(cx-halfW-1.2))
    const xi1=Math.min(x0+COL-5,Math.ceil(cx+halfW+1.2))
    for(let x=xi0;x<=xi1;x++){
      const d=Math.abs(x-cx)
      const profile=Math.max(0,1-Math.pow(d/(halfW+0.42),2.1))
      if(profile<=0.002)continue
      const a=Math.min(1,profile*covY)
      // Crisp cylindrical cross-section per hair fiber (dark furrow at edges, bright specular ridge at center ->
      // preserves individual fine strand definition instead of averaging 200 strands into flat paste!)
      const uNorm=Math.min(1,d/Math.max(0.35,halfW))
      const cyl=0.34+0.66*Math.sqrt(Math.max(0,1-uNorm*uNorm))
      const idx=y*SW+x
      const prevA=aBuf[idx]
      const outA=a+prevA*(1-a)
      if(outA>1e-5){
        // Front-most strand (sorted back-to-front by depth!) dominates R/G/B cleanly without grey-soup averaging!
        const wNew=Math.min(1,a*(0.82+0.18*cyl)/Math.max(0.18,outA))
        const wOld=1-wNew
        rBuf[idx]=colTone*cyl*wNew+rBuf[idx]*wOld
        gBuf[idx]=cfg.depth*(0.45+0.55*cyl)*wNew+gBuf[idx]*wOld
        bBuf[idx]=cfg.shift*wNew+bBuf[idx]*wOld
        aBuf[idx]=outA
      }
    }
  }
}

const specs=[
  // Col 0: Balanced 4-sub-lock fine silky fibers (~210 crisp cylindrical strands: full upper coverage + fine individual fiber grooves & feathery tips!)
  {count:210,clumps:4,spread:0.130,baseW:0.66,wVar:0.17,lockAmp:0.085,lockFreq:1.22,waveAmp:0.027,converge:0.55,tipMin:0.34,tipMax:0.99,rootMax:0.09,solidRoot:0.65,opMin:0.88,opMax:0.98,flyaways:28},
  // Col 1: Mid buoyant fine-strand curly lock (~175 crisp fibers with rich strand grooves & feathery tapered tips)
  {count:175,clumps:4,spread:0.125,baseW:0.60,wVar:0.16,lockAmp:0.095,lockFreq:1.30,waveAmp:0.031,converge:0.51,tipMin:0.29,tipMax:0.99,rootMax:0.11,solidRoot:0.56,opMin:0.84,opMax:0.97,flyaways:28},
  // Col 2: Airy sunlit curly outer tendrils (~98 whisper-thin separate curved hairs for silky translucent volume)
  {count:98,clumps:3,spread:0.185,baseW:0.44,wVar:0.13,lockAmp:0.105,lockFreq:1.32,waveAmp:0.038,converge:0.38,tipMin:0.24,tipMax:0.98,rootMax:0.14,solidRoot:0.14,opMin:0.74,opMax:0.95,flyaways:26},
  // Col 3: Gossamer backlit golden halo filaments & forehead baby wisps (~60 ultra-fine curled hairs)
  {count:60,clumps:2,spread:0.220,baseW:0.34,wVar:0.11,lockAmp:0.110,lockFreq:1.28,waveAmp:0.044,converge:0.24,tipMin:0.24,tipMax:0.98,rootMax:0.16,solidRoot:0.05,opMin:0.66,opMax:0.92,flyaways:26}
]

for(let c=0;c<4;c++){
  const rand=rng(202607+c*104729)
  const sp=specs[c]
  const lockPhase=rand()*Math.PI*2
  const centers=Array.from({length:sp.clumps},(_,k)=>{
    const t=sp.clumps===1?0.5:k/(sp.clumps-1)
    return (c<2?0.23+t*0.54:0.25+t*0.50)+(rand()-0.5)*0.03
  })
  const clumpPhase=centers.map(()=>lockPhase+(rand()-0.5)*0.55)
  const strands=[]

  for(let i=0;i<sp.count;i++){
    const ci=i%sp.clumps
    const depth=0.14+0.86*(i/Math.max(1,sp.count-1))
    const g=(rand()+rand()+rand())/3-0.5 // concentrated around bundle core
    const isSolidRoot=rand()<sp.solidRoot
    strands.push({
      clumpCenter:centers[ci],
      uOffset:g*sp.spread*2.2,
      rootY:isSolidRoot?0:rand()*sp.rootMax,
      solidRoot:isSolidRoot,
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
      shade:0.42+0.58*rand(),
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
      width:0.38+rand()*0.24,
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
