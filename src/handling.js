// Single-track rigid body on the local road plane. Forces are expressed
// per kg. Positive yaw and lateral speed point left, positive input right.
// The front tyres steer, engine torque and handbrake act on the rear.
import {clamp,mix,relax,smooth} from './math.js'
import {gripLimit,steeringRatio,wheelbase} from './steering.js'
import {transmission,warm} from './gearbox.js'
import {readContacts} from './road-contact.js'

const {abs,cos,sin,atan2,hypot,max,min,sign,sqrt,tan}=Math
const g=9.81
export function tyreForce(slip,normal,mu,longitudinal,stiffness){
  // Rounded peak, declining to sliding friction. A tyre already using
  // its whole contact patch to brake has no authority left to corner.
  const available=sqrt(max(0,(normal*mu)**2-longitudinal**2))
  const x=stiffness*slip
  return available*x/sqrt(1+x*x)*(1-.20*smooth(.118,.42,abs(slip)))
}

export function controls(v,input,dt){
  const steer=clamp(input.steering||0,-1,1)
  v.steering=relax(v.steering,steer,abs(steer)<abs(v.steering)?14:8,dt)
  v.throttle=relax(v.throttle,clamp(input.throttle||0),10,dt)
  v.brake=relax(v.brake,clamp(input.brake||0),15,dt)
  v.handbrake=relax(v.handbrake,clamp(input.handbrake||0),19,dt)
  // A progressive control curve leaves room for small corrections
  // with keys at speed, but retains parking lock on the switchbacks.
  const command=-v.steering*(.46+.54*v.steering*v.steering)
  const lock=.034+.491/(1+(v.speed/6.25)**2)
  const ratio=v.chassis?.steeringRatio??steeringRatio
  v.rack=relax(v.rack,command*lock*ratio,24,dt)
  // A fixed pair of hands cannot cross. The steering knuckles still
  // receive full rack travel, including at low speed.
  v.wheel=clamp(v.rack,-gripLimit,gripLimit)
}

