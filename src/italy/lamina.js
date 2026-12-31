import {wgslFn,positionWorld,cameraPosition,diffuseColor,normalWorld,normalWorldGeometry,roughness,vec3,varying,vec4,output} from 'three/tsl'
import {shoreAir} from '../light.js'

// One directional source, a thin translucent blade and diffuse sky.
// Evaluate reflected and transmitted light with the SAME cast visibility.
// A leaf seen from below can be in full sun even when its front-facing
// Lambert term is zero. Estimating that light from final RGB loses it.
const canopyLight=wgslFn(`
fn canopyLight(base:vec3f,rough:f32,blade:vec3f,eye:vec3f,l:vec3f,
     sun:vec3f,sky:vec3f,lit:f32,bloom:bool,sliced:bool,hill:f32)->vec3f{
  // Diffuse transport favours the upper hemisphere of the crown.
  // Tilting the reflecting surface as well made entire branches share
  // one white sun reflection once the normal map hit a coarser mip.
  let n=normalize(.72*blade+vec3f(0.,.28,0.));
  let nl=dot(n,l);
  let facing=saturate(nl);
  let wrap=nl*.5+.5;
  if(sliced){
    let fill=sky*mix(.77,.42,hill)+mix(vec3f(.108,.128,.096),vec3f(.026,.038,.026),hill);
    let bounce=mix(vec3f(.22,.28,.22),vec3f(.10,.14,.10),hill)*(.35+.65*wrap);
    let key=sun*lit*(.115+.57*facing);
    return base*(key*vec3f(.84,.90,.86)+fill+bounce);
  }
  let forward=saturate(-dot(eye,l));
  let through=forward*forward*forward;
  let underside=saturate(-nl);
  let thin=mix(.22,1.,underside);
  let tint=select(vec3f(1.142,.966,.555),vec3f(.68,.71,.64),bloom);
  let tissue=tint*thin*(.197+1.079*through);
  let fill=sky*(.298+.227*saturate(n.y)) + vec3f(.032,.039,.026);
  // Direct reflection from the wax layer. Mask the grazing lobe where
  // the view is behind the blade and broaden it for velvety petals.
  let h=normalize(l+eye);
  let nh=saturate(dot(blade,h));
  let nv=saturate(dot(blade,eye));
  let key=saturate(dot(blade,l));
  let a=rough*rough;
  let a2=a*a;
  let d=1.-nh*nh*(1.-a2);
  let fresnel=.027+.364*pow(1.-saturate(dot(eye,h)),5.);
  let energy=a2*.5*key/max(.00001,d*d*mix(2.*key*max(.015,nv),key+nv,a));
  let wax=energy*fresnel*select(.57,.17,bloom)*saturate(nv*16.);
  let direct=base*(.078+.718*facing+tissue);
  // Use local throughput to preserve occlusion and blade detail as
  // the normal map flattens out. Avoid a fixed white clipping level.
  let peak=min(.122,.0015+.72*dot(direct,vec3f(.2126,.7152,.0722)));
  let shine=peak*wax/(peak+wax);
  return base*fill+lit*sun*(direct+shine);
}`)

export function lightCanopy(material,light,flower,sliced,hill){
  // Transport varies over metres. Interpolate it across each small
  // spray, keeping cuticle normals and direct occlusion per fragment.
  const sky=varying(light.local(vec3(0,1,0)))
  const view=cameraPosition.sub(positionWorld).normalize()
  material.lights=false
  material.setupOutgoingLight=()=>canopyLight(diffuseColor.rgb,roughness,normalWorld,view,
    light.dir,light.sunColor,sky,light.foliage(positionWorld,normalWorldGeometry),flower,sliced,hill)
  material.outputNode=vec4(shoreAir(output.rgb,positionWorld,cameraPosition,light.dir,light.gold,light.lario??0),1)
}
