import dimensions from './coachwork.json' with {type:'json'}

// Shaft travel for the continuous two-handed grip. Positive yaw points
// left, local x runs to the right and the car advances along -Z.
export const {wheelbase}=dimensions
export const steeringRatio=14.7,gripLimit=1.13

export function curvature(wheel,spec){
  return Math.tan(wheel/(spec?.steeringRatio??steeringRatio))/(spec?.wheelbase??wheelbase)
}

export function wheelAngle(wheel,x,spec){
  // Both front wheels follow circles about a common point on the rear
  // axle. The inside wheel turns through the larger angle.
  const k=curvature(wheel,spec)
  return Math.atan2((spec?.wheelbase??wheelbase)*k,1+x*k)
}
