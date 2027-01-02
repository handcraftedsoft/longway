import {stoneMap,chipMap,sealMap,sealState,pavementAddress,wearRoughness} from './paving-uv.js'
import {groundShade} from './tyre-shadow.js'
import {bridgeCentre,bridgeLine} from './bridge-profile.js'
import {alluvium,riverbed} from './shingle.js'
import {setBounds} from './relief.js'
import {phaseRate,mod,TILE,LENGTH,forestCover,snowCover,harbourRange} from './route.js'
import {fissures,stratumSamples,rockFace} from './fissures.js'
import {poolsOfLight} from './pool-light.js'
import * as T from 'three/webgpu'
import {Fn,If,normalMap,normalView,uv,output,positionWorld,positionLocal,normalWorld,cameraPosition,wgslFn,texture,cubeTexture,attribute,varying,sampler,vec2,vec3,vec4,float,uniform,mix} from 'three/tsl'
import {air} from './light.js'
import {apron as larioApron} from './italy/turnoff.js'

// Integral of a three-metre dash repeating every ten metres. Differencing
// the two ends of a pixel footprint also works across multiple periods.
const marking=wgslFn(`
fn marking(s:f32,period:f32,width:f32)->f32{
  let n=floor(s/period);
  return width*n+clamp(s-period*n-.5*(period-width),0.,width);
}`)
const highway=wgslFn(`
fn highway(v:vec2f,weather:vec4f,p:vec3f,eye:vec3f,tex0:vec3f,chip:vec3f,noise0:vec3f,grit:vec3f,seal:vec3f,page:vec4f,fork:f32,centre:f32)->vec4f{
  let d=length(p-eye);
  // Measure both wheel paths from the middle of the one-lane deck.
  // The village and ploughed pass retain the two-lane coordinate.
  let single=saturate(weather.w);
  let lateral=abs(v.x-${bridgeCentre}*single);
  let x=mix(abs(v.x),1.64+lateral,single);
  let near=1.-smoothstep(32.,55.,d);
  let local=mix(vec4f(.5,0.,0.,.52),page,near);
  // A greywacke chip seal. Vary the colour of the crushed aggregate
  // separately from the old binder, feathered patch edges and tar snakes.
  let rough=seal.r-.497;
  let warp=(tex0.r-.362)*.024+(local.a-.5)*.031+(noise0.b-.5)*.017+rough*.018;
  let w=max(.0014,fwidth(v.x)*.533);
  let u=v.x+warp;
  let abrasion=smoothstep(.18,.62,.58*seal.r+.245*tex0.r+.33*local.a);
  let worn=saturate(.87+.26*abrasion+1.73*(chip.r-.25)+.73*(tex0.r-.357)+.097*(local.a-.5));
  let fleck=clamp(1.+.994*(tex0.r-.357)+2.14*(chip.r-.25),.61,1.39);
  // Light reaches the tops of exposed chips even across the binder.
  // A soft density curve keeps detail at the dark end of the aggregate.
  let quay=saturate(-weather.w-1.);
  let town=max(quay,.963*fork);
  let plough=step(weather.y,-6.);
  // The deck has a finer, rolled wearing course. Preserve the long
  // tar seams and wheel tracks through the narrowing.
  let rolled=smoothstep(0.,.34,single);
  let contrast=mix(mix(mix(20.34,13.15,rolled),11.24,plough),5.64+.38*fork,town);
  let chips=mix(.834,.978,town)*exp2(clamp(rough*contrast,-1.36,2.59));
  let wheel=abs(abs(x-1.64+warp*1.34+.165*(noise0.r-.5))-.751);
  let tire=(1.-smoothstep(.043,.559,wheel))*(.43+local.r*.91);
  let wet=weather.x*smoothstep(.32,.69,noise0.g+local.r*.144);
  let roadAge=clamp(.79+.354*noise0.r+.091*noise0.b+.31*(local.r-.5),.713,1.27);
  let gravel=mix(vec3f(.115,.139,.152),vec3f(.143,.159,.173),smoothstep(.306,.744,noise0.b));
  // Pale limestone aggregate shows through old, oxidised binder
  // between the quay buildings. The resurfaced Y is still darker.
  let townChip=mix(vec3f(.067,.065,.059),vec3f(.035,.033,.028),fork);
  // Fresh, dark basalt binder on the ploughed course. Keep the salt,
  // worn enamel and loose shoulder as separate, much lighter materials.
  let clinker=mix(vec3f(.029,.027,.025),vec3f(.043,.039,.034),smoothstep(.15,.83,grit.g));
  // Salt and crushed dolomite brighten the old climbing road. A
  // newer cap of basalt starts at the regularly cleared parking bay.
  let salted=plough*(1.-smoothstep(1253.,1324.,v.y)+smoothstep(1416.,1492.,v.y));
  let mineral=mix(mix(gravel,townChip,town),clinker,plough)*(1.+.893*salted);
  let bloom=1.-smoothstep(.29,.394,local.r+.108*(grit.g-.51)+.203*(local.a-.51));
  let scuff=bloom*(1.-smoothstep(.108,.283,wheel))*(.5+.409*abrasion);
  let macadam=mineral*mix(fleck,1.,town*.56)*chips*roadAge*(1.-tire*mix(.217,.11,max(town,salted))+.437*(local.r-.5))*(1.-wet*(.526-.226*salted))*(1.-.34*scuff);
  // Weathered village street: realistic rectangular utility-trench asphalt
  // repair patches with dark tar seal seams, worn wheel ruts, oil drip strip,
  // and gritty damp silt gathered along both limestone kerbs.
  let segY=floor(v.y/7.5);
  let segHash=fract(sin(segY*127.1+19.3)*43758.5453);
  let segHash2=fract(sin(segY*269.5+41.7)*28461.712);
  let patchLen=mix(1.8,4.6,segHash2);
  let patchOff=mix(-2.1,1.6,segHash);
  let localY=v.y-segY*7.5-3.75;
  let patchX=smoothstep(.04,.16,1.35-abs(v.x-patchOff))*smoothstep(.06,.22,patchLen*.5-abs(localY));
  let hasPatch=step(.36,segHash);
  let repair=max(quay,.757*fork);
  let rectPatch=repair*hasPatch*patchX;
  let edgeX=smoothstep(.16,.03,abs(abs(v.x-patchOff)-1.32))*smoothstep(.0,.18,patchLen*.5-abs(localY));
  let edgeY=smoothstep(.20,.04,abs(abs(localY)-patchLen*.5))*smoothstep(.0,.16,1.36-abs(v.x-patchOff));
  let tarSeam=repair*hasPatch*max(edgeX,edgeY)*.62;
  let crackMain=smoothstep(.055,.012,abs(sin(v.y*.31+v.x*.47+noise0.r*4.2)+.35*cos(v.y*.83-v.x*.61)))*smoothstep(.42,.68,noise0.g);
  let crackCross=smoothstep(.042,.009,abs(sin(v.x*.94-v.y*.23+noise0.b*3.8)+.40*cos(v.y*.52+v.x*.77)))*smoothstep(.48,.74,noise0.r)*.65;
  let crackLine=town*(1.-.29*fork)*max(crackMain,crackCross);
  let townPatch=max(rectPatch,town*smoothstep(.54,.72,noise0.g*.58+grit.r*.42)*.55);
  let centreOil=quay*(1.-smoothstep(.08,.62,abs(x-1.64)))*(.04+.13*noise0.r);
  let channel=quay*smoothstep(2.55,3.52,x+warp*3.1+.28*(local.a-.511)+.28*(grit.g-.51));
  // Oxidation and damp wheel tracks collect unevenly within one
  // course. Use the aggregate and repair page already in the cache.
  let course=clamp(.18*(local.r-.5)+1.65*(local.a-.55)+.18*(noise0.r-.48)+.75*(grit.g-.474),-.33,.29);
  let soot=(vec3f(1.)-vec3f(.34,.36,.38)*channel)*(1.+fork*course*.71);
  let patched=macadam*(1.-.22*townPatch-centreOil*.65)*(1.-.38*tarSeam-.44*crackLine);
  // The two courses were laid separately. Follow a wandering joint in
  // the binder, with a broken bead of tar and a softer oxidised margin.
  // Integrate the crack over the pixel footprint at grazing angles.
  let joint=abs(u+.304*(noise0.g-.5)+.133*(local.r-.5)+.047*(grit.r-.43));
  let ribbon=.005+.024*smoothstep(.39,.74,noise0.r+.287*(local.a-.5));
  let seam=saturate((min(joint+w,ribbon)-max(joint-w,-ribbon))/(2.*w));
  let fringe=1.-smoothstep(.009,.087,joint);
  let laid=town*(seam*.654+fringe*.234)*(.57+local.a*.49);
  let asphalt=patched*(1.-local.g*(.687-.056*fork))*(1.-local.b*.39)*soot*(1.-laid);
  let along=max(.026,.5*fwidth(v.y));
  let regular=marking(v.y+.06+along,10.,3.)-marking(v.y+.06-along,10.,3.);
  // A shorter warning cadence at the Y. Every other stroke is
  // centred on the same joint as the 10 m pattern.
  let warning=marking(v.y+2.56+along,5.,1.72)-marking(v.y+2.56-along,5.,1.72);
  let dash=(1.-smoothstep(.005,.107,single))*mix(regular,warning,fork)/(2.*along);
  let white=mix(vec3f(1.73,1.705,1.571),vec3f(.756,.697,.582),fork)*(.593+.448*worn)*(.89+.194*noise0.r+.53*rough);
  // The turnout moves the kerb paint, not the aggregate texture.
  let widening=min(weather.y+plough*8.,0.);
  let width=mix(3.281,${bridgeLine},single);
  let dist=vec2f(abs(u),abs(abs(u-${bridgeCentre}*single)+widening-width));
  let band=vec2f(.061,.067);
  let paint=saturate((min(dist+w,band)-max(dist-w,-band))/(2.*w));
  // A negative bridge weight marks shared tarmac through a fork.
  let aerialRoad=smoothstep(220.,440.,d)*smoothstep(160.,280.,eye.y)*(1.-town);
  let markings=1.-saturate(-weather.w);
  let line=paint.x*dash*markings*centre;
  let harbourEdge=quay*step(0.,v.x)*smoothstep(732.,748.,v.y)*(.058+.082*noise0.r);
  let edge=paint.y*max(markings,harbourEdge);
  let bare=smoothstep(.316,.689,.352+1.54*(.51-local.a)+.839*(.442-grit.g)+.216*(noise0.r-.54)-rough*2.73);
  let enamel=max(edge,line)*(1.-fork*bare*.92);
  let pavement=mix(asphalt,white,enamel*(.26+.74*worn)*(1.-.24*bloom)*(1.-aerialRoad));
  let scatter=fork*(.647*(chip.r-.25)+.55*(grit.r-.47)+.357*(noise0.g-.52));
  let dust=markings*(1.-single)*smoothstep(.096,.361,lateral-width+widening+warp*8.14+(local.a-.5)*.437+(noise0.g-.5)*.374+.277*(grit.g-.531)+scatter);
  let ballast=dot(grit,vec3f(.26,.577,.163));
  // A broken lip of gravel grades into darker roadside soil.
  // Keep a few exposed limestone chips in the boot-worn path.
  let outer=fork*smoothstep(3.433,3.97,x+widening+.27*(grit.g-.48)+.41*(noise0.g-.51));
  let aggregate=mix(vec3f(.192,.148,.082),vec3f(.131,.087,.047),outer);
  let shoulder=mix(vec3f(.614,.696,.741),aggregate,fork)*ballast*ballast*(.82+.28*local.a)*chips;
  // Dark wet meltwater & gritty thaw gutter right beside the ploughed snowbank,
  // plus dried winter salt haze between damp tyre ruts on Passo delle Torri.
  var road=mix(pavement,shoulder,dust);
  var dampRut=0.;
  var meltSeam=0.;
  if(plough>0.){
    let salt=plough*smoothstep(.019,.146,weather.x)*markings;
    let saltHaze=plough*markings*(1.-tire*.78)*(.011+.026*grit.r)*smoothstep(.35,.79,noise0.g+.29*(local.a-.5)+.27*rough);
    dampRut=plough*tire*smoothstep(.18,.78,noise0.b+.29*(local.r-.5))*(.217-.092*salted);
    meltSeam=plough*markings*smoothstep(2.68,3.22,x+widening+.22*(noise0.r-.5)+warp*2.4)*
      (1.-smoothstep(3.48,3.74,x+widening))*smoothstep(.16,.64,noise0.g+.24*(local.r-.5)+.32*weather.x);
    let passPave=mix(pavement*(1.-dampRut),vec3f(.44,.46,.49),saltHaze)*(1.-.56*meltSeam);
    let bank=smoothstep(3.42,3.74,x+widening+.32*(noise0.r-.52)+warp*3.6+.42*(grit.g-.46));
    let chipsInIce=vec3f(.38,.41,.44)*clamp(.22+1.06*grit.g+.38*(local.a-.54)+3.2*rough,.22,1.08);
    road=mix(mix(passPave,shoulder,dust),chipsInIce,salt*bank);
  }
  let h=1.-exp(-max(d-120.,0.)*.00051);
  // Dry, angular chips make a poor reflector. A polished wheel path,
  // fresh tar, damp town gutters and pass meltwater seams catch the sky.
  let dusted=.017+.115*clamp(chips,.2,2.61)+.046*tire+.158*local.b+.09*tire*town+.32*channel;
  // Binder exposed by a repair has a dull skin except for small
  // patches of fresh pitch. Avoid continuous glints alongside paint.
  let fresh=smoothstep(.634,.831,.51*local.a+.32*grit.g+.27*tex0.r);
  let tar=local.g*mix(.193+.431*fresh,1.,wet);
  let polish=max(max(max(wet,max(dampRut*.85,meltSeam*.92)),tar),max(dusted,(.78-.337*fork)*enamel));
  let curbShadow=1.-single*smoothstep(.89,1.78,lateral)*.276;
  let roadCol=mix(road*(1.-weather.z*.19)*curbShadow,vec3f(.192,.203,.225),h);
  let finalRoad=mix(roadCol,vec3f(.010,.017,.012),aerialRoad*.99);
  return vec4f(finalRoad,saturate(polish*(1.-aerialRoad)*(1.-.56*outer*dust)));
}`,[marking])
const landscape=wgslFn(`
fn foreground(v:vec2f,biome:vec4f,p:vec3f,eye:vec3f,n:vec3f,sun:vec3f,light:vec3f,gold:f32,ocean:f32,visibility:f32,incoming:vec3f,
  grass:vec3f,fine:vec4f,fan:f32,marble:vec3f,shale:vec3f,pebble:vec3f,noise0:vec3f,scale:vec3f,face:vec3f,ridge:vec3f,
  snowDetail:vec3f,drift:vec3f,wind:vec3f,scree:vec3f,cavity:f32,block:vec3f,crag:vec3f,roots:vec2f,tuft:vec3f,thicket:vec3f,litterMap:vec2f,bank:f32,verge:f32,chip:f32,cover:vec4f,beds:vec3f,splits:vec3f,station:f32,braid:vec3f,hummocks:vec3f)->vec3f{
  let d=length(p-eye);
  let x=abs(v.x);
  let steep=1.-smoothstep(.45,.86,n.y);
  let meadow=mix(vec3f(.236,.117,.018),vec3f(.664,.472,.102),clamp(.56+1.36*(noise0.g-.53)+.52*(scale.r-.5),0.,1.));
  let heather=mix(vec3f(.044,.058,.017),vec3f(.202,.213,.041),noise0.b);
  let green=smoothstep(.533,.723,noise0.r+biome.g*.64+.112*(scale.r-.5)+.08*(fine.r-.5));
  let lobe=smoothstep(.12,.81,.823*fine.g+.67*(scale.r-.4)+.91*(grass.r-.45));
  let mix0=mix(meadow,heather,saturate(green+.46*lobe));
  let layer0=mix(vec3f(.137,.084,.029),mix0,.428+.72*lobe);
  let coarse=clamp(1.+2.63*(fine.g-.436)+2.*(grass.r-.551)-.7*(grass.b-.41),.239,1.64);
  let shadePatch=.45+1.09*thicket.r+.21*thicket.b;
  let gully=smoothstep(.3,.69,thicket.g+.24*scale.r-.24*noise0.b);
  let grassland=mix(layer0,layer0*vec3f(.84,1.183,1.034),gully);
  let stalk=clamp((tuft.r-.32)*1.2+.219*(tuft.b-.34)+1.,.48,1.71);
  let rawGrass=grassland*coarse*stalk*(.628+.671*scale.b)*(.98-.219*roots.r)*mix(1.,shadePatch,smoothstep(9.,34.,d));
  let floor=mix(vec3f(.101,.079,.052),vec3f(.063,.076,.029),smoothstep(.4,.64,scale.g*.69+fine.g*.36))*(.14+3.77*pebble.g*pebble.g);
  let cedar=smoothstep(.11,.858,biome.g)*smoothstep(4.04,6.09,x);
  // Dry needles accumulate under the older trees. Gaps reveal low
  // groundcover, grey sand and the roots of windthrown trees.
  let twig=clamp(.57+3.2*(tuft.r-.345)+1.23*(scale.g-.46)+.91*(grass.b-.421),.117,1.5);
  let vine=clamp(.18+1.4*(thicket.g-.357)+.53*scale.g+.42*(block.r-.5),.04,1.12);
  let drifts=cover.b+.172*roots.g+.237*(scale.b-.49)+.261*(litterMap.y-.511);
  let stand=smoothstep(.26,.79,drifts);
  let duff=mix(vec3f(.041,.027,.017),vec3f(.106,.075,.043),twig);
  let understory=mix(vec3f(.023,.026,.009),vec3f(.092,.102,.036),vine);
  let litter=clamp(.886+.791*(fine.r-.457)+.617*(thicket.r-.325)+1.51*(tuft.g-.466),.209,1.574);
  let chipsOnSoil=clamp(.949+3.692*(litterMap.x-.49)+2.261*(litterMap.y-.49),.13,2.59);
  let bracken=smoothstep(.243,.738,vine+.394*noise0.b-.132+.291*(.56-stand)+.457*(litterMap.y-.51));
  let pineFloor=mix(duff,understory,bracken)*litter*(1.-.25*stand);
  let cushion=mix(floor,pineFloor,.724+.224*smoothstep(9.,47.,x))*chipsOnSoil;
  let straw=mix(rawGrass,cushion,cedar*.982);
  let height=p.y+.14*p.x+1.5*noise0.r+.55*scale.g;
  let layer=.5+.5*sin(height*1.19+${phaseRate(.186*1.19)}*p.z+noise0.g*7.58+sin(.26*height+${phaseRate(.26*.186)}*p.z)+2.391*block.r+1.77*scale.b);
  let seam=smoothstep(.73,.98,layer)*smoothstep(.32,.773,scale.r);
  let strata=mix(shale*vec3f(1.,1.14,1.34),marble,.37+.28*noise0.b+.225*layer);
  let fissure=saturate(.4+.79*(marble.r-.55)+1.2*(shale.g-.36)+.32*(scale.g-.5));
  let quartz=clamp((block.b-.371)*2.33+.71*(block.r-.39)+.83+(scale.r-.57)*.72,.238,1.44);
  let scaleDist=steep*(1.-smoothstep(111.,354.,d));
  var edges=vec3f(1.);
  if(scaleDist>.02){edges=weathering(p,marble,shale,block,scaleDist*.83);}
  let plate=outcrop(beds,splits,n,block);
  let greywacke=dot(strata,vec3f(.279,.61,.111));
  let oxidation=smoothstep(.213,.869,scale.g+.287*(noise0.b-.421)+.237*(shale.b-.5));
  let stoneColour=mix(vec3f(.343,.373,.417),vec3f(.384,.39,.414),oxidation);
  let chips=mix(strata,vec3f(greywacke),.817);
  let stone=edges*chips*chips*stoneColour*(.53+.829*fissure)*(.882+.34*layer-.357*seam)*mix(1.,quartz,.617)*plate.a;
  let lichen=smoothstep(.74,.86,.58*scale.g+.43*fine.r+.18*noise0.b+.21*block.b)*(.55-.33*steep);
  let glaze=mix(stone,vec3f(.112,.117,.041)*(.64+marble.r),lichen);
  let broken=clamp(.742+1.471*(thicket.g-.338)+1.816*(fine.r-.471)+1.921*(tuft.g-.432),.315,1.398);
  let thorns=mix(vec3f(.014,.027,.008),vec3f(.075,.068,.029),smoothstep(.23,.84,block.b+.67*(thicket.r-.42)));
  let soft=cover.a*smoothstep(34.,89.,x)*smoothstep(.451,.689,n.y)*
    smoothstep(.286,.694,cover.g+.409*(thicket.r-.442)+.591*(fine.g-.41));
  let rock=mix(glaze,thorns*broken,soft)*mix(1.,broken,.65*cover.a*smoothstep(104.,362.,d));
  let bankFace=(1.-smoothstep(10.,42.,bank))*smoothstep(5.,15.,x)*(1.-smoothstep(.54,.87,n.y));
  let ledge=max(max(bankFace,steep),smoothstep(.249,.507,biome.r+(scale.b-.5)*.19)*smoothstep(5.5,9.,x));
  let dirt=pow(pebble,vec3f(2.23))*vec3f(.81,.832,.884)*(.58+.59*scale.r);
  let bound=x+.43*(scale.b-.5)+.16*(grass.r-.5)+.69*(pebble.r-.48)+.15*(fine.g-.42);
  let stony=smoothstep(.28,.65,biome.r+.11*(scale.g-.5));
  let grey=dot(dirt,vec3f(.27,.54,.19));
  let weather=clamp(.529+.236*block.r+.176*scale.b+.219*noise0.g,.5,1.);
  let shingleTone=mix(vec3f(.36,.42,.48),vec3f(.763,.783,.872),weather);
  let gravelBed=grey*shingleTone*clamp(.524+.687*scale.r+.247*noise0.g+1.67*(shale.g-.44),.294,1.4);
  let shore=1.-smoothstep(1.11,3.88,bank+(scale.r-.5)*1.97+.54*(pebble.b-.37));
  let soften=smoothstep(.376,1.016,mix(n.y,block.r,.23));
  // Hooker Valley. Short olive-gold pasture grows between sparse drifts
  // of greywacke. Small woody plants gather around the wetter margins.
  // Subdivide the washed-out hollows of the orthophoto with individual
  // sheaves (millimetres) and a second survey footprint (decametres).
  let drainage=.69*(fine.a-.497)+.82*(fan-.5);
  let water=cover.b+drainage*.41+.316*(thicket.b-.43)+.33*(grass.g-.52);
  let bed=clamp(1.02+1.37*drainage+.715*(thicket.g-.416)+1.83*(grass.g-.587)+1.1*(fine.r-.476),.136,1.68);
  let strawMat=mix(vec3f(.171,.1,.038),vec3f(.349,.248,.116),saturate(.21+.458*noise0.g+.553*(scale.b-.4)));
  let greenMat=mix(vec3f(.062,.061,.009),vec3f(.219,.193,.056),saturate(.44+1.1*drainage+.76*thicket.r));
  let dry=mix(strawMat,greenMat,smoothstep(.294,.633,water));
  let tussock=mix(dry,straw*vec3f(.645,.678,.991),.301)*bed;
  let seed=saturate(.52+.472*(scale.g-.47)+.38*(block.r-.52)+.97*(thicket.r-.588)+.33*(grass.r-.45));
  let undergrowth=mix(vec3f(.014,.022,.013),vec3f(.106,.107,.058),seed)*(.56+.52*coarse);
  let woody=smoothstep(.196,.831,cover.g+.36*(fine.g-.438)+.371*(thicket.g-.4)-.18*(grass.r-.52)-.623*drainage);
  let hebe=mix(tussock,undergrowth,woody);
  let bare=smoothstep(.146,.715,cover.r+.52*(grass.r-.486)+.41*(pebble.b-.38)+.352*(scale.g-.48));
  let schist=mix(gravelBed,rock,.42+.31*scale.r)*mix(.88,1.84,seed);
  let stubble=clamp(1.+4.08*(tuft.r-.35)+1.42*(grass.r-.668)+1.52*(thicket.r-.342)+1.17*(chip-.5),.24,2.29);
  let rubble=clamp(.811+3.411*(pebble.g-.5)+3.71*(chip-.52)+1.69*(marble.b-.47),.163,2.34);
  let terraceZone=1.-smoothstep(4140.,5380.,station)+smoothstep(31938.,32400.,station);
  // Curled fescue close to the eye. A few metres on, let the fine
  // stalks merge into earlier, coarser layers of straw and gravel.
  let transition=smoothstep(6.,24.,d);
  let stipe=mix(5.93*(litterMap.x-.35)+6.64*(chip-.5),14.87*(chip-.5),transition);
  let thatch=clamp(.91+3.02*(tuft.r-.35)+1.14*(grass.r-.668)+1.14*(thicket.r-.342)+stipe,.067,3.819);
  let strawTint=mix(vec3f(.731,.911,1.064),vec3f(.656,.816,.787),transition);
  let harvest=mix(stubble*vec3f(.917,.98,1.173),(.058+.977*thatch)*strawTint,terraceZone);
  // Bleached chips follow the old channels of the river. Keep the
  // hummocks of dark soil between them visible through the stubble.
  let cleft=2.45*(pebble.g-.501)+.82*(tuft.b-.421)+.823*(chip-.51);
  let bleached=terraceZone*smoothstep(.293,.729,bare+cleft+.24*(fine.a-.43));
  let seams=smoothstep(.283,.762,thicket.g+.273*(scale.b-.483)+.781*drainage+.083);
  let bedrock=mix(vec3f(.387,.374,.357),vec3f(.161,.155,.139),bare*(1.-.73*seams));
  let exposedScree=mix(schist,bedrock,bleached*.852);
  let scatter=terraceZone*smoothstep(.14,.39,cover.r+.85*cleft)*(1.-woody*.721);
  // The broad flats are almost edge-on. Retain the lee of each
  // hummock after the separate leaves have merged with their roots.
  let flatsWeight=terraceZone*smoothstep(47.,139.,d)*(1.-smoothstep(441.,892.,d))*smoothstep(6.7,16.,x);
  let clump=hummocks-vec3f(.344,.433,.384);
  let colony=clamp(1.059+3.846*clump.r+1.361*clump.b,.277,1.873);
  let heath=smoothstep(.056,.281,clump.g+.52*clump.r+.24*(water-.52));
  let goldReed=hebe*harvest*mix(vec3f(1.),vec3f(1.126,.982,.873)*colony,flatsWeight);
  let low=mix(goldReed,undergrowth*.713,flatsWeight*heath);
  let terrace=mix(low,exposedScree*rubble*mix(1.,colony,flatsWeight*.839),max(bare,scatter*.859));
  // On the outer terraces coarse scrub takes over from the short grass.
  // Its branching fingers and shingle channels break the old straight
  // boundary where the road terrain intersects the elevation survey.
  let skirts=(1.-ocean)*smoothstep(139.,425.,x+81.*(noise0.r-.5)+63.*drainage);
  let outcrop=clamp(.62+.69*(cover.g-.4)+.271*(cover.b-.42)-.42*cover.r-.89*drainage,.04,.97);
  let copses=smoothstep(.148,.646,outcrop+.61*(thicket.r-.41)+.247*(fine.r-.44));
  let wooded=mix(vec3f(.016,.019,.009),vec3f(.047,.051,.021),seed)*broken;
  let apron=mix(schist*vec3f(.735,.772,.826),wooded,copses)*clamp(1.+2.1*drainage,.216,1.53);
  let flats=mix(straw,mix(terrace,apron,skirts),cover.a);
  let toe=smoothstep(.107,.539,biome.r)*smoothstep(5.74,8.21,x)*smoothstep(.453,.79,n.y)
    *(1.-smoothstep(10.,29.,x+4.7*(scale.r-.5)+4.3*(thicket.g-.5)));
  let screeLuma=clamp(.714+2.742*(thicket.r-.432)+1.91*(tuft.b-.414),.429,1.31);
  let talus=gravelBed*(.766+.81*(block.g-.44))*mix(1.,rubble,.875)*screeLuma;
  let soil=smoothstep(.477,.644,.397*scale.b+.43*noise0.g+.29*thicket.r+.291*(grass.b-.51)+.181*(.52-shale.g));
  let screeBed=mix(rock,mix(talus,thorns*broken*.91,soil*.667),toe);
  let coast=mix(mix(flats,screeBed,ledge),mix(rock,gravelBed,soften),shore);
  let chippings=clamp(.99+6.13*(chip-.5),.121,2.791);
  let edge=smoothstep(verge-.437,verge+.537+1.43*stony,bound-stony*.39+.213*(chip-.5));
  let rollover=smoothstep(3.542,verge+.038,x);
  // A graded apron. Use plan-view fields here. The planar dip used
  // for the surrounding rock projects nearly edge-on at the verge.
  let loose=clamp(1.+1.68*(fine.r-.478)+.723*(fine.a-.5)+1.23*(thicket.b-.437),.49,1.68);
  let pullout=smoothstep(4.65,6.98,verge);
  let drag=.27*(noise0.g-.53)+.164*(fan-.46)+.138*(fine.a-.5)+.079*(tuft.g-.451);
  let rut=abs(abs(x-4.844-.237*(verge-6.387)+drag)-.752);
  let wheel=(1.-smoothstep(.056,.316,rut))*(.592+.512*noise0.r);
  let shoulderLine=1.-smoothstep(.051,.316,abs(x-3.79+.549*drag));
  let washed=1.-smoothstep(.217,.817,verge-x+.361*(fine.g-.426));
  let dustcoat=mix(vec3f(.551,.604,.614),vec3f(.636,.576,.492),
    washed*(.386+.431*noise0.r));
  let wear=1.-.244*wheel*pullout-.186*shoulderLine;
  let ballast=dot(pebble,vec3f(.274,.558,.168));
  let chipBed=ballast*ballast*clamp(.754+.244*loose,.64,1.173);
  let shoulder=chipBed*dustcoat*chippings*(1.-.219*rollover)*wear;
  let podocarp=smoothstep(.334,.819,cover.g+.512*(thicket.g-.511)+.773*(grass.b-.543));
  let soilLayer=mix(vec3f(.012,.022,.011),vec3f(.104,.113,.034),seed);
  let foliage=soilLayer*clamp(1.+2.982*(thicket.r-.425)+1.771*(grass.g-.5)+1.537*(fine.b-.56),.186,1.792);
  let canopy=podocarp*ocean*smoothstep(.432,.677,n.y)*smoothstep(1.885,5.693,bank);
  let cliff=mix(coast,foliage,canopy);
  let highStone=smoothstep(.62,.973,biome.b)*smoothstep(26.,117.,x);
  let slate=mix(cliff,dot(cliff,vec3f(.252,.616,.132))*vec3f(.753,.827,.954),.823*highStone);
  let under=mix(shoulder*(1.-stony*.323),slate,edge);
  let lee=(.164-.136*dot(n,sun))*(.237+.51*noise0.b);
  let crust=.38*scale.b+.22*noise0.g+.673*n.y-.456*steep+.58*(shale.g-.397)+.364*(snowDetail.b-.655);
  let scoured=smoothstep(.591,.801,.44*noise0.b+.36*scale.r+.28*thicket.r+.185*fine.b-.127*n.z+.34*steep);
  let grit=smoothstep(.177,.591,x-3.77+1.41*(grass.g-.5)+.614*(pebble.g-.423));
  let driftLimit=3.79+.273*(pebble.b-.437)+.22*(scale.r-.451);
  // The snowline sets the local supply of snow. Melt and prevailing
  // wind expose dark patches instead of turning every meadow grey.
  let overhang=smoothstep(19.,118.,x);
  let windward=smoothstep(.11,.61,.35*n.x-.27*n.z+.56*scoured+.175*steep);
  let erosion=clamp(.434*(marble.r-.469)+.386*(shale.r-.373)+.416*(block.g-.448)+
                   .56*(scale.b-.52)+.32*(thicket.r-.413)+.486*(fine.g-.469),-.43,.48);
  let aspect=.37*(noise0.r-.53)+.237*(noise0.b-.41)+.163*(n.y-.76)+lee*.63;
  let deposit=biome.b+.218*overhang+aspect+erosion-.243*windward-.159*steep;
  let blanket=smoothstep(.536,.769,deposit)*smoothstep(0.,.189,biome.b);
  let pack=mix(biome.b,blanket,mix(overhang,1.,smoothstep(.047,.346,biome.b)));
  // Snow fills joints first. A wind-scoured ridge has a much shorter
  // transition at a rock lip than on the floor of the hanging valley.
  let spur=smoothstep(52.,198.,x)*smoothstep(.12,.42,biome.r+.076)*
    (1.-smoothstep(.69,.999,n.y));
  let split=clamp(1.77*(beds.r-.482)+1.64*(splits.r-.497)+1.37*(fissure-.52)+
    1.44*(block.g-.434)+.832*(scale.b-.53)-seam*.233,-.76,.72);
  let fresh=crust+lee-.36*scoured+.284*erosion;
  let retention=fresh+spur*(.397*split-.237)+steep*.113*(plate.a-.975);
  let ledgeWidth=mix(.249,.058,smoothstep(.014,.36,max(spur,steep)));
  let torri=smoothstep(13236.,13392.,station)*(1.-smoothstep(14417.,14678.,station))*
    smoothstep(14.,57.,v.x)*(1.-smoothstep(406.,534.,v.x));
  // The avalanche fans are mostly covered. Scour the convex lips in
  // little runs along the bedding. Keep a shelf of firn over the joint,
  // then transition into broken rock over centimetres, not metres.
  let breakage=saturate(.38+.81*(beds.g-.476)+.67*(shale.g-.431)+
      .56*(thicket.g-.417)+.66*(splits.b-.51)+.58*(scale.r-.47));
  let settle=retention+torri*(.21*(breakage-.44)+.095*(noise0.g-.44)+.022-.185*steep-.065*scoured);
  let width=mix(ledgeWidth,.093+.044*breakage,torri);
  let snow=pack*smoothstep(driftLimit-.19,driftLimit+.38,bound)*
    smoothstep(.522-width,.522+width,settle);
  let slush=1.-grit;
  let fluke=vec3f(wind.r-.5,0.,wind.g-.5);
  let detail=mix(.85*scree,mix((.34+1.09*shore)*scree,mix(face*.823+ridge*.691+crag*.913+plate.rgb*.86,scree*1.17+plate.rgb*.311,toe),ledge),smoothstep(4.12,5.,x));
  let ripple=vec3f(drift.r,0.,drift.g)-vec3f(.5,0.,.5);
  let facet=normalize(cross(dpdx(p),dpdy(p)));
  let cut=normalize(mix(n,facet*sign(dot(n,facet)),.42*ledge*(1.-snow*.92)));
  let scab=vec3f(thicket.r-.49,0.,thicket.g-.481)*.132;
  let rime=ripple*1.85+fluke*1.32+scab*(.62+.72*scoured);
  // Wind-carved sastrugi ribs & asymmetric lee troughs on the pass snowfield,
  // plus subtle ski/boot tracks across the open slopes (only evaluated on Torri).
  var sastrugiN=vec3f(0.);
  var trackN=vec3f(0.);
  var trough=0.;
  var trackGroove=0.;
  if(torri>.001&&snow>.001){
    let windAxis=p.x*.185+p.z*.125+1.8*(wind.r-.5)+.9*(drift.r-.5);
    let sastrugiWave=sin(windAxis*2.35+sin(windAxis*.72)*1.15);
    let sastrugiSlope=cos(windAxis*2.35+sin(windAxis*.72)*1.15)*(1.+1.15*.72*cos(windAxis*.72));
    let sastrugiMask=torri*smoothstep(4.5,14.,x)*(1.-steep*.65);
    sastrugiN=vec3f(sastrugiSlope*.185,0.,sastrugiSlope*.125)*(.54+.39*scoured)*sastrugiMask;
    let trackCoord=p.x*.31-p.z*.14+2.2*(noise0.r-.5);
    trackGroove=smoothstep(.92,.992,abs(sin(trackCoord)))*torri*smoothstep(10.,28.,x)*(1.-smoothstep(85.,160.,d));
    trackN=vec3f(.22,0.,-.10)*sin(trackCoord*2.)*trackGroove;
    trough=saturate(.5-.5*sastrugiWave)*sastrugiMask;
  }
  // Disrupt the slope normal at exposed limestone edges.
  let edgePack=torri*(1.-smoothstep(.03,.296,abs(settle-.522)));
  let curl=vec3f(wind.r+wind.g-1.,0.,.71*(drift.r-wind.r));
  let chipFace=ridge*1.21+crag*1.073+plate.rgb*.371;
  let bankN=detail+chipFace*edgePack;
  let dn=normalize(cut+mix(bankN,rime*(1.+.22*torri)+curl*torri*(.68+.85*scoured)+sastrugiN+trackN+edgePack*scab*3.,snow));
  let submerged=max(smoothstep(8.,17.,x)*min(1.,biome.a)*(1.-ocean*.616*smoothstep(.7,3.,bank)),smoothstep(1.15,1.78,biome.a))*(1.-steep);
  let moss=smoothstep(.54,.831,.317*scale.b+.645*block.r+.37*fine.r);
  let waterline=1.-smoothstep(.089,.836,bank+.47*(scale.g-.5)+.41*(pebble.b-.33)+.494*(tuft.r-.32));
  let damp=max(waterline,max(0.,-biome.a)*smoothstep(.157,.774,block.g+.24*scale.g));
  let weathered=mix(under,vec3f(.092,.135,.048)*(.26+.794*scale.g),moss*damp*.79)*(1.-.59*damp);
  let shingle=mix(weathered,gravelBed,submerged*(1.-steep*.88)*(.43+.386*scale.g));
  let pebbled=clamp(.827+2.39*(scale.r-.45)+2.4*(block.b-.436)+2.64*(pebble.g-.49)+1.51*(marble.g-.49),.316,1.83);
  let littoral=ocean*(1.-smoothstep(1.7,6.4,bank))*(1.-smoothstep(84.,293.,d)*.38);
  // Continue the shingle into stony washouts above the water line.
  let fanBed=stony*submerged*(1.-ocean);
  let washStone=max(shore*(1.-snow)*.861,max(littoral,fanBed));
  let rocky=mix(1.,rubble*.47+pebbled*.53,washStone);
  let wetStone=rocky*shingle*(1.-.48*waterline);
  let depth=clamp(.826+.37*(scale.b-.51)+.291*(grass.g-.51)+.15*(block.g-.47)+.645*(snowDetail.g-.72),.581,1.21);
  let dust=mix(vec3f(.794,.905,1.),vec3f(.355,.315,.282),.78*slush*(.64+.68*pebble.b)+.28*scoured);
  let moraine=clamp(.826+2.16*erosion+.82*(noise0.b-.47),.291,1.38);
  let mixRock=mix(talus,rock,smoothstep(.029,.418,steep+.311*biome.r+.31*scoured));
  let rockBed=mix(wetStone,mixRock*vec3f(.84,.852,.88)*moraine,
    smoothstep(.129,.811,biome.b)*smoothstep(8.,69.,x));
  let chalk=dot(rockBed,vec3f(.299,.58,.121))*vec3f(.924,.929,.971);
  let shaleFace=mix(chalk,stone*vec3f(.87,.833,.796),.35)*
    clamp(1.+.81*(breakage-.5)+.86*(block.g-.47)-.217*edgePack,.34,1.62);
  let ice=vec3f(.93,.945,.975)*(.76+.29*depth+.19*(snowDetail.b-.681))*(1.-.052*trough-.09*trackGroove);
  // Pale fractured dolomite reflects skylight from the surrounding
  // snow. A dark contact texture alone reads as a hole in a drift.
  let torriStone=max(shaleFace,vec3f(.217,.209,.197)*(.64+.67*breakage));
  let surface=mix(mix(rockBed,torriStone,torri),mix(dust*depth,ice,torri),snow);
  let side=clamp(n.y*.54+.529,0.,1.);
  let ao=mix(1.,clamp(.346+.63*plate.a,.42,1.19),ledge*(1.-toe)*(1.-snow))*mix(.54,1.,side)*(.67+.46*fine.g+.22*scale.b)*mix(1.,.38+.79*fissure,ledge)*(1.-.107*trough*snow-.16*trackGroove*snow);
  let skyLight=mix(incoming*.245+vec3f(.062,.075,.085)*ledge,vec3f(.19,.225,.285),snow*.64);
  let reflectedSky=vec3f(.146,.197,.286)*(.64+.48*side);
  // Exposed coastal cuts see the bright seaward horizon even in the
  // lee of the sun. Favour the west-facing rock and keep local fissures
  // and crevices darker. The existing vertical sky term remains separate.
  let exposure=saturate(.51-.46*n.x+.19*n.y);
  let horizon=mix(vec3f(.137,.172,.209),vec3f(.202,.157,.113),gold);
  let seaFill=horizon*(ocean*exposure*(.36+.64*ao)*(.39+.61*cavity));
  let shade=mix(skyLight,reflectedSky,torri*(.38+.62*snow))*ao*cavity+seaFill;
  let slopeLight=max(dot(dn,sun),0.);
  let direct=(1.-roots.g*.397)*slopeLight*(.76+.372*noise0.r)*visibility*(.31+.69*cavity)*
    (1.+torri*(.66*slopeLight-.49-.14*edgePack-.072*trough));
  let glintGrain=smoothstep(.76,.98,grass.r*.58+snowDetail.b*.42);
  // The rolled bank collects cool skylight. Its small hollows see
  // very little direct sun once the lip masks the lower hemisphere.
  let hollow=torri*snow*saturate(.635*trough+.46*edgePack+.61*(1.-smoothstep(.24,.89,slopeLight)));
  // Wind ripple relief changes the normal and sky visibility. Let
  // the sun map and the actual slope govern the direct component.
  let bounce=torri*(1.-snow)*vec3f(.092,.107,.137)*(.57+.43*side);
  let snowLight=shade*mix(vec3f(1.),vec3f(.54,.685,.903),hollow)+light*direct+bounce;
  let crystal=snow*pow(max(0.,dot(normalize(normalize(eye-p)+sun),dn)),72.)*visibility*(1.25+22.*glintGrain);
  let spangle=pow(max(dot(normalize(normalize(eye-p)+sun),dn),0.),139.)*damp*visibility;
  let snowAngle=pow(max(0.,dot(normalize(eye-p),sun)),8.);
  let sheen=pow(saturate(.988+.38*(grass.r-.5)+.44*(snowDetail.b-.89)+.24*(fine.b-.5)),28.);
  let sparks=snow*visibility*sheen*(.13+.28*snowAngle)*(1.-smoothstep(5.,74.,d));
  let color=surface*(1.-.52*roots.r)*snowLight+(crystal+.274*spangle+sparks)*light;
  // The lake road turns in front of successive old moraine ramps.
  // On the larger shoulders keep short scrub and loose gravel visible
  // beyond the last individual plants in the streamed tiles.
  let ramp=smoothstep(3780.,4180.,station)*(1.-smoothstep(8340.,9060.,station))*
    smoothstep(46.,137.,-v.x)*smoothstep(11.,43.,p.y);
  var hill=color;
  // A bright, coarse deposit above a narrow wet seam. Preserve dark
  // streaks of larger greywacke along former channels through the bars.
  if(biome.a>1.01&&(abs(station-2808.)<221.||abs(station-8240.)<221.)){
    let flecks=(1.-smoothstep(14.,52.,d))*(1.46*(pebble.g-.513)+1.25*(chip-.496));
    // Break up the broad beds of former channels with gravel of
    // different sizes. Keep the pale sediment from clipping to a
    // uniform ribbon when the sun strikes the flat fan.
    let furrows=.54*(block.b-.46)+.47*(scale.r-.47)+.83*(shale.g-.442);
    let grain=clamp(1.+flecks+.94*(braid.b-.5)+1.63*(pebble.g-.5)+.69*(fine.a-.48)+.53*(chip-.48),.29,1.54);
    let gravel=grain*clamp(.964+.866*furrows+.96*(thicket.r-.432),.62,1.36);
    let shelf=smoothstep(.017,.36,bank+.16*(fine.a-.5)+.15*(pebble.g-.4));
    let silt=mix(vec3f(.109,.122,.133),vec3f(.209,.205,.191),smoothstep(.13,.87,braid.r+.19*braid.g+furrows+.23*(pebble.g-.5)));
    let dryBar=silt*gravel*(shade+direct*light)*(.56+.44*shelf)*(.59+.41*cavity);
    let bar=dryBar*(1.-.39*roots.r)+.167*(1.-shelf)*spangle*light;
    let margin=smoothstep(1.01,1.59,biome.a)*(1.-smoothstep(1.6,3.6,bank));
    hill=mix(color,bar,.78*margin);
  }
  // Extend the texture of the bush through the gaps between crowns
  // and inland past the last individual trees. Vary the sunlit
  // side with the local folds rather than brightening the terrain.
  let mantle=ocean*cover.a*smoothstep(187.,356.,v.x)*smoothstep(214.,552.,d);
  if(mantle>.0){
    let underleaf=smoothstep(.18,.79,cover.g-.281*steep+.531*(scale.g-.448)+.593*(thicket.r-.431));
    let lobe=clamp(3.7*(thicket.g-.472)+3.3*(tuft.r-.435)+2.18*(scale.g-.472)+1.9*(block.g-.419),-1.,1.);
    let glint=normalize(n+face*1.627+ridge*.721+crag*.916);
    let faceLight=visibility*max(.0,dot(glint,sun));
    let leaf=mix(vec3f(.012,.019,.013),vec3f(.064,.075,.031),seed);
    let floor=vec3f(.15,.221,.34)*(.729+.371*cavity);
    let lit=leaf*(.947+.831*lobe)*(floor+.899*faceLight*light);
    hill=mix(color,lit,mantle*underleaf*.871);
  }
  if(ramp>0.){
    let driftLine=thicket.g-.477;
    let shaleChip=thicket.r-.454;
    let rill=clamp(3.31*driftLine+2.16*shaleChip+2.34*(block.r-.48),-.92,.97);
    let run=clamp(.56*cover.r+.24*steep+.361*(1.-cover.g)+.239*drainage-.381*woody,.0,1.);
    let chute=smoothstep(.403,.659,run+.294*rill-.388*driftLine+.236*shaleChip);
    let growth=smoothstep(.211,.647,cover.g+.409*(scale.b-.411)-.256*drainage-.084*run+.4*driftLine);
    let dryMat=mix(vec3f(.056,.051,.024),vec3f(.143,.126,.079),seed);
    let crowns=mix(dryMat,vec3f(.032,.038,.016),growth);
    let debris=mix(vec3f(.092,.085,.081),vec3f(.191,.192,.205),seed);
    let detailTone=clamp(.961+.63*rill+3.817*shaleChip+3.82*driftLine+1.71*(tuft.r-.416),.216,1.741);
    let coverColor=mix(crowns,debris,chute)*detailTone;
    let tilt=normalize(n+1.12*face+.693*crag+.97*ridge);
    let lit=max(0.,dot(tilt,sun))*visibility;
    let openSky=vec3f(.372,.408,.487)*(.57+.49*side)*(.513+.617*cavity);
    let bounced=coverColor*(openSky+.699*lit*light);
    hill=mix(color,bounced,.773*ramp);
  }
  if(biome.g<0.){
    // Deep shadowed garden undergrowth & dark humus between stepped village houses
    // (eliminating bright cold blue-grey NZ rock peeking between upper Varenna walls).
    let laurel=clamp(1.872*(thicket.g-.43)+.96*(tuft.r-.461)+1.237*(fine.r-.435)+.423,.0,1.);
    let scrub=mix(vec3f(.008,.015,.009),vec3f(.032,.044,.024),laurel);
    let bloom=mix(vec3f(.08,.11,.10),vec3f(.11,.14,.12),side);
    let direct=max(.0,dot(normalize(n+.723*face+.423*crag),sun))*visibility;
    let carpet=scrub*(light*direct*.76+bloom)*(.48+.58*cavity)*(.627+.72*scale.r);
    let shaleOutcrop=smoothstep(.52,.84,.729*noise0.g+.36*block.r-.29*scale.b);
    hill=mix(hill,carpet,smoothstep(.0,.792,-biome.g)*(.99-.10*shaleOutcrop));
  }
  // Monte di Vezio deep mottled forest floor & soft vegetated Como dolomite
  // cliff faces (smooth transition across Tile 29/30 -> zero s=5400 seam, zero
  // flat triangle faceting via smooth interpolated vezioN normal!).
  let vezio=smoothstep(5060.,5240.,station)*(1.-smoothstep(6960.,7160.,station))*smoothstep(-4.,-22.,v.x);
  let southSpit=smoothstep(5100.,5250.,station)*(1.-smoothstep(5720.,5795.,station))*smoothstep(3.5,11.,v.x)*smoothstep(4.1,4.9,p.y);
  // Shadowed garden humus & mossy masonry on steep hillside terrain slivers
  // peeking between stepped Porto Lario houses & northern bay exit (u=890..1020).
  let villageBank=smoothstep(5660.,5760.,station)*(1.-smoothstep(6440.,6600.,station))*smoothstep(12.,34.,v.x)*(1.-smoothstep(118.,142.,v.x))*smoothstep(5.4,8.5,p.y);
  // From high aerial hillside vantages (eye.y > 160 m), fold the distant beige
  // bypass road verge (s=5060..6350, |v.x|<34) seamlessly into dark woodland.
  let aerialVerge=smoothstep(220.,440.,d)*smoothstep(160.,280.,eye.y)*smoothstep(5060.,5220.,station)*(1.-smoothstep(6320.,6460.,station))*(1.-smoothstep(20.,40.,abs(v.x)))*smoothstep(4.1,4.8,p.y);
  // Warm-neutral wooded leaf-litter & olive humus across BOTH shaded bypass verges
  // (s=5420..6640, |v.x|<28) so canopy-shaded ground never shifts indigo-blue!
  let roadForest=smoothstep(5380.,5470.,station)*(1.-smoothstep(6480.,6640.,station))*(1.-smoothstep(14.,28.,abs(v.x)))*smoothstep(4.1,4.9,p.y);
  let vezioZone=max(max(vezio,southSpit),max(max(aerialVerge,villageBank),roadForest));
  if(vezioZone>.001){
    let lowView=1.-smoothstep(120.,240.,eye.y);
    let cragZone=smoothstep(5520.,5600.,station)*(1.-smoothstep(6300.,6380.,station))*smoothstep(-34.,-52.,v.x);
    let scarMask=vezio*cragZone*smoothstep(.34,.68,biome.r)*(1.-smoothstep(.20,.56,-biome.g));
    let farRidge=smoothstep(740.,1320.,d)*vezio*lowView;
    // Smooth interpolated micro-relief normal (ZERO flat cross(dpdx,dpdy) facet!)
    let vezioN=normalize(n+detail*.52+(face*.68+ridge*.52+crag*.74)*.36);
    // Deep, high-contrast mottled forest understory (rich dark pine humus & leaf
    // litter) so gaps between tree crowns never read as flat untextured green grass.
    let canopyTex=clamp(.32+.75*(thicket.r-.42)+.55*(scale.g-.45)+.45*(noise0.g-.42)+.35*(fine.r-.45),0.,1.);
    let nearMoss=mix(vec3f(.005,.011,.007),vec3f(.020,.032,.017),canopyTex);
    let roadHumus=mix(vec3f(.016,.020,.012),vec3f(.040,.045,.024),canopyTex);
    let north=smoothstep(6340.,6372.,station)*(1.-smoothstep(6430.,6462.,station));
    let coppice=max(north,smoothstep(5450.,5476.,station)*(1.-smoothstep(5545.,5580.,station)));
    // The shared bank grid measures v.x from the main road. Over
    // the first 70 m the exit diverges about quadratically.
    let forkDistance=max(0.,min(station-5460.,6440.-station));
    // Offset the soil edge by the paved fan and the planting setback
    // on the southern arm. Its station is measured on the main grade.
    let uFork=1.1*(station-5460.);
    let travel=saturate((uFork-${larioApron.start}.)/${larioApron.span}.);
    let bulb=sin(3.14159265*travel*(1.+${larioApron.skew}*(1.-travel)));
    let fan=${larioApron.width}*bulb*bulb;
    let outer=v.x-forkDistance*(.023+.00364*forkDistance)-fan;
    let meadowEdge=smoothstep(3.68,5.27,outer+.65*(thicket.r-.5)+.84*(fine.r-.5));
    let mulched=mix(roadHumus,cushion,.281)*clamp(.321+.392*litter+.284*pebbled+.37*(litterMap.x-.256),.28,2.23);
    let turf=rawGrass*vec3f(.68,.937,.728)*clamp(.6+.46*thatch,.42,1.48);
    let shoulderX=select(-v.x,outer,v.x>0.);
    let debris=smoothstep(3.18,3.92,shoulderX)*(1.-smoothstep(4.2,5.61,shoulderX+.361*drag));
    let chips=vec3f(.745,.562,.387)*chipBed*(.47+.62*chipsOnSoil+.41*litter);
    let soil=mix(mulched,mix(roadHumus,turf,.54),meadowEdge);
    let vergeSoil=mix(soil,chips,debris*.637);
    let humus=mix(roadHumus,vergeSoil,coppice);
    let farMoss=mix(vec3f(.006,.013,.011),vec3f(.018,.029,.020),canopyTex);
    let mossTone=mix(mix(nearMoss,humus,roadForest*(1.-aerialVerge)),farMoss,farRidge);
    let incLum=dot(incoming,vec3f(.28,.54,.18));
    let neutralInc=mix(incoming,vec3f(incLum)*vec3f(.96,1.00,.86),roadForest*.78);
    let floorAmbient=mix(vec3f(.018,.028,.030),vec3f(.030,.034,.024),roadForest);
    let forestFloor=mossTone*(neutralInc*.22+floorAmbient*side+light*max(0.,dot(vezioN,sun))*visibility*.48);
    hill=mix(hill,forestFloor,vezioZone*(1.-scarMask)*.96);
    // High-aerial craggy dark maquis & exposed rock breakup across the s=5150..5660
    // approach embankment (strictly eye.y > 150 m -> zero change in targa-cabin).
    let hiEmbank=smoothstep(150.,250.,eye.y)*smoothstep(5150.,5220.,station)*(1.-smoothstep(5620.,5700.,station))*smoothstep(-38.,-22.,v.x)*(1.-smoothstep(34.,48.,v.x));
    if(hiEmbank>.001){
      let maqPatch=smoothstep(.28,.72,thicket.g*.55+scale.r*.45+.30*sin(p.z*.19+p.x*.15+noise0.r*4.5));
      let cragRock=vec3f(.038,.037,.034)*(.55+.9*fissure);
      let darkMaq=mix(vec3f(.003,.008,.005),cragRock,smoothstep(.44,.82,steep+.32*maqPatch)*maqPatch);
      let embN=normalize(vezioN+vec3f(scale.r-.5,0.,thicket.g-.5)*1.35);
      let embLit=darkMaq*(incoming*.20+vec3f(.020,.028,.030)*side+light*max(0.,dot(embN,sun))*visibility*.52);
      hill=mix(hill,embLit,hiEmbank*.94);
    }
    if(scarMask>.001){
      // Rugged vegetated Como dolomite crag drop-offs: dark-weathered grey limestone
      // etched by deep vertical karst fractures & mossy olive-slate horizontal ledges
      // (eliminating chalky white patches on hillside while keeping rugged rock in lake-vista).
      let strataBand=.5+.5*sin(p.y*.96+p.z*.08+noise0.r*5.4+scale.r*3.6);
      let vertCrack=smoothstep(.36,.78,sin(p.z*.62+p.y*.16+noise0.g*7.4+thicket.r*2.6)*.5+.5);
      let microFract=smoothstep(.38,.78,sin(p.z*1.42-p.y*.68+marble.r*5.2)*.5+.5);
      let fissureDark=max(smoothstep(.38,.80,strataBand)*smoothstep(.12,.52,scale.r),max(vertCrack*.88,microFract*.62));
      let shelfMoss=smoothstep(.40,.76,n.y+.26*(noise0.g-.45)+.22*(thicket.r-.46));
      let benchVeg=saturate(shelfMoss*(.66+.34*strataBand)+(1.-lowView)*.24*smoothstep(.25,.75,thicket.r));
      let cliffFace=smoothstep(.80,.46,n.y);
      let brightLime=mix(vec3f(.076,.080,.080),vec3f(.154,.160,.156),max(cliffFace*.85,lowView*.68));
      let limeRock=mix(vec3f(.032,.036,.037),brightLime,clamp(.28+.50*fissure+.30*(marble.r-.42),0.,1.))*(1.-.74*fissureDark);
      let limeAlbedo=mix(limeRock,vec3f(.011,.021,.013),benchVeg*.88);
      let scarLit=limeAlbedo*(incoming*.22+vec3f(.028,.038,.046)*side+light*max(0.,dot(vezioN,sun))*visibility*(.68+.24*cavity));
      hill=mix(hill,scarLit,scarMask*.94);
    }
    hill=mix(hill,vec3f(.042,.068,.098),.14*farRidge);
  }
  let delta=outwashPlain(hill,station,p.x,p.y,n,light*visibility,sun,fine,fan,noise0,braid);
  return aerial(delta,p,eye,sun,gold);
}`,[air,fissures,rockFace,alluvium])

