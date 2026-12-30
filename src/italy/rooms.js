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
  // Shop transmittance is .664 or higher. The narrow range on upper
  // floors also gives each window a stable seed, including on a rebase.
  let flat=facing.z<.648;
  let code=round(facing.z*255.)+53.*room+round(size.x*14.);
  let variety=fract(code*vec3f(.381966,.754878,.56984));
  let spin=select(.169,.974,flat)*(variety.x-.5);
  let az=atan2(wall.x,wall.z)*.159154943+offset+spin;
  let el=clamp(.5-asin(clamp(wall.y,-1.,1.))*.31831,.027,.973);
  let radius=length(p-eye);
  let exposure=select(.095+.444*facing.z*facing.z,.057+.286*facing.z*facing.z,flat);
  let sample=textureSampleLevel(rooms,sm,vec2f(fract(az),(el+room)*.25),clamp(log2(max(1.,radius*.077)),.07,4.91)).rgb;
  let edge=min(st,1.-st)*size;
  let bevel=.68+.32*smoothstep(.0,.118,min(edge.x,edge.y));
  let core=sample*sample;
  var interior=exposure*core*(1.+1.437*gold)/(1.+select(.61,1.316,flat)*core);
  if(flat){
    // Curtains hang 11 cm behind the glass. The parallax against the
    // muntins is quite clear from the driver's side as one passes.
    let q=st+incoming.xy*(.112/incoming.z)/size;
    let sheer=vec3f(.94,.827,.667)*mix(vec3f(.824,.892,.994),vec3f(1.,.855,.611),variety.x);
    let fade=1.-smoothstep(19.,70.,radius);
    let motif=q.x*(57.+31.*variety.y)+.26*cos(3.*q.y+variety.x*3.);
    let pleat=(.79+.133*fade*sin(motif)+.142*fade*cos(2.*motif))*
       smoothstep(-.053,.146,min(q.x,1.-q.x))*(.416+.584*smoothstep(0.,.283,min(q.y,1.-q.y)));
    let gap=.054+variety.x*.316+.041*sin(q.y*4.88);
    let curtain=smoothstep(gap,gap+.023,abs(q.x-.51+.073*variety.z));
    if(variety.y>.693){
      let hem=.102+.814*variety.z;
      let stripe=1.-.14*smoothstep(.17,.95,cos(q.y*size.y*169.))*fade;
      let shade=smoothstep(hem-.02,hem,q.y);
      let diffuse=vec3f(.067,.064,.051)*stripe*(.49+.634*variety.x);
      interior=mix(interior,diffuse,.931*shade);
    }else if(variety.y>.255){
      let curtainLight=sheer*pleat*(.153+.142*variety.z);
      interior=mix(interior,curtainLight,curtain*.693);
    }
  }
  let facingSky=smoothstep(-.02,.08,-v.y);
  let outer=clamp(mix(.08,.16,facingSky)+.78*pow(1.-incoming.z,3.15),.0,.82);
  let bow=1.+.22*sin(st.x*7.5+st.y*5.2+variety.x*6.28);
  let horizon=min(vec3f(3.2),reflection*bow)*(.92+.34*facingSky);
  var paneLight=mix(interior,horizon,outer);
  // A little gold lining inside some shop windows.
  if(!flat&&variety.z>.388){
    let line=abs(min(edge.x,edge.y)-.085);
    let etch=1.-smoothstep(.002,.007+radius*.00035,line);
    paneLight=mix(paneLight,vec3f(.48,.315,.146),etch*.63*(1.-smoothstep(8.,25.,radius)));
  }
  return aerial(bevel*paneLight,p,eye,sun,gold);
}`,[air])

export function windows(rooms,cube,l){
  rooms.flipY=false
  const material=new T.MeshBasicNodeMaterial({fog:false})
  material.name='Town / windows'
  const room=texture(rooms)
  const glint=cubeTexture(cube,reflectVector,.45)
  material.colorNode=indoors(uv(),positionWorld,cameraPosition,normalWorld,varying(attribute('ink','vec4')),
    room,sampler(room),glint.rgb,l.dir,l.gold)
  return material
}
