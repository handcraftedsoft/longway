// The 49 m orthographic field is centred at .35 in a depth range
// of six radii. Reverse that transform to recover the distance to
// the field centre, including the depth axis. The near map covers
// the entire omitted ray segment even for its root-clipped plants.
// Distance plus skipped length peaks below 44 m.
export const overlapShader=`
fn wideBias(p:vec3f,b:mat4x4f)->f32{
  let q=(b*vec4f(p,1.)).xyz;
  let d=length(vec3f(q.xy,(q.z-.35)*6.));
  return (30./1950.)*(1.-smoothstep(.24,.78,d));
}`