function projectionWeights(n){
  const q=n.abs().pow(4)
  return q.div(q.x.add(q.y).add(q.z).max(.0001))
}

// Compute explicit derivatives in uniform control flow, then skip axis
// texture fetches whose blend weight is < 0.008 (50-65% fewer triplanar
// fetches on gentle hills, flat ground, and planar rock faces).
const triColor=wgslFn(`
fn triColor(mapTex:texture_2d<f32>, sm:sampler, p:vec3f, w:vec3f, scale:f32, gradScale:f32, used:f32)->vec3f{
  let ux=p.zy*scale; let uy=p.xz*scale; let uz=p.xy*scale;
  let dxx=dpdx(ux)*gradScale; let dyx=dpdy(ux)*gradScale;
  let dxy=dpdx(uy)*gradScale; let dyy=dpdy(uy)*gradScale;
  let dxz=dpdx(uz)*gradScale; let dyz=dpdy(uz)*gradScale;
  if(used<=0.){return vec3f(0.);}
  var acc=vec3f(0.);
  var ws=0.;
  if(w.x>.008){acc+=textureSampleGrad(mapTex,sm,ux,dxx,dyx).rgb*w.x;ws+=w.x;}
  if(w.y>.008){acc+=textureSampleGrad(mapTex,sm,uy,dxy,dyy).rgb*w.y;ws+=w.y;}
  if(w.z>.008){acc+=textureSampleGrad(mapTex,sm,uz,dxz,dyz).rgb*w.z;ws+=w.z;}
  return acc/max(ws,.0001);
}`)
const triNormal=wgslFn(`
fn triNormal(mapTex:texture_2d<f32>, sm:sampler, p:vec3f, w:vec3f, scale:f32, gradScale:f32, useGB:f32, used:f32)->vec3f{
  let ux=p.zy*scale; let uy=p.xz*scale; let uz=p.xy*scale;
  let dxx=dpdx(ux)*gradScale; let dyx=dpdy(ux)*gradScale;
  let dxy=dpdx(uy)*gradScale; let dyy=dpdy(uy)*gradScale;
  let dxz=dpdx(uz)*gradScale; let dyz=dpdy(uz)*gradScale;
  if(used<=0.){return vec3f(0.);}
  var acc=vec3f(0.);
  var ws=0.;
  if(w.x>.008){
    let t=textureSampleGrad(mapTex,sm,ux,dxx,dyx).rgb;
    let a=select(t.rg,t.gb,useGB>.5)-.5;
    acc+=vec3f(0.,a.y,a.x)*w.x;ws+=w.x;
  }
  if(w.y>.008){
    let t=textureSampleGrad(mapTex,sm,uy,dxy,dyy).rgb;
    let b=select(t.rg,t.gb,useGB>.5)-.5;
    acc+=vec3f(b.x,0.,b.y)*w.y;ws+=w.y;
  }
  if(w.z>.008){
    let t=textureSampleGrad(mapTex,sm,uz,dxz,dyz).rgb;
    let c=select(t.rg,t.gb,useGB>.5)-.5;
    acc+=vec3f(c.x,c.y,0.)*w.z;ws+=w.z;
  }
  return acc*(2./max(ws,.0001));
}`)
const triJoint=wgslFn(`
fn triJoint(mapTex:texture_2d<f32>, sm:sampler, ux:vec2f, uy:vec2f, uz:vec2f, w:vec3f, gradScale:f32)->vec3f{
  let dxx=dpdx(ux)*gradScale; let dyx=dpdy(ux)*gradScale;
  let dxy=dpdx(uy)*gradScale; let dyy=dpdy(uy)*gradScale;
  let dxz=dpdx(uz)*gradScale; let dyz=dpdy(uz)*gradScale;
  var acc=vec3f(0.);
  var ws=0.;
  if(w.x>.008){acc+=textureSampleGrad(mapTex,sm,ux,dxx,dyx).rbg*w.x;ws+=w.x;}
  if(w.y>.008){acc+=textureSampleGrad(mapTex,sm,uy,dxy,dyy).rgb*w.y;ws+=w.y;}
  if(w.z>.008){acc+=textureSampleGrad(mapTex,sm,uz,dxz,dyz).rbg*w.z;ws+=w.z;}
  return acc/max(ws,.0001);
}`)

