import {wgslFn} from 'three/tsl'

// Unroll the two U-shaped bolsters in the same cutting pattern used to
// sew them (tools/coachwork/saddle.py). The seat and back share a pattern
// but carry different sets of pressure folds. Millimetres throughout.
// Result is height in mm, dye and contact, burnish, linen thread coverage.
export const tailoring=wgslFn(`
fn tailoredPanels(q:vec3f)->vec4f{
  let p=1000.*q;
  let mm=max(.018,max(length(dpdx(p)),length(dpdy(p))));
  let fine=1.-smoothstep(.56,2.27,mm);
  let leather=1.-smoothstep(4.,12.,mm);
  let side=abs(p.x);
  let seed=sign(p.x)*2.27;
  var dye=1.;
  var height=0.;
  var burnish=.17;
  var thread=0.;
  var seam=99.;
  var along=0.;
  var weight=0.;
  if(side>135.&&side<621.&&p.z> -35.&&p.z<704.){
    let back=p.y>452.&&p.z>391.;
    let yz=p.yz-vec2f(581.,526.);
    let up=dot(yz,vec2f(.972746,.231870));
    let rearward=dot(yz,vec2f(-.231870,.972746));
    let z=select(p.z,210.-up,back);
    let h=select(p.y,387.-rearward/.846,back);
    let x=side-370.;
    let cut=(1.-.038*smoothstep(233.,428.,z))*(.957+.043*smoothstep(0.,85.,z));
    let arc=vec2f(abs(x)/cut-83.,126.-z);
    let radius=length(max(arc,vec2f(0.)));
    let crown=smoothstep(379.,412.,h)*smoothstep(-38.,-23.,z)*(1.-smoothstep(376.,429.,z));
    // The gathered apron on the straight flutes pulls across the grain
    // towards the piping. Fold lengths fall off rapidly away from a join.
    let stop=abs(min(z-61.,422.-z));
    let rib=29.-abs(fract(x/58.+.5)-.5)*58.;
    let outer=smoothstep(54.,64.,radius);
    let binding=abs(radius-62.);
    let join=min(binding,mix(rib,abs(radius-151.),outer));
    let fold=sqrt(join*join+1.13)-1.063;
    let phi=seed+select(1.,15.,back);
    // Crossfade heights, never phases. A phase blend creates dozens of
    // false ridges where the lengthwise and radial grain come together.
    let bias=1.23*sin(.112*x+.052*z+phi)+phi;
    let ripple=mix(sin(x*.217+z*.153+bias),sin(x*.076-z*.202+bias),outer);
    let root=exp(-.059*fold)*(.6+.4*cos(.044*z+.076*x+phi));
    let stress=exp(-.066*stop)*(.55+.45*sin(.149*x+phi))*smoothstep(25.,63.,z);
    let creases=stress*sin(.237*x+phi-.211*z+sin(.083*x-z*.073));
    let pucker=ripple*(.35+.65*ripple*ripple)*root+.69*creases;
    height+=crown*(.43*pucker-.54*exp(-.472*fold));
    dye-=crown*(.171*exp(-.373*fold)+.041*exp(-.09*fold)+.068*stress-.057*pucker);
    burnish+=crown*(.34+.39*smoothstep(2.,28.,fold)+.11*cos(x*.066+z*.019+phi));
    // A diagonal join between the boxing and the long side panel. Run
    // the lock-stitch over the top and around the rounded outer return.
    seam=dot(arc,vec2f(.802,-.597));
    along=dot(arc,vec2f(.597,.802))+.29*(h-421.);
    weight=smoothstep(60.,65.,radius)*smoothstep(-1.,33.,arc.y)*smoothstep(347.,411.,h);
    // Fine compression lines at the shoulders of the headrest.
    if(up>232.){
      let d=min(134.-abs(x),61.-abs(up-305.));
      let press=exp(-.071*abs(d))*sin(.278*x+.173*up+sin(.057*x));
      height+=press*.36;
      dye+=.033*press;
      burnish+=.29;
    }
  }else if(side>632.){
    // Door pull, pleated side card and upper padded roll.
    let z=p.z;
    let y=p.y;
    let t=smoothstep(.12,.86,(z-44.)/420.);
    let arm=1.-smoothstep(667.,690.,side);
    let raised=abs(y-507.-21.*t);
    let insert=smoothstep(706.,709.,side)*(1.-smoothstep(715.,719.,side))*
      smoothstep(439.,444.,y)*(1.-smoothstep(634.,639.,y))*smoothstep(-11.,-7.,z)*(1.-smoothstep(545.,548.,z));
    let dart=abs(fract((z+8.)*12./554.+.5)-.5)*46.167;
    let border=abs(min(y-442.,636.-y));
    let pinch=exp(-.068*border)*sin(.351*z+.155*y+.059*dart+seed);
    height+=insert*(.56*pinch-.47*exp(-.338*dart));
    dye-=insert*(.143*exp(-.412*dart)+.31*exp(-.166*border)-.067*pinch);
    burnish+=arm*.62+.36*smoothstep(700.,756.,y);
    seam=mix(y-711.,y-511.-21.*t,arm);
    along=z;
    weight=(1.-smoothstep(696.,704.,side))*smoothstep(-194.,-151.,z)*(1.-smoothstep(698.,738.,z))*
      mix(1.,1.-smoothstep(14.,23.,raised),arm);
  }else if(side<124.){
    burnish+=.47*smoothstep(401.,459.,p.y);
    let edge=abs(side-81.);
    dye-=.117*exp(-.24*edge);
    height-=.631*exp(-.56*edge);
  }
  // Stitch holes, bright thread, and a shallow scalloped depression
  // where the leather turns under. Filter the fine thread at distance.
  let line=abs(seam+.17*sin(along*.247+seed));
  let knot=abs(fract(along/4.74)-.5)*4.74;
  let twin=abs(line-2.31);
  let contact=weight*exp(-.53*line);
  let stitch=(1.-smoothstep(.18,.59,twin))*(1.-smoothstep(1.41,2.09,knot));
  thread=weight*fine*stitch;
  let hole=weight*fine*(1.-smoothstep(.19,.82,length(vec2f(twin,2.37-knot))));
  height+=.26*weight*stitch-1.29*contact;
  dye+=weight*(.058*sin(along*.27+seed)*exp(-.13*line))-.49*contact-.31*hole;
  return vec4f(height,mix(1.,dye,leather),saturate(burnish),thread);
}`)
