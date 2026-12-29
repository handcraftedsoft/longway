import {cameraViewMatrix,normalWorldGeometry,positionWorld,texture,sampler,vec3,mix,wgslFn} from 'three/tsl'
import {pattern} from './patterns.js'

// The exposed shelves in the inside of a turn can fold back under a
// lip. Use all three faces of the same mapped stone, including the
// gradients in its other two channels. Keep derivatives outside the
// branch so fragments of the hut and road furniture skip the samples.
const splitFace=wgslFn(`
fn splitFace(slot:f32,p:vec3f,n:vec3f,beds:texture_2d<f32>,chip:texture_2d<f32>,sm:sampler)->vec4f{
  let dx=dpdx(p);
  let dy=dpdy(p);
  if(slot!=${pattern.schist}.){return vec4f(0.,1.,0.,0.);}
  let plane=normalize(cross(dx,dy));
  let slope=normalize(n+.692*plane*sign(dot(plane,n)));
  let axes=slope*slope*slope*slope;
  let w=axes/dot(axes,vec3f(1.));
  let a=.071;
  let b=.207;
  let x=textureSampleGrad(beds,sm,p.zy*a,dx.zy*a,dy.zy*a).rgb;
  let y=textureSampleGrad(beds,sm,p.xz*a,dx.xz*a,dy.xz*a).rgb;
  let z=textureSampleGrad(beds,sm,p.xy*a,dx.xy*a,dy.xy*a).rgb;
  let grain=vec3f(textureSampleGrad(chip,sm,p.zy*b,dx.zy*b,dy.zy*b).r,
                  textureSampleGrad(chip,sm,p.xz*b,dx.xz*b,dy.xz*b).r,
                  textureSampleGrad(chip,sm,p.xy*b,dx.xy*b,dy.xy*b).r);
  let r=dot(w,vec3f(x.r,y.r,z.r))-.5;
  let q=dot(w,grain)-.479;
  let grad=(vec3f(.5,x.b,x.g)*w.x+vec3f(y.g,.5,y.b)*w.y+vec3f(z.g,z.b,.5)*w.z)-.5;
  let seam=p.y-.253*p.x-.12*p.z+r*.856+.348*q;
  let fault=1.-smoothstep(.017,.139,abs(sin(seam*2.81)));
  let face=normalize(slope+(grad-slope*dot(grad,slope))*1.31);
  let stone=clamp(1.+3.85*r+3.48*q-.443*fault,.18,2.22);
  return vec4f(face,stone);
}`)

export function cutStone(maps,l,slot,tint){
  const beds=texture(maps.beds)
  const rock=splitFace(slot,l.ridgePoint(positionWorld),normalWorldGeometry,beds,texture(maps.shale),sampler(beds)).toVar()
  // Frost collects on upward facing benches. Leave the undersides
  // and vertical joints open, including on the opposite side of a cut.
  const ledge=rock.y.mul(.67).add(normalWorldGeometry.y.mul(.33))
    .add(rock.w.sub(1).mul(.146)).smoothstep(.717,.929)
  const wet=tint.mul(vec3(1.33,1.422,1.668)).mul(rock.w)
  const firn=vec3(.589,.674,.781).mul(rock.w.mul(.169).add(.783))
  const normal=rock.xyz.transformNormalByViewMatrix(cameraViewMatrix).normalize()
  return {colour:mix(wet,firn,ledge),normal}
}
