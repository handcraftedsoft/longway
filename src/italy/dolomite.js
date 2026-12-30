// The valley already owns all the scanned stone, karst and scree maps.
// Only compile these nodes when the pass arrives in the terrain worker.
import * as T from 'three/webgpu'
import {attribute,positionWorld,cameraPosition,uv,wgslFn,normalWorld} from 'three/tsl'
import {planes} from '../materials.js'
import {air} from '../light.js'
import {fissures} from '../fissures.js'

const outcrop=wgslFn(`
fn scarp(p:vec3f,eye:vec3f,n:vec3f,sky:vec2f,stone:vec4f,
  calcite:vec3f,shale:vec3f,face:vec3f,joints:vec3f,bed:vec3f,fracture:vec3f,
  scree:vec3f,rubble:vec3f,broad:vec3f,fine:vec3f,light:vec3f,sun:vec3f,gold:f32)->vec3f{
  // Two different ray lengths on the actual triangulation. Narrow slots
  // stay dark even when the whole buttress faces an open horizon.
  let d=distance(eye,p);
  let slot=1.-stone.r;
  let under=1.-sky.r;
  let wind=stone.b;
  let facet=normalize(cross(dpdx(p),dpdy(p)));
  let rock=normalize(mix(n,facet*sign(dot(facet,n)),.416));
  let breakage=1.36*(calcite.g-.512)+1.12*(shale.r-.497)+.439*(fine.b-.489);
  let vein=weathering(p*.174,calcite,shale,fine,1.);
  let slope=1.-saturate(.63*rock.y+.37*stone.a);
  let steep=smoothstep(.23,.687,slope);
  // Dipping beds cut by vertical joints. The narrow cracks catch
  // glancing light, especially on the face opposite the refuge.
  let dip=p.y+.137*p.x-.067*p.z+1.9*(fine.g-.45)+8.5*(broad.r-.52);
  let course=sin(.278*dip+1.37*sin(.065*dip)+2.97*(shale.b-.29)+.91*(calcite.g-.31));
  let bedrock=.236*course+.328*sin(.728*dip+3.52*(calcite.r-.532))+.579*(2.*bed.r-1.);
  let iron=smoothstep(.349,.861,.71*broad.g+.46*shale.g+.123*bedrock);
  let split=clamp(1.+2.15*(bed.r-.49)+1.56*(fracture.r-.49),.262,1.67);
  let colour=mix(vec3f(.059,.058,.068),vec3f(.228,.212,.184),
    smoothstep(-.28,.419,breakage+.091*bedrock+.228*(broad.r-.48)+.07));
  let dolomite=colour*mix(vec3f(.92,.96,1.),vec3f(1.126,.928,.795),iron)*vein*
    mix(1.,split,.82)*mix(.809,1.,smoothstep(-.845,-.529,bedrock));
  let debris=smoothstep(.06,.559,1.-slope)*(1.-smoothstep(304.,514.,p.y+31.*fine.g));
  let stones=mix(dolomite,(vec3f(.119,.106,.097)+.052*shale)*
    clamp(1.+2.31*(scree.r-.57)+2.77*(rubble.r-.498),.106,1.62),.93*debris);
  let plane=vec3f(.36*(bed.g-.5)+.46*(fracture.g-.5),.78*(bed.b-.5)+.28*(fracture.b-.5),.19*(bed.b-.5));
  let offset=face*.92+joints*.68+plane;
  let edge=offset-rock*dot(rock,offset);
  let scarp=normalize(rock+edge);
  // Wind scours the knuckles. Lee-side accumulation is driven by the
  // survey, then broken up below the individual TIN triangles.
  let fall=.38*stone.g+.29*scarp.y+.218*rock.y+.112*stone.a;
  let lee=.113*under-.113*wind+.036*rock.z-.087*rock.x;
  let drifts=.25*(fine.b-.487)+.27*(broad.r-.49)+.37*(scree.r-.53)+.31*(rubble.r-.48);
  let depth=fall+lee+drifts+.062*bedrock-.24*steep-.23*slot;
  let ice=smoothstep(.548,.716,depth);
  let core=mix(vec3f(.27,.45,.68),vec3f(.80,.86,.91),smoothstep(.466,.784,depth));
  let firn=core*clamp(.95+.24*(calcite.b-.5)+.35*(fine.r-.51)+.32*(rubble.r-.49),.54,1.21);
  let albedo=mix(stones,firn,ice);
  let normal=normalize(rock+edge*(1.-.82*ice));
  let ao=clamp(1.-under*.88-slot*.84,.05,1.);
  let opening=smoothstep(-.123,.126,dot(rock,sun)+.156*ice);
  let penumbra=.187*saturate(fwidth(sky.g)*1.55);
  let beam=smoothstep(.316-penumbra,.639+penumbra,sky.g+breakage*.11)*opening;
  let sunlit=beam*saturate(dot(normal,sun));
  let vault=vec3f(.104,.176,.355)*(.36+.68*normal.y);
  let reflected=mix(vec3f(.032,.025,.022),vec3f(.054,.082,.135),.34+.54*ice);
  let bounce=(vault+reflected)*ao;
  let diffuse=light*vec3f(1.07,1.01,.93)*sunlit*1.38*mix(1.,ao,.24);
  let frost=pow(saturate(dot(normalize(normalize(eye-p)+sun),normal)),42.)*.16*ice*beam;
  let net=albedo*(bounce+diffuse)+light*frost;
  // Slightly more air in the saddle than the high, dry valley beyond.
  let veil=(1.-exp(-.000108*max(0.,d-480.)))*mix(.92,.48,smoothstep(240.,650.,p.y));
  return aerial(mix(net,vec3f(.094,.162,.318),veil),p,eye,sun,gold);
}`,[air,fissures])

export function dolomite(a,l){
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide,fog:false})
  const p=l.ridgePoint(positionWorld),tri=planes(p,normalWorld,-.511)
  const stratum=attribute('stone','vec4')
  mat.colorNode=outcrop(p,l.ridgePoint(cameraPosition),normalWorld,uv(),stratum,
    tri(a.rock,.0073),tri(a.shale,.0167),tri(a['rock-n'],.0073,true),tri(a['shale-n'],.0167,true),
    tri(a.beds,.027),tri(a.splits,.078),tri(a.scree,.047),tri(a.talus,.0205),
    tri(a.clouds,.00119),tri(a.clouds,.0127),l.sunColor.mul(l.direct(positionWorld)),l.dir,l.gold)
  return mat
}