// The two fracture surveys have long seams across U. Run them up the
// buttresses and rotate their packed tangent slopes (GB) with the scan.
// Keep the plan view on snow shelves. The low-frequency displacement
// comes from the same world-space sample as the drifts.
export function cliffJoints(p,n,drift,bias=0){
  const w=projectionWeights(n)
  const shift=drift.sub(.5).mul(21)
  const height=p.y.mul(.54).add(shift.g)
  const gradScale=bias?(typeof bias==='number'?float(2**bias):bias.exp2()):float(1)
  return (map,scale,lean)=>{
    const shear=p.y.mul(lean)
    const ux=vec2(height,p.z.add(shift.r).add(shear)).mul(scale)
    const uy=p.xz.mul(scale)
    const uz=vec2(height,p.x.add(shift.b).sub(shear)).mul(scale)
    return triJoint(texture(map),sampler(map),ux,uy,uz,w,gradScale)
  }
}

// Blend the three world projections by the fourth power of the geometric
// normal. Rotate normal-map gradients into a common frame before blending.
export function planes(p,n,bias=0){
  const w=projectionWeights(n)
  const gradScale=bias?(typeof bias==='number'?float(2**bias):bias.exp2()):float(1)
  const tri=(map,f,normal=false,used=1)=>{
    if(!normal)return triColor(texture(map),sampler(map),p,w,float(f),gradScale,float(used))
    return triNormal(texture(map),sampler(map),p,w,float(f),gradScale,float(normal==='gb'?1:0),float(used))
  }
  return tri
}