export function integrate(v,r,dt,clutch){
  if(!v.ground)readContacts(v,r)
  const wb=v.chassis?.wheelbase??wheelbase
  const frontShare=v.chassis?.515:.434
  const b=frontShare*wb,a=wb-b
  const height=v.chassis?.52:.475
  const inertia=wb*wb*(v.chassis?.286:.257)
  const ux=v.longitudinal,uy=v.lateral,spin=v.yawRate
  const delta=v.rack/(v.chassis?.steeringRatio??steeringRatio)
  const c=cos(delta),s=sin(delta)
  const plane=v.ground
  const grade=plane?sin(plane.pitch)*plane.tread:sin(r.pitch)*cos(v.steer)
  const engine=transmission(v,dt,0,0,grade,clutch,true)
  // Pitch transfers normal load between axles. Lateral transfer moves
  // it between inside and outside tyres, changing split-surface grip.
  const weight=g*(plane?cos(plane.pitch)*cos(plane.bank):cos(r.pitch))
  const transfer=height*clamp(v.accel+grade*g,-8,6)/wb
  const front=v.frontLoad=clamp(weight*frontShare-transfer,weight*.2,weight*.79)
  const rear=v.rearLoad=weight-front
  const right=v.rightLoad=clamp(.5+height*v.lateralG/(v.chassis?.frontTrack??1.374),.12,.88)
  const mu=(l,r)=>mix(v.tyres[l].grip,v.tyres[r].grip,right)*(1-.44*(right-.5)**2)
  const muF=mu(0,2),muR=mu(1,3)
  const rolling=sign(ux)
  const driven=(engine<0?rolling:v.gear===-1?-1:1)*engine
  const braking=v.brake*8.9
  const brakeF=min(.64*braking,front*muF)
  const brakeR=min(.36*braking,rear*muR)
  const fxF=-rolling*brakeF
  const rearSide=uy-spin*b
  const locked=-rear*muR/max(.12,hypot(ux,rearSide))
  // Integrate excess angular velocity separately. The two rear tyres
  // share an axle. Above breakaway the contact patch loses both drive
  // and cornering grip. Only its reaction force accelerates the body.
  const slip=v.wheelspin||0
  const rearLimit=rear*muR
  const motor=driven-(slip>0?1:rolling)*brakeR
  const sliding=v.gear===1&&(slip>0||motor>rearLimit)
  const frontSide=uy+spin*a
  const alphaF=v.frontSlip=atan2(ux*s-frontSide*c,max(1.7,abs(ux*c+frontSide*s)))
  const alphaR=v.rearSlip=atan2(spin*b-uy,max(1.7,abs(ux)))
  const fyF=tyreForce(alphaF,front,muF,fxF,10.15)
  // Even on loose ground a sliding contact has lateral resistance.
  // Resolve both components together on the shrinking friction circle.
  const loss=smooth(.06,3.8,slip)
  const peak=rearLimit*(1-.164*loss)
  const thrust=sliding?peak:clamp(motor,-peak,peak)
  const corner=tyreForce(alphaR,rear,muR,0,12.3)*(1-.44*loss)
  const scale=min(1,peak/max(.0001,hypot(thrust,corner)))
  const driveR=thrust*scale
  const fxR=mix(driveR,ux*locked,v.handbrake)
  const fyR=mix(corner*scale,rearSide*locked,v.handbrake)
  const steerForce=fyF*c+fxF*s
  const crossSlope=plane?g*cos(plane.pitch)*sin(plane.bank)*plane.tread:0
  const side=steerForce+fyR+crossSlope
  v.lateralG=relax(v.lateralG,side/g,13,dt)
  const tread=plane?.tread??1
  const drag=.00067*ux*ux+(plane?plane.immersed*(2.8+abs(ux)*2.31):0)
  // Crawling over loose fill compacts a shallow track. At speed the
  // tyre has to throw material out to either side of that track.
  const plough=.25+.37*smooth(.75,4.2,abs(ux))+.093*abs(ux)
  const resist=drag+tread*(.134+v.loose*plough+.34*v.kerb)
  const gravity=-grade*g
  const force=fxF*c+fxR-fyF*s+gravity
  let forward=ux+dt*force
  // Rolling resistance cannot pull a wheel backwards. Once stationary
  // the brake balances the slope, including at a hill start.
  const brakeHold=brakeF+mix(brakeR,rear*muR,v.handbrake)
  const holding=abs(ux)<.12&&max(v.brake,v.handbrake)>.2
  if((holding||ux*forward<=0)&&abs(driven*(1-v.handbrake)+gravity)<=brakeHold+resist)forward=0
  forward=sign(forward)*max(0,abs(forward)-resist*dt)
  if(!forward&&v.throttle<=.035&&max(v.brake,v.handbrake)>.2)v.parked=true
  if(v.parked){
    // Blipping the throttle while the clutch disengages for neutral
    // is not a hill start. Allow moving cars to coast as before.
    const pulling=v.gear&&v.throttle>.035&&v.clutch>.05&&v.ignition>=warm&&(v.shift>=1||v.shiftTo!==0)
    if(pulling||abs(gravity)>front*muF+rear*muR+resist)v.parked=false
    else forward=0
  }
  // The rolling constraint only holds with tyre contact and sufficient
  // static friction. No steering in flight or parking across a scree face.
  // A planted tyre on dry soil holds a little longer than one
  // already moving across the slope. Never add driving torque.
  const rest=1+.09*v.loose*(1-smooth(.5,1.2,hypot(ux,uy)))*tread*(1-.6*v.screen.wet)
  const slidingDown=abs(crossSlope)>rest*(front*muF+rear*muR)
  const dynamic=slidingDown?1:max(1-tread,smooth(1.1,4.8,hypot(ux,uy)))
  // Below walking pace slip angles are ill-conditioned. Roll about
  // the rear axle there and blend into the force solution on launch.
  const slow=forward*tan(delta)/wb
  const rate=mix(slow,spin+(a*steerForce-b*fyR)/inertia*dt,dynamic)
  const angle=.5*(spin+rate)*dt
  const sideways=sign(uy+dt*side)*max(0,abs(uy+dt*side)-dt*(plane?.immersed??0)*(2.8+abs(uy)*2.31))
  const u=forward*cos(angle)+sideways*sin(angle)
  const w=sideways*cos(angle)-forward*sin(angle)
  if(sliding&&(!plane||plane.tread>.05)){
    // Wheel, gearbox and engine inertia reflected through first gear,
    // expressed as an equivalent fraction of vehicle mass at the tread.
    const inertiaRatio=(v.chassis?.144:.167)+(v.chassis?.135:.301)*smooth(.75,.94,v.delayedBite||v.shift)
    const gain=(motor-driveR)/inertiaRatio-slip*(v.chassis?1.06:.476)
    v.wheelspin=max(0,slip+gain*dt-(forward-ux)-dt*v.handbrake*103)
  }else v.wheelspin=0
  v.longitudinal=mix(forward,u,dynamic)
  v.lateral=mix(slow*b,w,dynamic)
  v.yawRate=rate
  v.accel=relax(v.accel,(forward-ux)/dt,15,dt)
  return angle
}
