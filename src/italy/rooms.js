import * as T from 'three/webgpu'
import {attribute,cameraPosition,cubeTexture,normalWorld,positionWorld,reflectVector,sampler,texture,uv,varying,wgslFn} from 'three/tsl'
import {air} from '../light.js'

// Every opening sees a room with an actual floor and lateral limits.
// Project the sight line onto those walls from the pane, then look up
// radiance from the centre. The sill only rises when the camera does.
const indoors=wgslFn(`
fn inside(st:vec2f, p:vec3f, eye:vec3f, n:vec3f, facing:vec4f,
    rooms:texture_2d<f32>, sm:sampler, reflection:vec3f, sun:vec3f, gold:f32)->vec3f {
  let v=normalize(eye-p);
  let room=round(facing.w*255.);
  let lateral=vec3f(n.z,0.,-n.x);
  let incoming=vec3f(-dot(v,lateral),-v.y,max(.01,abs(dot(n,v))));
  let size=vec2f(facing.x*4.,facing.y*3.);
  let halfSpan=vec3f(1.821,1.452,2.184);
  let pane=vec3f((st-.5)*size+vec2f(.58*(facing.z-.5),.027),-halfSpan.z);
  let hit=(halfSpan-sign(incoming)*pane)/max(vec3f(.0001),abs(incoming));
  let wall=normalize(pane+incoming*min(hit.x,min(hit.y,hit.z)));
  let offset=select(select(.519,.137,room>.5),select(.813,.426,room>2.5),room>1.5);
  let az=atan2(wall.x,wall.z)*.159154943+offset+.152*(facing.z-.5);
  let el=clamp(.5-asin(clamp(wall.y,-1.,1.))*.31831,.027,.973);
  let radius=length(p-eye);
  let exposure=.119+.516*facing.z*facing.z;
  let sample=textureSampleLevel(rooms,sm,vec2f(fract(az),(el+room)*.25),clamp(log2(max(1.,radius*.132)),.2,5.)).rgb;
  let edge=min(st,1.-st)*size;
  let bevel=.68+.32*smoothstep(.0,.118,min(edge.x,edge.y));
  let roomLight=exposure*sample*sample*(1.+1.437*gold);
  let facingSky=smoothstep(-.02,.08,-v.y);
  let outer=clamp(.041+.788*pow(1.-incoming.z,4.82),.0,.771);
  let curtains=select(1.,.64,room>2.5);
  let paneLight=mix(roomLight*curtains,min(vec3f(2.836),reflection)*(.76+.211*facingSky),outer);
  return aerial(bevel*paneLight,p,eye,sun,gold);
}`,[air])

export function windows(rooms,cube,l){
  rooms.flipY=false
  const material=new T.MeshBasicNodeMaterial({fog:false})
  material.name='Town / windows'
  const room=texture(rooms)
  const glint=cubeTexture(cube,reflectVector,1.14)
  material.colorNode=indoors(uv(),positionWorld,cameraPosition,normalWorld,varying(attribute('ink','vec4')),
    room,sampler(room),glint.rgb,l.dir,l.gold)
  return material
}