// Only specialise whole tiles. The last outwash channel ends at
// 11.4 km. The valley floor starts returning before the lap boundary.
export function groundVariant({id,snowy,openCountry}){
  const start=mod(id*TILE,LENGTH)
  // A covered arrival can see the next material before the worker
  // builds the tile. Both climate bands are wider than a whole tile.
  const end=mod(start+TILE,LENGTH)
  if(snowy??(snowCover(start)||snowCover(end)))return 'ground'
  const clearing=openCountry??!(forestCover(start)||forestCover(end))
  if(!clearing)return 'wood'
  return start>11400&&start+TILE<31938?'coast':'open'
}

// Terrain strips span one full 180 m tile in station even where a
// cutting displaces the cliff laterally. Cull only texture contributions
// whose blend factors vanish throughout that interval. The 1 m apron
// covers derivative helpers and the survey rebase at the lap seam.
const crownField=1,riverField=2,litterField=4
export function groundSamples(id,state){
  const from=mod(id*TILE,LENGTH)-1,to=from+TILE+2
  const over=(a,b)=>to>=a&&from<=b
  const flats=from<=5380||to>=31938
  let braid=over(9568,10749)
  // Above the delta the same aerial survey covers two gravel fans.
  // Only an actual bank can contribute to the silt blend. A tile with
  // every vertex at or below the threshold also stays below it inside.
  if(state&&(over(2587,3029)||over(8019,8461))){
    for(let i=3;i<state.length;i+=4){
      if(state[i]>1.01){braid=true;break}
    }
  }
  const litter=flats||over(5450,5580)||over(6340,6462)||over(14300,22700)
  return (flats?crownField:0)|(braid?riverField:0)|(litter?litterField:0)
}

