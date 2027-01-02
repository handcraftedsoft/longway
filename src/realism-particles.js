// Pure-JS CPU/Worker particle simulation for Endless Road realism experiment:
//  - Kind 0: Launch & drift dust (driven by tire slip, load, gravel/dirt & launch wheelspin)
//  - Kind 1: Wet-road spray (rooster-tail mist & fast wheel-arch spray streaks)
//  - Kind 2: Bouncing gravel & stones (ballistic gravity, ground restitution & car-body ricochet!)
//  - Kind 3: Launch tire smoke (dry asphalt burnouts) & alpine snow powder plumes
//
// Zero per-frame GC allocations; runs identically inside src/realism.worker.js or on
// the main-thread synchronous fallback, packing only live particles for 1 instanced GPU draw call.

import {clamp,hash,mix,smooth} from './math.js'

const {abs,cos,hypot,max,min,sin,sqrt}=Math
const GRAVITY=9.81

export const PARTICLE_KIND=Object.freeze({
  DUST:0,
  SPRAY:1,
  STONE:2,
  PLUME:3
})

export class RealismParticleSim {
  constructor(maxCount=224){
    this.maxCount=max(16,maxCount|0)
    const n=this.maxCount
    this.active=new Uint8Array(n)
    this.kind=new Uint8Array(n)
    this.bounces=new Uint8Array(n)
    this.px=new Float32Array(n)
    this.py=new Float32Array(n)
    this.pz=new Float32Array(n)
    this.vx=new Float32Array(n)
    this.vy=new Float32Array(n)
    this.vz=new Float32Array(n)
    this.age=new Float32Array(n)
    this.life=new Float32Array(n)
    this.size0=new Float32Array(n)
    this.size1=new Float32Array(n)
    this.seed=new Float32Array(n)
    this.tumble=new Float32Array(n)
    this.omega=new Float32Array(n)
    this.groundY=new Float32Array(n)
    this.gradeZ=new Float32Array(n)
    this.tintR=new Float32Array(n)
    this.tintG=new Float32Array(n)
    this.tintB=new Float32Array(n)
    this.baseAlpha=new Float32Array(n)
    this.aspect=new Float32Array(n)
    this.reset()
  }

  reset(){
    this.active.fill(0)
    this.cursor=0
    this.count=0
    this.rngSeq=4219
    this.carHitsTotal=0
    this.accumDust=new Float32Array(4)
    this.accumSpray=new Float32Array(4)
    this.accumStone=new Float32Array(4)
    this.accumPlume=new Float32Array(4)
  }

  nextRand(){
    return hash(++this.rngSeq*1.3713)
  }

  spawn(kind,x,y,z,vx,vy,vz,life,size0,size1,groundY,gradeZ,r,g,b,alpha,aspect=1){
    const n=this.maxCount
    let slot=-1
    // Prefer an inactive slot first, otherwise overwrite oldest circular cursor.
    for(let tries=0;tries<16;tries++){
      const idx=(this.cursor+tries)%n
      if(!this.active[idx]){slot=idx;break}
    }
    if(slot<0)slot=this.cursor
    this.cursor=(slot+1)%n

    const sd=this.nextRand()
    this.active[slot]=1
    this.kind[slot]=kind
    this.bounces[slot]=0
    this.px[slot]=x
    this.py[slot]=y
    this.pz[slot]=z
    this.vx[slot]=vx
    this.vy[slot]=vy
    this.vz[slot]=vz
    this.age[slot]=0
    this.life[slot]=life
    this.size0[slot]=size0
    this.size1[slot]=size1
    this.seed[slot]=sd
    this.tumble[slot]=sd*6.283185
    this.omega[slot]=(sd-0.5)*(kind===PARTICLE_KIND.STONE?26:2.4)
    this.groundY[slot]=groundY
    this.gradeZ[slot]=gradeZ
    this.tintR[slot]=r
    this.tintG[slot]=g
    this.tintB[slot]=b
    this.baseAlpha[slot]=alpha
    this.aspect[slot]=aspect
    return slot
  }

