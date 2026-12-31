// Frost-shattered dolomite. The normal and horizon atlases are measured
// from the same surface as the silhouette (tools/dolomites.py).
import * as T from 'three/webgpu'
import {texture,positionWorld,cameraPosition,uv,wgslFn,vec2,mix} from 'three/tsl'
import {planes} from './materials.js'
import {fissures} from './fissures.js'
import {air} from './light.js'
import {setBounds} from './relief.js'

const cliff=wgslFn(`
fn dolomite(p:vec3f,eye:vec3f,n:vec3f,sky:vec2f,marble:vec3f,granite:vec3f,face:vec3f,rib:vec3f,
  cloud:vec3f,fine:vec3f,bed:vec3f,joint:vec3f,gravel:vec3f,light:vec3f,sun:vec3f,gold:f32)->vec3f{
  let grit=1.04*(granite.r-.414)+.931*(marble.r-.546)+.646*(fine.b-.431);
  let weather=weathering(p*.109,marble,granite,cloud,1.);
  let faceNormal=normalize(cross(dpdx(p),dpdy(p)));
  let facet=faceNormal*sign(dot(faceNormal,n));
  let rock=normalize(mix(n,facet,.319));
  let chamber=smoothstep(.227,.757,sky.r+.187*grit);
  let border=p.y*.137+.0212*p.x-.013*p.z+2.*fine.r+.5*marble.g;
  let bands=.5+.5*sin(border+.52*sin(border*2.1));
  let limestone=mix(vec3f(.042,.044,.053),vec3f(.288,.262,.242),
    saturate(.189+1.21*grit+.645*(cloud.g-.42)+.24*bands))*mix(.54,1.,chamber)*weather;
  // Horizontal bedding survives even where the steepest faces only
  // occupy a thin strip of the plan-view survey. The joint map follows
  // the local tangent plane and breaks up the last vertical smears.
  let dipping=p.y+.084*p.x-.043*p.z+1.75*(fine.g-.48)+11.*(cloud.r-.45);
  let bench=.202*sin(.786*dipping-1.394*granite.r)+.139*sin(.139*dipping+.419*marble.g);
  let planes=clamp(1.21*(bed.r-.516)+1.96*(joint.r-.496)+.592*(gravel.g-.45)+bench,-.75,.85);
  let plates=vec3f(.522*(joint.g-.5),.734*(bed.b-.5)+.694*(joint.b-.5),.28*(bed.g-.46));
  let relief=1.19*face+1.04*rib+plates;
  let edge=relief-dot(relief,rock)*rock;
  let scarp=normalize(rock+edge);
  let ledge=.493*rock.y+.351*scarp.y+.156*n.y;
  let worn=.126*planes+.116*(gravel.r-.465)+.269*(bed.r-.51);
  let powder=smoothstep(.541,.701,ledge-.067*rock.x-.053*rock.z+grit*.545+.19*(fine.r-.47)+worn);
  let drift=smoothstep(118.,311.,p.y+117.*cloud.g-51.);
  let path=smoothstep(.297,.682,(1.-sky.r)*.526+ledge*.741-.352+grit*.641+worn);
  let ice=max(powder,path*.868)*drift;
  let white=vec3f(.85,.87,.90)*(.726+.224*marble.r+.17*fine.g+.099*gravel.r);
  let rockTone=mix(limestone,vec3f(.122,.103,.096)*weather,.194);
  let broken=rockTone*clamp(1.+.849*planes+.65*(gravel.r-.48),.275,1.795);
  let albedo=mix(broken,white,ice);
  let normal=normalize(rock+edge*(1.-.8*ice));
  let ao=mix(.24,1.,saturate(sky.r*1.54));
  let vis=smoothstep(.239,.778,sky.g+.127*planes)*smoothstep(-.13,.21,dot(rock,sun));
  // Fresh calcite and warm iron stains on exposed planes. The sky
  // remains blue in the joints and the snow is a separate layer.
  let oxide=mix(vec3f(1.21,1.054,.875),vec3f(1.076,.967,.81),weather*.66);
  let diffuse=light*max(.0,dot(normal,sun))*vis*mix(oxide,vec3f(1.),ice);
  let bounce=(vec3f(.18,.215,.27)*(.42+.67*saturate(normal.y))+vec3f(.075,.06,.046))*ao;
  let reach=clamp(1.+(grit-.08)*1.76,.42,1.236);
  let d=distance(p,eye);
  let surface=albedo*(bounce+diffuse)*mix(reach,1.,ice*.734);
  let veil=(1.-exp(-.000108*max(0.,d-633.)))*mix(.87,.632,smoothstep(240.,690.,p.y));
  return aerial(mix(surface,vec3f(.113,.176,.328),veil),p,eye,sun,gold);

}`,[air,fissures])

export function limestone(a,l){
  const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide,fog:false})
  const p=l.ridgePoint(positionWorld),st=uv()
  const n=texture(a.karst,st).bias(-.51).rgb.mul(2).sub(1).normalize()
  const sky=texture(a.gorge,st)
  const horizon=vec2(sky.r,mix(sky.g,a.gorge.isCompressedTexture?sky.a:sky.b,l.highland))
  const tri=planes(p,n)
  mat.colorNode=cliff(p,l.ridgePoint(cameraPosition),n,horizon,tri(a.rock,.0032),tri(a.shale,.0061),
    tri(a['rock-n'],.0032,true),tri(a['shale-n'],.0061,true),
    tri(a.clouds,.00062),tri(a.clouds,.0041),tri(a.beds,.027),tri(a.splits,.056),tri(a.scree,.021),
    l.sunColor.mul(l.direct(positionWorld)),l.dir,l.gold)
  return mat
}

export function pinnacles(data,material){
  const geo=new T.BufferGeometry()
  setBounds(geo,data.bounds)
  for(const [key,k,count] of [['position','p',3],['normal','n',3],['uv','uv',2]])
    geo.setAttribute(key,new T.BufferAttribute(data[k],count))
  if(data.stone)geo.setAttribute('stone',new T.BufferAttribute(data.stone,4,true))
  geo.setIndex(new T.BufferAttribute(data.idx,1))
  const mesh=new T.Mesh(geo,material)
  mesh.castShadow=true
  mesh.name='Le Torri'
  mesh.visible=false
  return mesh
}