const visitingShadow=wgslFn(`
fn visitingShadow(p:vec3f,other:vec4f,contact:texture_2d<f32>,s:sampler)->f32{
  if(all(other.zw==vec2f(0.))){return 0.;}
  let q=p.xz-other.xy;
  if(dot(q,q)>17.){return 0.;}
  let local=vec2f(q.x*other.z-q.y*other.w,dot(q,other.wz));
  let st=local/vec2f(4.4,6.8)+.5;
  return textureSampleLevel(contact,s,st,0.).r;
}`)

export function surfaceMaterials(a,l,cube,limited=false) {
  const road=new T.MeshPhysicalNodeMaterial({metalness:0,roughness:.86,side:T.DoubleSide})
  const v=uv()
  const weather=varying(sealState(attribute('state','vec4')))
  const macro=texture(a.clouds,v.mul(vec2(.051,.01875))).rgb
  const stoneUV=stoneMap(v).add(macro.xy.mul(.009))
  const gran=texture(a.asphalt,stoneUV).bias(l.sampleBias.sub(.84)).rgb
  const piazza=weather.w.negate().sub(1).clamp(0,1)
  const ploughMask=weather.y.lessThan(-6).select(float(1),float(0))
  // Both the main road and the slip cross the resurfaced fork.
  // The spur's UVs measure metres along the branch, so use the
  // continuous world station for the seal blend on both sides.
  const approach=l.chart.sub(positionWorld.z).div(LENGTH).fract().mul(LENGTH).sub(harbourRange.from)
  const exit=approach.sub(harbourRange.to-harbourRange.from)
  const fork=varying(approach.smoothstep(-98,-27).mul(approach.smoothstep(206,106))
    .max(exit.smoothstep(-138,-76).mul(exit.smoothstep(108,28))))
  const fineSeal=piazza.max(ploughMask).max(fork)
  const scale=chipMap(v)
  const tar=texture(a.chip,scale).bias(l.sampleBias.sub(.97)).rgb
  const grit=texture(a.scree,v.mul(1783/2880)).bias(l.sampleBias.sub(.35)).rgb
  const sealUV=sealMap(v)
  const seal=texture(a.seal,sealUV).bias(l.sampleBias.sub(1.48).add(l.sealBlur).add(fineSeal.mul(.83))).rgb
  const surveyWear=uniform(0).onObjectUpdate(({object})=>object.userData.surveyWear?1:0)
  const book=pavementAddress(v,positionWorld.z,l.chart,l.axle.z,surveyWear)
  const pageUV=book.xy
  const rawWear=texture(a.wear,pageUV).bias(l.sampleBias.sub(.51))
  const wear=mix(vec4(.5,0,0,.52),rawWear,book.z)
  const surface=highway(v,weather,positionWorld,cameraPosition,gran,tar,macro,grit,seal,wear,fork,book.w)
  road.colorNode=surface.rgb
  road.specularIntensityNode=surface.a
  const moved=positionWorld.sub(l.axle)
  const local=vec2(moved.x.mul(l.axes.x).sub(moved.z.mul(l.axes.y)),moved.z.mul(l.axes.x).add(moved.x.mul(l.axes.y)))
  const shadeField=l.groundShade=groundShade(l.axle)
  const occ=texture(a.contact,local.div(vec2(4.4,6.8)).add(.5)).r.mul(shadeField.seal())
  l.visitor=uniform(new T.Vector4(0,0,0,0))
  const contact=texture(a.contact)
  // This occlusion moves independently. Only the hero belongs in
  // the shutter's body-relative penumbra calculation below.
  const cover=occ.max(visitingShadow(positionWorld,l.visitor,contact,sampler(contact)))
  // Reserve 1.125 to 1.375 in the motion target for the immediate
  // road. Keep the water meter's 1.5 threshold clear.
  const shade=l.carShade.mul(weather.z.oneMinus()).max(occ).mul(.25).add(1.125)
  const along=moved.dot(l.dir)
  const across=moved.sub(l.dir.mul(along))
  // The unshadowed seal has its own palette entry on the arcade dial.
  // Stay below the 1.09 motion threshold so the exposure is unchanged.
  road.receiverNode=across.dot(across).lessThan(4.3*4.3).select(shade,1.05)
  // The low floor and long overhangs on the open grand tourer
  // shelter both the diffuse road and the reflected sky. Preserve
  // the surveyed edge of the tyres and the other bakes' falloff.
  road.colorNode=road.colorNode.mul(cover.mul(1.075).clamp(0,.965).oneMinus())
  const shelter=a.valdora?occ.smoothstep(.18,.71).mul(.907).oneMinus():null
  if(shelter){
    road.colorNode=road.colorNode.mul(shelter)
    road.specularIntensityNode=surface.a.mul(shelter)
  }
  // The broad plaster fronts and limestone kerbs return warm light
  // down to the tar, especially beneath the crowns on the promenade.
  // On the open bends the dry meadow and exposed earth return a
  // warmer fill, including the surface beneath the sign and oaks.
  const plasterReturn=vec3(.039,.034,.026).mul(piazza).add(vec3(.080,.059,.034).mul(fork))
  road.emissiveNode=road.colorNode.mul(poolsOfLight(l,weather.z,v.x).add(plasterReturn))
  // Road cuts across distant headlands share the air of their slope.
  // Sample scattering and transmittance on the 2 m grid, then apply
  // both after all the diffuse, headlight and specular terms.
  const mist=value=>air(vec3(value),positionWorld,cameraPosition,l.dir,l.gold)
  const scatterIn=mist(0)
  const through=varying(mist(1).x.sub(scatterIn.x))
  const aerialRoadOut=cameraPosition.y.smoothstep(160,280).mul(positionWorld.distance(cameraPosition).smoothstep(220,440)).mul(piazza.oneMinus())
  road.outputNode=vec4(output.rgb.mul(mix(1,.28,aerialRoadOut)).mul(through).add(varying(scatterIn)),output.a)
  const sheen=weather.x.mul(macro.g.smoothstep(.38,.72))
  const close=positionWorld.sub(cameraPosition).length().smoothstep(32,55).oneMinus().mul(book.z)
  // Apply coverage once, to the finish below, on both cache paths.
  const rough=!limited&&a.roughness?texture(a.roughness,pageUV).r:wearRoughness(rawWear)
  const track=v.x.abs().sub(1.64).abs().sub(.762).abs().smoothstep(.12,.49).oneMinus()
  const kerbDamp=v.x.abs().smoothstep(2.55,3.45).mul(piazza)
  const meltEdge=v.x.abs().smoothstep(2.68,3.26).mul(v.x.abs().smoothstep(3.74,3.48)).mul(ploughMask).mul(macro.g.smoothstep(.20,.68))
  const finish=mix(.824,rough,close).sub(track.mul(piazza.mul(.053).add(.067))).sub(kerbDamp.mul(.30)).sub(sheen.mul(.517)).sub(meltEdge.mul(.52)).add(occ.mul(.58)).clamp(.14,.96)
  road.roughnessNode=mix(finish.max(.856),finish,surface.a)
  const roadXY=Fn(()=>{
    const res=vec2(0).toVar()
    const compute=()=>{
      const rake=texture(a['asphalt-n'],stoneUV).bias(l.sampleBias.sub(.55)).rg.sub(.5).mul(2)
      const chipNormal=texture(a['chip-n'],scale).bias(l.sampleBias.sub(.69)).rg.sub(.5).mul(2)
      const facet=seal.gb.sub(.5)
      const loose=vec2(facet.x.mul(.99396).sub(facet.y.mul(.10973)),facet.y.mul(.99396).add(facet.x.mul(.10973)))
      res.assign(rake.mul(.523).add(chipNormal.mul(.72)).add(loose.mul(2.93)).mul(piazza.mul(-.497).sub(ploughMask.mul(.408)).add(1)))
    }
    if(l.fastShadow)If(l.fastShadow.lessThan(.5),compute)
    else compute()
    return res
  })()
  const xy=roadXY
  const roadNorm=Fn(()=>{
    const out=normalView.toVar()
    const compute=()=>{
      const bumps=vec3(xy,xy.dot(xy).oneMinus().max(.027).sqrt()).mul(.5).add(.5)
      const bead=!limited&&a.bead?texture(a.bead,pageUV).rg.sub(.5).mul(close):vec2(0)
      out.assign(normalMap(bumps.add(vec3(bead.mul(1.81),0)),vec2(.749,.749)))
    }
    if(l.fastShadow)If(l.fastShadow.lessThan(.5),compute)
    else compute()
    return out
  })()
  road.normalNode=roadNorm
  // A shallow, patchy film sits above the chips in the spray zone.
  // The close tyre tracks retain the least water. Instead of mirroring
  // the full rough aggregate, bend a separate, smoother sky reflection.
  const damp=road.clone()
  damp.outputNode=road.outputNode
  damp.specularIntensityNode=road.specularIntensityNode
  damp.receiverNode=road.receiverNode
  const view=positionWorld.sub(cameraPosition).normalize()
  const wet=weather.x.mul(macro.r.mul(.615).add(macro.g.mul(.557)).add(wear.r.mul(.32)).sub(track.mul(.121)).smoothstep(.32,.843))
  const pools=wet.mul(.923).add(wear.a.sub(.5).mul(.239)).add(seal.r.sub(.5).mul(.269)).smoothstep(.097,.893)
  const shine=wet.mul(pools.mul(.712).add(.288)).mul(occ.oneMinus()).mul(close)
  const ripple=xy.mul(.161).add(macro.rb.sub(.5).mul(.227)).mul(pools.mul(-.77).add(1))
  const film=normalWorld.add(vec3(ripple.x,0,ripple.y)).normalize()
  const fresnel=film.dot(view).abs().oneMinus().pow(5).mul(.86).add(.029)
  const reflected=cubeTexture(cube,view.reflect(film),float(4.95).sub(pools.mul(2.72))).rgb
  const skyImage=reflected.mul(fresnel).mul(shine).mul(.736)
  damp.emissiveNode=road.emissiveNode.add(shelter?skyImage.mul(shelter):skyImage)
  damp.colorNode=road.colorNode.mul(shine.mul(.69).oneMinus())
  const p=l.mapPoint(positionWorld),n=normalWorld
  const tri=planes(p,n)
  // Rotate the two aggregate fields independently. Integer turns
  // over the texture datum keep every stone fixed through a rebase.
  const gravelUV=vec2(p.x.mul(.684).add(p.z.mul(2961/9000)),p.z.mul(.684).sub(p.x.mul(.329)))
  const fines=vec2(p.x.mul(.209).sub(p.z.mul(.132)),p.z.mul(.209).add(p.x.mul(.132)))
  const gravel=texture(a['scree-n'],gravelUV).bias(l.sampleBias.sub(.74))
  const slope=gravel.rbg.sub(vec3(.721,.952,.719)).mul(2.44)
  const bedding=vec3(slope.x.mul(.9012).sub(slope.z.mul(.4334)),slope.y,slope.z.mul(.9012).add(slope.x.mul(.4334)))
  const shingle=gravel.aaa.add(vec3(.059,0,-.106)).max(0)
  const {broad,channels,bars,station,braid}=riverbed(a,l,p,true)
  const bands=texture(a.clouds,vec2(p.z.add(p.x.mul(.548)),p.y.add(p.x.mul(.36))).mul(.017)).rgb
  const fall=vec2(p.x.mul(.047).add(p.z.mul(.018)),p.z.mul(.117).sub(p.x.mul(.036))).add(bands.rg.mul(.13))
  const vegetation=texture(a.pasture,p.xz.mul(.122)).bias(l.sampleBias.sub(.93))
  // A canted footprint follows the river. At grazing incidence the
  // depth derivative spans several metres even while a tuft is still
  // several pixels wide. Filter the crown at the eye's angular scale.
  const reed=vec2(p.x.mul(93).add(p.z.mul(13)),p.z.mul(18).sub(p.x.mul(57))).div(9000)
  const footprint=positionWorld.sub(cameraPosition).length().mul(.0261).max(1.7).log2()
  const crown=texture(a.pasture,reed.add(bands.rg.mul(.044))).level(footprint)
  const duff=vec2(p.x.mul(.415).add(p.z.mul(.137)),p.z.mul(.415).sub(p.x.mul(.137)))
  const scatter=texture(a.pasture,duff.add(bands.rg.mul(.055)))
  // The default device has 16 texture slots. Share five maps with
  // existing samples at different scales, keeping all four shadow maps,
  // the surveyed river, snow normals and the transition across tiles.
  // Recenter each substitute around the original texture's channel means.
  const blades=texture(limited?a.pasture:a.grass,p.xz.mul(.307)).bias(l.sampleBias.sub(.77)).rgb
  const grass=limited?blades.add(vec3(.333,.146,.091)):blades
  const marble=limited?tri(a.shale,.052).add(vec3(.063,.138,.195)):tri(a.rock,.052)
  const ridges=limited?tri(a.splits,.052,'gb'):tri(a['rock-n'],.052,true)
  const chips=limited?texture(a['scree-n'],fines).bias(l.sampleBias.sub(.89)).a.sub(.513).mul(1.47).add(.496):
    texture(a.seal,fines).bias(l.sampleBias.sub(.89)).r
  // The whole valley and most of the forest have no snow. Omit the
  // seven ice and wind samples there. Every tile touching the snow
  // line still uses the full material right up to its edge.
  // A draw-uniform branch keeps the material and loaded pipeline
  // identical across adjacent tiles. Portal roofs have no tile key.
  const enabled=uniform(7,'uint').onObjectUpdate(({object})=>object.userData.groundSamples??7)
  const field=(flag,read,fallback)=>Fn(()=>{
    const result=fallback.toVar()
    If(enabled.bitAnd(flag).notEqual(0),()=>{result.assign(read)})
    return result
  })()
  function terrain(open,snow,lowland=false){
    const mat=new T.MeshBasicNodeMaterial({side:T.DoubleSide,fog:false})
    mat.name=snow?'Snow line':!open?'Beech forest':lowland?'Coastal shelf':'Open basin'
    const region=varying(attribute('state','vec4'))
    const biome=snow?region:vec4(region.x,open?float(0):region.y,0,region.w)
    const powder=snow?(limited?vec3(tri(a.shale,.131).r.mul(.81).add(.3)):tri(a.powder,.131)):vec3(.5)
    mat.colorNode=landscape(v,biome,p,l.mapPoint(cameraPosition),n,l.dir,l.sunColor,l.gold,l.ocean,l.visibility(positionWorld,n),l.local(n),
      grass,bars,channels,marble,tri(a.shale,.259),shingle,broad,bands,
      ridges,tri(a.splits,.259,'gb'),
      powder,snow?tri(a['powder-n'],.247):vec3(.5),snow?texture(a['powder-n'],fall).rgb:vec3(.5),
      bedding,
      varying(attribute('shelter','float')),tri(a.shale,.036),tri(a.splits,.036,'gb'),l.imprint,
      vegetation.rgb,texture(a.pasture,p.xz.mul(87/9000).add(bands.rg.mul(.043))).bias(l.sampleBias.sub(.364)).rgb,
      field(litterField,open?scatter.bias(l.sampleBias.sub(1.38)).rg:
        vec2(scatter.bias(l.sampleBias.sub(.885)).a,vegetation.a),vec2(.5)),varying(attribute('flood','float')),
      varying(attribute('verge','float')),chips,
      // Downstream of the pass all three masks for the glacial basin
      // are identically zero. Use a constant station inside that stretch
      // to omit its reed beds, terrace blending and aerial river map.
      varying(attribute('pasture','vec4')),...stratumSamples(a,p),
      lowland?float(20000):station,lowland?vec3(0):field(riverField,braid,vec3(0)),
      open&&!lowland?field(crownField,crown.rgb,vec3(.344,.433,.384)):vec3(.344,.433,.384))
    mat.colorNode=mat.colorNode.mul(shadeField.terrain())
    return mat
  }
  // Terrain variants use separate node graphs. Delay construction
  // until their tiles arrive with the matching textures.
  let ground,wood,coast,plain
  return {road,damp,
    get ground(){return ground??=terrain(false,true)},
    get wood(){return wood??=terrain(false,false,true)},
    get coast(){return coast??=terrain(true,false,true)},
    get open(){return plain??=terrain(true,false)}}
}

export function surface(buf,mat){
  const geo=new T.BufferGeometry()
  setBounds(geo,buf.bounds)
  geo.setAttribute('position',new T.BufferAttribute(buf.p,3))
  geo.setAttribute('uv',new T.BufferAttribute(buf.uv,2))
  geo.setAttribute('state',new T.BufferAttribute(buf.state,4))
  if(buf.veil)geo.setAttribute('pasture',new T.BufferAttribute(buf.veil,4,true))
  if(buf.ao)geo.setAttribute('flood',new T.BufferAttribute(buf.depth||new Float32Array(buf.ao.length).fill(100),1))
  if(buf.ao)geo.setAttribute('verge',new T.BufferAttribute(buf.verge||new Float32Array(buf.ao.length).fill(4.318),1))
  if(buf.ao)geo.setAttribute('shelter',new T.BufferAttribute(buf.ao,1))
  geo.setIndex(new T.BufferAttribute(buf.idx,1))
  if(buf.n)geo.setAttribute('normal',new T.BufferAttribute(buf.n,3))
  else geo.computeVertexNormals()
  const m=new T.Mesh(geo,mat)
  m.receiveShadow=true;m.castShadow=!mat.isMeshStandardNodeMaterial
  return m
}