  stepAndPack(frame){
    const dtTotal=clamp(frame?.dt||0,0,0.12)
    const origin=frame?.origin||0
    const compact=!!frame?.compact
    const scaleRate=compact?0.52:1.0
    const maxBillboard=compact?0.56:0.78
    const carX=frame?.carX||0,carY=frame?.carY||0,carZ=frame?.carZ||0
    const carYaw=frame?.carYaw||0
    const carVx=frame?.carVx||0,carVz=frame?.carVz||0
    const carSpeed=hypot(carVx,carVz)
    const halfW=frame?.halfW||0.82,halfH=frame?.halfH||0.95,halfL=frame?.halfL||2.12
    const windX=frame?.windX??0.8,windZ=frame?.windZ??0.35
    const wheels=frame?.wheels||[]
    const cYaw=cos(carYaw),sYaw=sin(carYaw)
    // Backward unit vector of car in world (X, Z) space (car forward is -sin(yaw), -cos(yaw)).
    const backX=sYaw,backZ=cYaw
    const rightX=cYaw,rightZ=-sYaw

    // --- 1. Emit particles from each of the 4 wheels based on slip, surface, speed & load ---
    if(dtTotal>0&&wheels.length===4){
      for(let i=0;i<4;i++){
        const w=wheels[i]
        const soil=clamp(w.soil||0,0,1)
        const wet=clamp(w.wetness||0,0,1)
        const snow=clamp(w.snowAmt||0,0,1)
        const spin=max(0,w.spin||0)
        const slipLat=abs(w.slipLat||0)
        const slipLong=abs(w.slipLong||0)
        const load=clamp((w.load||2.4)/2.45,0.2,1.9)
        const sideSign=i<2?-1:1
        const isRear=i===1||i===3
        const gradeZ=w.gradeZ||0

        // (A) Launch & Drift Dust (on gravel, dirt, or dusty road launch wheelspin)
        const launchDust=isRear?smooth(0.45,5.5,spin)*(0.28+0.72*soil)*(1-wet*0.85)*(1-snow*0.8):0
        const driftDust=soil*(1-snow*0.82)*(1-wet*0.7)*max(
          smooth(1.6,12,carSpeed)*0.75,
          smooth(0.08,0.34,slipLat)*2.2,
          smooth(0.35,4.5,spin)*1.8
        )
        const dustDrive=max(launchDust,driftDust)*load
        if(dustDrive>0.03){
          const rate=dustDrive*(compact?9:18)*scaleRate
          this.accumDust[i]+=rate*dtTotal
          let spawned=0
          while(this.accumDust[i]>=1&&spawned<4){
            this.accumDust[i]-=1
            spawned++
            const u1=this.nextRand(),u2=this.nextRand()
            const spread=(u2-0.5)*0.28+sideSign*(0.10+0.18*u1)
            const kickBack=(1.1+2.8*u1+0.42*spin+0.18*carSpeed)
            const vx=carVx*0.35+backX*kickBack+rightX*spread*2.4+windX*0.3
            const vz=carVz*0.35+backZ*kickBack+rightZ*spread*2.4+windZ*0.3
            const vy=0.45+0.95*u2+0.12*spin+0.04*carSpeed
            const isDirt=w.surfaceId===4
            const r=isDirt?0.42+0.12*u1:0.62+0.14*u1
            const g=isDirt?0.34+0.10*u1:0.54+0.12*u1
            const b=isDirt?0.24+0.08*u1:0.41+0.09*u1
            const s0=0.14+0.10*u1
            const s1=min(maxBillboard,(0.48+0.34*u2)*sqrt(clamp(dustDrive,0.25,1.4)))
            this.spawn(
              PARTICLE_KIND.DUST,
              w.x+backX*(0.18+0.25*u1)+rightX*(u2-0.5)*0.18,
              w.y+0.11+0.06*u2,
              w.z+backZ*(0.18+0.25*u1)+rightZ*(u2-0.5)*0.18,
              vx,vy,vz,
              0.78+0.74*u2,s0,s1,w.y,gradeZ,r,g,b,
              clamp(0.24+0.18*dustDrive,0.12,0.44),1.0
            )
          }
          if(this.accumDust[i]>4)this.accumDust[i]=4
        }

        // (B) Wet-Road Spray (all 4 tyres on wet roads, waterfall mist, meltwater, ?wet=1)
        const wetDrive=wet*max(
          smooth(2.8,19,carSpeed)**1.35*(isRear?1.15:0.65),
          isRear?smooth(0.4,5.0,spin)*1.1:0
        )*(1+1.5*smooth(0.08,0.35,slipLat))*load
        if(wetDrive>0.04){
          const rate=wetDrive*(compact?13:26)*scaleRate
          this.accumSpray[i]+=rate*dtTotal
          let spawned=0
          while(this.accumSpray[i]>=1&&spawned<5){
            this.accumSpray[i]-=1
            spawned++
            const u1=this.nextRand(),u2=this.nextRand()
            const mist=u1>0.36
            const kickBack=(mist?1.6+0.26*carSpeed:2.8+0.38*carSpeed)+0.55*spin
            const outSide=sideSign*(mist?0.35+0.95*u2:0.55+1.35*u2)
            const vx=carVx*0.42+backX*kickBack+rightX*outSide+windX*0.35
            const vz=carVz*0.42+backZ*kickBack+rightZ*outSide+windZ*0.35
            const vy=mist?(0.55+1.05*u2+0.045*carSpeed):(0.95+1.65*u2+0.055*carSpeed)
            const s0=mist?(0.12+0.09*u2):(0.05+0.045*u2)
            const s1=mist?min(maxBillboard,0.46+0.34*u1):min(0.28,0.16+0.12*u1)
            this.spawn(
              PARTICLE_KIND.SPRAY,
              w.x+backX*(0.22+0.32*u1)+rightX*(sideSign*0.06+(u2-0.5)*0.16),
              w.y+0.09+0.14*u2,
              w.z+backZ*(0.22+0.32*u1)+rightZ*(sideSign*0.06+(u2-0.5)*0.16),
              vx,vy,vz,
              mist?(0.52+0.48*u2):(0.28+0.26*u2),
              s0,s1,w.y,gradeZ,
              0.82+0.12*u1,0.87+0.10*u1,0.92+0.08*u1,
              mist?clamp(0.20+0.18*wetDrive,0.10,0.40):clamp(0.32+0.24*wetDrive,0.16,0.56),
              mist?1.08:1.65
            )
          }
          if(this.accumSpray[i]>5)this.accumSpray[i]=5
        }

        // (C) Bouncing Gravel & Stones (gravel shoulders, dirt off-road, launch grit)
        const stoneDrive=soil*(1-snow*0.75)*max(
          smooth(2.2,15,carSpeed)*0.7,
          smooth(0.08,0.34,slipLat)*2.4,
          isRear?smooth(0.35,4.5,spin)*2.6:0
        )*load
        if(stoneDrive>0.04){
          const rate=stoneDrive*(compact?8:18)*scaleRate
          this.accumStone[i]+=rate*dtTotal
          let spawned=0
          while(this.accumStone[i]>=1&&spawned<4){
            this.accumStone[i]-=1
            spawned++
            const u1=this.nextRand(),u2=this.nextRand(),u3=this.nextRand()
            // Some front-wheel stones launch inward/rearward toward the rocker panel & rear arch!
            const aimAtBody=!isRear&&u3<0.32
            const kickBack=(2.2+4.8*u1+0.85*spin+0.28*carSpeed)
            const across=aimAtBody
              ?(-sideSign*(0.45+0.95*u2))
              :(sideSign*(0.35+1.8*u2)+(u3-0.5)*1.4)
            const vx=carVx*0.18+backX*kickBack+rightX*across
            const vz=carVz*0.18+backZ*kickBack+rightZ*across
            const vy=1.2+2.6*u2+0.22*spin+0.06*carSpeed
            const shade=0.22+0.26*u1
            const rad=0.014+0.015*u3
            this.spawn(
              PARTICLE_KIND.STONE,
              w.x+backX*(0.14+0.18*u1)+rightX*(u2-0.5)*0.16,
              w.y+0.04+0.04*u3,
              w.z+backZ*(0.14+0.18*u1)+rightZ*(u2-0.5)*0.16,
              vx,vy,vz,
              1.15+0.85*u2,rad,rad,w.y,gradeZ,
              shade*1.06,shade*1.01,shade*0.92,
              0.94,0.82
            )
          }
          if(this.accumStone[i]>4)this.accumStone[i]=4
        }

        // (D) Snow Powder Plumes OR Dry Asphalt Launch Tire Smoke
        const snowDrive=snow*max(smooth(2.5,14,carSpeed)*0.85,smooth(0.08,0.35,slipLat)*2.4,isRear?smooth(0.35,4.5,spin)*2.0:0)*load
        const smokeDrive=isRear&&soil<0.2&&wet<0.25&&snow<0.2?smooth(0.75,6.2,spin)*load:0
        const plumeDrive=max(snowDrive,smokeDrive)
        if(plumeDrive>0.04){
          const isSnow=snowDrive>=smokeDrive
          const rate=plumeDrive*(compact?8:16)*scaleRate
          this.accumPlume[i]+=rate*dtTotal
          let spawned=0
          while(this.accumPlume[i]>=1&&spawned<3){
            this.accumPlume[i]-=1
            spawned++
            const u1=this.nextRand(),u2=this.nextRand()
            const kickBack=(isSnow?1.8+0.26*carSpeed:0.9+0.35*spin)+1.2*u1
            const across=sideSign*(0.28+0.95*u2)
            const vx=carVx*0.32+backX*kickBack+rightX*across+windX*0.25
            const vz=carVz*0.32+backZ*kickBack+rightZ*across+windZ*0.25
            const vy=isSnow?(0.55+1.25*u2+0.04*carSpeed):(0.48+0.85*u2)
            const s0=isSnow?0.13+0.09*u1:0.16+0.10*u1
            const s1=min(maxBillboard,isSnow?(0.52+0.32*u2):(0.58+0.30*u2))
            this.spawn(
              PARTICLE_KIND.PLUME,
              w.x+backX*(0.20+0.22*u1)+rightX*(u2-0.5)*0.16,
              w.y+0.10+0.05*u2,
              w.z+backZ*(0.20+0.22*u1)+rightZ*(u2-0.5)*0.16,
              vx,vy,vz,
              isSnow?(0.68+0.62*u2):(0.82+0.68*u2),
              s0,s1,w.y,gradeZ,
              isSnow?0.92:0.78,isSnow?0.95:0.81,isSnow?0.99:0.85,
              isSnow?clamp(0.28+0.22*snowDrive,0.14,0.52):clamp(0.16+0.16*smokeDrive,0.08,0.34),
              1.0
            )
          }
          if(this.accumPlume[i]>4)this.accumPlume[i]=4
        }
      }
    }

    // --- 2. Sub-stepped ballistic, drag, wind, car-wake, ground-bounce & car-ricochet physics ---
    const substeps=dtTotal>0.025?2:1
    const dt=dtTotal/substeps
    let carHitsStep=0
    const n=this.maxCount
    let live=0

    for(let i=0;i<n;i++){
      if(!this.active[i])continue
      let age=this.age[i]
      const life=this.life[i]
      let px=this.px[i],py=this.py[i],pz=this.pz[i]
      let vx=this.vx[i],vy=this.vy[i],vz=this.vz[i]
      const kind=this.kind[i]
      const sd=this.seed[i]
      const baseY=this.groundY[i]
      const gz=this.gradeZ[i]
      let bounces=this.bounces[i]
      let alive=true

      for(let sub=0;sub<substeps;sub++){
        age+=dt
        if(age>=life){alive=false;break}

        if(kind===PARTICLE_KIND.STONE){
          // Ballistic gravity + light aerodynamic drag.
          vy-=GRAVITY*dt
          const drag=1/(1+0.35*dt)
          vx*=drag; vz*=drag
          px+=vx*dt; py+=vy*dt; pz+=vz*dt

          // Approximate local ground elevation along road grade.
          const localFloor=baseY-(pz-carZ)*gz*0.35
          const rad=this.size0[i]
          if(py<localFloor+rad&&vy<0){
            py=localFloor+rad
            if(bounces<3&&abs(vy)>0.42){
              const rest=0.38+0.18*sd
              vy=-vy*rest
              vx=vx*0.72+(hash(i*17+bounces*31)-0.5)*0.95
              vz=vz*0.72+(hash(i*29+bounces*43)-0.5)*0.95
              bounces++
              this.omega[i]*=-0.75
            }else{
              vy=0; vx*=0.65; vz*=0.65
            }
          }

          // Car chassis / rocker / fender ricochet collision (in car-local axes).
          if(age>0.018&&bounces<4){
            const dx=px-carX,dy=py-carY,dz=pz-carZ
            const lx=dx*rightX+dz*rightZ
            const lz=dx*backX+dz*backZ // +rear, -front
            if(abs(lx)<halfW+0.04&&dy>0.12&&dy<halfH&&abs(lz)<halfL+0.04){
              // Push out along the nearest body face normal and reflect velocity!
              const penX=halfW+0.04-abs(lx)
              const penY=dy-0.12
              const penZ=halfL+0.04-abs(lz)
              const relVx=vx-carVx,relVz=vz-carVz
              if(penY<penX&&penY<penZ){
                // Underbody / floorpan deflection downward
                py=carY+0.11
                vy=-abs(vy)*0.55-0.4
              }else if(penX<=penZ){
                // Rocker panel / fender side ricochet
                const sx=lx>=0?1:-1
                px+=rightX*sx*(penX+0.02)
                pz+=rightZ*sx*(penX+0.02)
                const vn=relVx*rightX*sx+relVz*rightZ*sx
                if(vn<0){
                  vx-=1.58*vn*rightX*sx
                  vz-=1.58*vn*rightZ*sx
                }
                vy+=0.25
              }else{
                // Rear valence / bumper ricochet
                const sz=lz>=0?1:-1
                px+=backX*sz*(penZ+0.02)
                pz+=backZ*sz*(penZ+0.02)
                const vn=relVx*backX*sz+relVz*backZ*sz
                if(vn<0){
                  vx-=1.55*vn*backX*sz
                  vz-=1.55*vn*backZ*sz
                }
                vy+=0.3
              }
              bounces++
              carHitsStep++
              this.carHitsTotal++
            }
          }
        }else{
          // Aerodynamic drag + valley crosswind + car slipstream wake vortex.
          const isSpray=kind===PARTICLE_KIND.SPRAY
          const dragK=isSpray?2.35:1.65
          const grav=isSpray?3.6:(kind===PARTICLE_KIND.PLUME?0.85:0.45)
          vx+=(windX-vx)*min(1,dragK*dt)
          vz+=(windZ-vz)*min(1,dragK*dt)
          vy+=(-grav*0.35-vy*1.25)*dt

          // Car wake curl right behind the rear deck/bumper: pulls aerosol slightly upward & outward.
          const dx=px-carX,dz=pz-carZ
          const behind=dx*backX+dz*backZ
          const across=dx*rightX+dz*rightZ
          if(behind>0.4&&behind<6.2&&abs(across)<2.3&&carSpeed>2.5){
            const wake=smooth(6.2,1.2,behind)*smooth(2.3,0.3,abs(across))*min(1.4,carSpeed/14)
            vy+=wake*(isSpray?1.35:0.95)*dt
            const push=across>=0?1:-1
            vx+=rightX*push*wake*0.85*dt
            vz+=rightZ*push*wake*0.85*dt
          }

          px+=vx*dt; py+=vy*dt; pz+=vz*dt
          const floorY=baseY+0.05
          if(py<floorY){py=floorY;vy=max(0,vy*0.2)}
        }
      }

      if(!alive){
        this.active[i]=0
        continue
      }
      this.age[i]=age
      this.px[i]=px; this.py[i]=py; this.pz[i]=pz
      this.vx[i]=vx; this.vy[i]=vy; this.vz[i]=vz
      this.bounces[i]=bounces
      this.tumble[i]+=this.omega[i]*dtTotal
      live++
    }

    // --- 3. Pack ONLY live instances into compact transferable Float32Arrays ---
    this.count=live
    const posSize=new Float32Array(live*4)
    const velMeta=new Float32Array(live*4)
    const colorAlpha=new Float32Array(live*4)
    let out=0
    for(let i=0;i<n;i++){
      if(!this.active[i])continue
      const u=clamp(this.age[i]/this.life[i],0,1)
      const kind=this.kind[i]
      const size=kind===PARTICLE_KIND.STONE
        ?this.size0[i]
        :mix(this.size0[i],this.size1[i],sqrt(u))
      const fadeIn=smooth(0,kind===PARTICLE_KIND.STONE?0.02:0.12,u)
      const fadeOut=kind===PARTICLE_KIND.STONE?(1-u*u):((1-u)**1.55)
      const alpha=this.baseAlpha[i]*fadeIn*fadeOut
      const clearance=max(0,this.py[i]-this.groundY[i])
      const k4=out*4
      posSize[k4]=this.px[i]
      posSize[k4+1]=this.py[i]
      posSize[k4+2]=this.pz[i]+origin
      posSize[k4+3]=size
      velMeta[k4]=this.aspect[i]
      velMeta[k4+1]=kind+0.96*this.seed[i]
      velMeta[k4+2]=alpha
      velMeta[k4+3]=this.tumble[i]
      colorAlpha[k4]=this.tintR[i]
      colorAlpha[k4+1]=this.tintG[i]
      colorAlpha[k4+2]=this.tintB[i]
      colorAlpha[k4+3]=clearance
      out++
    }
    return {count:live,carHits:carHitsStep,posSize,velMeta,colorAlpha}
  }
}

// Deterministic ambient alpine valley wind vector (gentle cross-breeze varying smoothly along route).
export function valleyWind(s,t){
  const ang=0.65+0.42*sin(s*0.00041+t*0.07)
  const spd=1.2+0.75*sin(t*0.19+s*0.0011)
  return [cos(ang)*spd,sin(ang)*spd]
}
