import {glslFn} from 'three/tsl'

// The compact renderer outputs display colours directly. Share the
// particle pool and wheel paths with WebGPU and use the resident cloud
// map for aggregate breakup, airborne dust and cool tyre smoke.
export const glFinish=glslFn(`
vec4 deposit(vec4 tag,vec3 cloud,float altitude,float gold) {
  vec2 p=tag.xy;
  float n=cloud.g-.5;
  float blur=fwidth(p.x);
  if(tag.z<1.){
    float x=p.x+.042*n;
    float outer=1.-smoothstep(.78,.995,abs(x)+.08*n);
    float band=smoothstep(.04,.143,abs(fract(2.141*x+.5)-.5));
    float rib=mix(band,.83,smoothstep(.035,.29,blur));
    float a=smoothstep(.0,.26,p.y)*outer*rib*(.8+.39*n);
    return vec4(.055,.048,.046,a*tag.w);
  }
  float r2=dot(p,p);
  vec3 light=vec3(1.,1.-.11*gold,1.-.31*gold);
  if(tag.z<2.||tag.z>=6.){
    float eddy=.53*n+.37*(cloud.b-.5);
    float haze=1.-smoothstep(.05,.99,r2+eddy+.22*p.x*p.y);
    float fade=smoothstep(.02,.175,altitude)*(1.-smoothstep(.62,1.,r2));
    vec3 tint=tag.z>=6.?vec3(.82,.86,.92):vec3(.76,.66,.49);
    return vec4(tint*light*(.93+.2*p.y+.39*eddy),haze*fade*tag.w);
  }
  float alpha=1.-smoothstep(.18,.96,r2+.35*n);
  vec3 tint=tag.z<3.?vec3(.38,.33,.29):vec3(.94,.97,1.);
  return vec4(tint*light,alpha*tag.w);
}`)
