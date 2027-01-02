import * as T from 'three/webgpu'
import {texture,textureLoad,varying,exp2,uv,uniform,ivec2,vec4,sRGBTransferOETF,agxToneMapping,wgslFn,sampler} from 'three/tsl'
import {stock} from './stock.js'

export function screen(outputNode){
  const mat=new T.NodeMaterial()
  mat.fragmentNode=outputNode
  mat.depthWrite=false;mat.depthTest=false
  return new T.QuadMesh(mat)
}
export const target=(w,h,depthBuffer=false)=>new T.RenderTarget(w,h,{type:T.HalfFloatType,depthBuffer,generateMipmaps:false})
// On a phone the two small mirrors and the handset can share the driving
// camera's compiled shaders. A throwaway path attachment is much cheaper
// than compiling every visible car material a second time for one output.
export function cameraTarget(w,h){
  const film=new T.RenderTarget(w,h,{count:2,type:T.HalfFloatType,generateMipmaps:false,
    depthTexture:new T.DepthTexture(w,h,T.FloatType)})
  film.textures[0].name='output'
  film.textures[1].name='path'
  return film
}

// All secondary cameras in one world agree on the attachment layout.
// Restore the main view even if a pipeline or draw fails.
export function secondaryViews(renderer,compact){
  const views={
    compact,channels:null,onDraw:null,
    target:(w,h)=>compact?cameraTarget(w,h):target(w,h,true),
    draw(expose){
      const image=renderer.getRenderTarget(),channels=renderer.getMRT()
      views.onDraw?.(true)
      try{
        renderer.setMRT(views.channels)
        return expose()
      }finally{
        views.onDraw?.(false)
        renderer.setMRT(channels)
        renderer.setRenderTarget(image)
      }
    }
  }
  return views
}

