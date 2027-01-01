import {wgslFn} from 'three/tsl'

// Opening above the roadster beltline. Trace through the raked
// windscreen or over the side of the open car. Local coordinates are
// in the axle-midpoint frame, before the seated driver's offset.
export const aperture=`
fn throughGlass(point:vec3f,ray:vec3f,body:mat4x4f,open:f32)->f32{
  let p=(vec4f(point-body[3].xyz,0.)*body).xyz;
  let d=(vec4f(ray,0.)*body).xyz;
  let side=(.711-p.x*sign(d.x))/max(.0001,abs(d.x));
  let rear=(.946-p.z)/max(.0001,d.z);
  let foot=.465-.311*pow(min(1.,abs(p.x/.77)),3.);
  let a=(p.z+foot-1.821*(p.y-.824))/max(.0001,1.821*d.y-d.z);
  let front=p+max(0.,a)*d;
  let opening=p+max(0.,min(side,rear))*d;
  let outside=smoothstep(.785,.894,opening.y);
  let screen=smoothstep(.803,.923,front.y);
  let upright=abs(front.x)-(.769-.45*(front.y-.831));
  let frame=max(1.-smoothstep(.012,.041,abs(front.y-1.136)),
                1.-smoothstep(.014,.048,abs(upright)));
  let pillars=frame*(1.-smoothstep(1.145,1.205,front.y));
  let view=screen*(1.-.806*pillars);
  let glass=mix(view,outside,smoothstep(-.05,.08,a-min(side,rear)));
  return glass*mix(.82,1.,smoothstep(.89,1.24,front.y));
}`

// Three oval demisters reflected in the inside of the GT screen. Cast
// to the suede roll, 83 mm below the closed car's top. Coordinates
// include the offset of the dash relative to the axle-midpoint frame.
export const laminate=wgslFn(`
fn roadsterGlass(q:vec3f,n:vec3f,ray:vec3f,m:mat4x4f,st:vec2f,wear:f32)->vec3f{
  let d=(vec4f(ray,0.)*m).xyz;
  let normal=(vec4f(n,0.)*m).xyz;
  let front=1.-smoothstep(.16,.27,q.z);
  let t=(q.y-.831)/max(.001,-d.y);
  let top=q+d*t;
  let side=abs(top.x)/.736;
  let rise=side*side*(.163+.141*pow(side,4.));
  let pad=min(.728-abs(top.x),min(-.117-top.z,top.z+.455-rise));
  let face=smoothstep(-.031,.036,pad)*smoothstep(.007,.076,t)*smoothstep(.05,.271,-d.y);
  let vent=vec2f(min(abs(top.x),abs(abs(top.x)-.455)),top.z+.238);
  let grille=1.-smoothstep(.61,1.21,length(vent/vec2f(.048,.034)));
  let frame=min(min(st.x,1.-st.x)*1.38,min(st.y,1.-st.y)*.56);
  let seal=1.-smoothstep(.009,.038,frame);
  let p=vec2f(q.x,.65*st.y+.015);
  let r=min(distance(p,vec2f(-.244,0.)),distance(p,vec2f(.295,0.)));
  let sweep=smoothstep(.394,.431,r)*.0021+(.0015+.0006*sin(1533.*r+1.31*wear));
  let film=(1.-smoothstep(.001,.005,abs(r-.401)))*.0019+sweep*wear;
  return front*smoothstep(.172,.366,abs(normal.z))*vec3f(face*(1.-.794*grille),seal,film);
}`)