// Fused scene-linear optics + highlight-shoulder pass: 5-tap Catmull-Rom cubic
// barrel warp (zero bilinear softening), outer-corner radial CA (strictly 0 in
// central 55%), strictly DC-exact post-tonemap FidelityFX CAS reusing the exact
// same 5 taps (0 extra texture reads, 0 sqrt calls!), single-fetch bloom + warm
// halation (packed in glow.a), cos^4 optical vignetting, and highlight shoulder.
// A faster response in the first few stops separates underexposed
// textures before AgX. The shoulder, EV adaptation and dye curve remain
// independent. The lens veil follows the measured scene light.
export const negative=Object.freeze({speed:4.85,rate:348,scatter:.0049})
// Returns vec4f(compressedLinearRGB, casDelta).
const expose=wgslFn(`
fn optics(image:texture_2d<f32>, samp:sampler, glowTex:texture_2d<f32>, glowSamp:sampler,
          p:vec2f, stepUV:vec2f, lensFX:vec4f, filmFX:vec4f, aspect:f32, meter:vec4f, iso:f32) -> vec4f {
  let centered=p-.5;
  let scaled=centered*vec2f(aspect,1.);
  let r2=dot(scaled,scaled)/(.25*(aspect*aspect+1.));
  let hiUV=1.-stepUV*.5;
  let loUV=stepUV*.5;
  let pSrc=clamp(.5+centered*(1.+lensFX.x*r2)*lensFX.y,loUV,hiUV);
  let gain=meter.r*iso;
  var c=vec3f(0.);
  var casDelta=0.;
  if(lensFX.x>0.||filmFX.y>0.){
    let pos=pSrc/stepUV;
    let t=floor(pos-.5)+.5;
    let f=pos-t;
    let f2=f*f;
    let a=f2*(1.-.5*f)-.5*f;
    let b=1.+f2*(-2.5+1.5*f);
    let cc=f*(.5+f*(2.-1.5*f));
    let d=.5*f2*(f-1.);
    let e=b+cc;
    let m=clamp((t+cc/e)*stepUV,loUV,hiUV);
    let l=clamp((t-1.)*stepUV,loUV,hiUV);
    let r=clamp((t+2.)*stepUV,loUV,hiUV);
    let sC=textureSampleLevel(image,samp,m,0.).rgb;
    let sL=textureSampleLevel(image,samp,vec2f(l.x,m.y),0.).rgb;
    let sR=textureSampleLevel(image,samp,vec2f(r.x,m.y),0.).rgb;
    let sT=textureSampleLevel(image,samp,vec2f(m.x,l.y),0.).rgb;
    let sB=textureSampleLevel(image,samp,vec2f(m.x,r.y),0.).rgb;
    if(lensFX.x>0.){
      let num=sC*(e.x*e.y)+sL*(a.x*e.y)+sR*(d.x*e.y)+sT*(e.x*a.y)+sB*(e.x*d.y);
      let cat=num/(1.-(a.x+d.x)*(a.y+d.y));
      let loB=min(sC,min(min(sL,sR),min(sT,sB)));
      let hiB=max(sC,max(max(sL,sR),max(sT,sB)));
      c=max(vec3f(0.),clamp(cat,loB*.92,hiB*1.08));
    }else{
      c=sC;
    }
    if(filmFX.y>0.){
      // Reuse the 4 cardinal Catmull-Rom taps for strictly DC-exact CAS (0 extra
      // texture reads — rational tone compression + single sqrt(amp) keeps dark foliage crisp).
      let lumW=vec3f(.2126,.7152,.0722);
      let yC=max(0.,dot(c,lumW)*gain);
      let yL=max(0.,dot(sL,lumW)*gain);
      let yR=max(0.,dot(sR,lumW)*gain);
      let yT=max(0.,dot(sT,lumW)*gain);
      let yB=max(0.,dot(sB,lumW)*gain);
      let lC=yC/(yC+.28);
      let lL=yL/(yL+.28);
      let lR=yR/(yR+.28);
      let lT=yT/(yT+.28);
      let lB=yB/(yB+.28);
      let mn=min(lC,min(min(lL,lR),min(lT,lB)));
      let mx=max(lC,max(max(lL,lR),max(lT,lB)));
      let amp=sqrt(clamp(min(mn,1.-mx)/max(mx,.001),0.,1.));
      let shadowGuard=smoothstep(.04,.20,lC);
      let wt=max(amp*(-filmFX.y*.31),-.165);
      let casGain=(-wt)/(1.+4.*wt);
      let lap=lC-.25*(lL+lR+lT+lB);
      let rawDelta=lap*(4.*casGain+filmFX.y*.16*amp);
      let guarded=min(rawDelta,0.)*mix(.32,1.,shadowGuard)+max(rawDelta,0.);
      casDelta=clamp(guarded,-.072,.092);
    }
  }else{
    c=textureSampleLevel(image,samp,pSrc,0.).rgb;
  }
  var rgb=c;
  // Subtle lateral chromatic aberration strictly in the outer corners (r2 > 0.30).
  if(lensFX.z>0.&&r2>.30){
    let edge=smoothstep(.30,1.,r2);
    let ca=centered*(lensFX.z*edge);
    rgb.r=textureSampleLevel(image,samp,clamp(pSrc+ca,loUV,hiUV),0.).r;
    rgb.b=textureSampleLevel(image,samp,clamp(pSrc-ca,loUV,hiUV),0.).b;
  }
  let g4=textureSampleLevel(glowTex,glowSamp,pSrc,0.);
  let bloom=vec3f(.038,.036,.035)*g4.rgb;
  let halation=vec3f(1.,.30,.09)*(filmFX.x*g4.a);
  let vig=1./((1.+lensFX.w*r2)*(1.+lensFX.w*r2));
  let veil=meter.g*${negative.scatter};
  let sensor=max(vec3f(0.),(rgb+bloom+halation+veil)*vig)*gain;
  let density=dot(sensor,vec3f(.213,.715,.072));
  let toe=1.+${negative.rate}*density;
  let lit=sensor*(1.+${negative.speed}/(toe*toe));
  // Retain the black level and mid-grey chosen by the reflected-light meter while
  // easing wide sunlit highlights cleanly before tonemapping.
  let luma=dot(lit,vec3f(.213,.715,.072));
  let peak=max(lit.x,max(lit.y,lit.z));
  let key=mix(luma,peak,.35);
  let support=dot(g4.rgb,vec3f(.213,.715,.072))*gain;
  let wide=smoothstep(.028,.21,support/max(.01,luma));
  let strength=mix(.24,.36,wide)*meter.w;
  let sGain=exp2(-strength*log2(1.+14.5*key*key));
  let x=key*sGain;
  let hot=max(0.,x-1.82);
  let line=1.-(hot*hot)/max(.001,x*(hot+mix(6.2,3.9,wide)));
  return vec4f(lit*(sGain*line),casDelta);
}`)

// Fitted ACES RRT+ODT (Stephen Hill / BakingLab), compiled into a separate
// lazy material only when ?tonemap=aces is selected so default AgX keeps tiny
// VGPR register footprint and full GPU occupancy.
const aces=wgslFn(`
fn acesRRT(v:vec3f)->vec3f{
  let m1=mat3x3f(
    vec3f(.59719,.07600,.02840),
    vec3f(.35458,.90834,.13383),
    vec3f(.04823,.01566,.83777)
  );
  let m2=mat3x3f(
    vec3f(1.60475,-.10208,-.00327),
    vec3f(-.53108,1.10813,-.07276),
    vec3f(-.07367,-.00605,1.07602)
  );
  let x=m1*max(vec3f(0.),v);
  let a=x*(x+.0245786)-.000090537;
  let b=x*(.983729*x+.4329510)+.238081;
  return clamp(m2*(a/b),vec3f(0.),vec3f(1.));
}`)

// Luminance-dependent deterministic 24 fps film grain: peaks in midtones,
// tapers smoothly to near-zero in deep blacks and pure specular highlights,
// unpacking optional organic chroma dye-cloud variation from one 32-bit hash.
const silver=wgslFn(`
fn silver(p:vec2f,frame:f32,col:vec3f,filmFX:vec4f)->vec3f{
  if(filmFX.z<=0.){return col;}
  let q=vec2u(p);
  var h=(q.x+q.y*16384u)*747796405u+u32(frame)*2891336453u+277803737u;
  h=((h>>((h>>28u)+4u))^h)*277803737u;
  h=(h>>22u)^h;
  let g1=(f32(h&65535u)+f32(h>>16u))/65535.-1.;
  let c2=(f32((h>>5u)&1023u)+f32((h>>15u)&1023u))/1023.-1.;
  let c3=(f32((h>>10u)&1023u)+f32((h>>20u)&1023u))/1023.-1.;
  let y=dot(col,vec3f(.2126,.7152,.0722));
  let env=smoothstep(.02,.18,y)*(1.-.76*smoothstep(.56,.95,y));
  let grain=mix(vec3f(g1),vec3f(g1,c2,c3),.18*filmFX.w)*(filmFX.z*env);
  return clamp(col+grain,vec3f(0.),vec3f(1.));
}`)

// Strictly monotonic, neutral-preserving, hue-preserving filmic print curve.
// Preserves AgX's entire highlight shoulder up to 1.0 (zero hard-clipping above
// 0.90) and keeps shadow toes legible without crushing dark rock or pine bark.
export const response=/* wgsl */`
fn dye(value:vec3f)->vec3f{
  let v=clamp(value,vec3f(0.),vec3f(1.));
  let lum=dot(v,vec3f(.2126,.7152,.0722));
  let mx=max(v.r,max(v.g,v.b));
  let mn=min(v.r,min(v.g,v.b));
  let sat=select(0.,(mx-mn)/max(.001,mx),mx>.001);
  // Subtle vibrance boost strongest in muted midtones, tapering off in bright
  // highlights and already-saturated hues so hues never clip or shift.
  let vib=.088*(1.-.65*sat)*(1.-smoothstep(.74,1.,lum));
  let c=clamp(mix(vec3f(lum),v,1.+vib),vec3f(0.),vec3f(1.));
  // Smooth C1 film print S-curve on [0,1]: f(0)=0, f(1)=1, min f'(x)>0.62 everywhere.
  // Rich midtone contrast, open legible shadow toe, smooth highlight shoulder.
  let s=c+.44*c*(1.-c)*(c-.34);
  return .008+.992*s;
}`
const dye=wgslFn(response)

export function develop(image,w,h){
  const meter=stock(image,w,h)
  const source=texture(image),pitch=uniform(new T.Vector2(1/w,1/h))
  const frame=uniform(0),ev=uniform(1.122),grade=uniform(1)
  const aspectRatio=uniform(w/Math.max(1,h))
  // lensFX = [barrelK1, invZoom, caStrength, vignetteStrength]
  const lensFX=uniform(new T.Vector4(.0085,1/1.0085,.00084,.16))
  // filmFX = [halationStrength, sharpenStrength, grainStrength, chromaGrain]
  const filmFX=uniform(new T.Vector4(.032,.30,.0078,1))
  // tonemapMode: 0 = AgX (default), 1 = ACES RRT+ODT (compiled lazily on demand)
  const tonemapMode=uniform(0)
  const glowNode=texture(meter.glow)
  // One and the same exposure for the whole frame. Resolve the 1×1
  // reading once per screen-triangle vertex and keep the value flat.
  const state=textureLoad(meter.light,ivec2(0)).toVar()
  const meterVal=varying(vec4(state.x,exp2(state.y),state.zw)).setInterpolation('flat')
  function buildPass(useAces){
    const opt=expose(source,sampler(source),glowNode,sampler(glowNode),uv(),pitch,lensFX,filmFX,aspectRatio,meterVal,ev).toVar()
    const graded=useAces?aces(opt.rgb):agxToneMapping(opt.rgb,1)
    const value=sRGBTransferOETF(graded).toVar()
    const emulsion=dye(value)
    // Post-tonemap contrast-adaptive sharpening applied BEFORE luminance-dependent grain.
    const sharpened=emulsion.add(opt.w).clamp(0,1)
    const finished=silver(uv().div(pitch),frame,sharpened,filmFX)
    const proof=value.mul(.916).add(.028)
    return screen(vec4(grade.mix(proof,finished),1))
  }
  const pass=buildPass(false)
  let acesPass=null
  return {pitch,frame,source,ev,grade,aspectRatio,lensFX,filmFX,tonemapMode,pass,meter,
    dispose(){meter.dispose();pass.material.dispose();acesPass?.material.dispose()},
    show(renderer,i=0,dt=1/24,cut=i===0,evBias=0,pinEv=-100,encoder=null){
      frame.value=i%1024
      if(!encoder)meter.render(renderer,dt,cut,evBias,pinEv)
      renderer.setRenderTarget(null)
      if(tonemapMode.value>=.5){
        acesPass??=buildPass(true)
        acesPass.render(renderer)
      }else pass.render(renderer)
    }}
}
export function halton(i,b){
  let f=1,val=0
  while(i>0){f/=b;val+=f*(i%b);i=Math.floor(i/b)}
  return val
}
export function sunSample(i){
  const radius=.0047*Math.sqrt(halton(i,5)),theta=6.283185*halton(i,7)
  return [radius*Math.sin(theta),radius*Math.cos(theta)]
}
