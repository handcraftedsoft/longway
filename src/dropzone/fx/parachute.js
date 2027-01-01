import {clamp,copy3,mix,rng,saturate} from './math.js'

export function chuteVisible(state){
  const chute=state?.chute?.state
  return chute==='deploying'||chute==='open'||chute==='cutaway'||chute==='landed'
}

export function createParachute({cols=8,rows=6,seed=1}={}){
  const rand=rng(seed)
  const nx=cols,nz=rows
  const count=nx*nz
  const pos=Array.from({length:count},()=>[0,0,0])
  const prev=Array.from({length:count},()=>[0,0,0])
  const restX=1.15,restZ=0.72
  let span=0.4
  let jolt=0
  let world=[0,0,0]
  let released=false
  const lines=[]
  for(let i=0;i<nx;i++)lines.push({a:i,b:i+(nz-1)*nx})

  const idx=(x,z)=>z*nx+x

  function placePacked(anchor){
    for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){
      const i=idx(x,z)
      pos[i]=[anchor[0]+(x-(nx-1)/2)*0.08,anchor[1]+1.4,anchor[2]+(z-(nz-1)/2)*0.06]
      prev[i]=copy3(pos[i])
    }
    span=0.4
    world=copy3(anchor)
    released=false
    jolt=0
  }

  function inflateAmount(state){
    if(state.chute.state==='stowed')return 0
    if(state.chute.state==='deploying')return saturate(state.chute.progress)
    return 1
  }

  function solve(anchor,amount,dt,wind){
    const width=mix(0.5,7.4,amount)
    const depth=mix(0.35,4.6,amount)
    // Terrain look-up sits about 1.6 m above the player. Keep the open
    // wing and its lines above that camera so the cloth and lines read.
    const lift=mix(1.2,9.4,amount)+jolt*1.4
    for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){
      const i=idx(x,z)
      const vx=(pos[i][0]-prev[i][0])*0.92
      const vy=(pos[i][1]-prev[i][1])*0.92
      const vz=(pos[i][2]-prev[i][2])*0.92
      prev[i]=copy3(pos[i])
      pos[i][0]+=vx+wind[0]*dt*dt
      pos[i][1]+=vy-9.1*dt*dt*(released?1:0.15)
      pos[i][2]+=vz+wind[2]*dt*dt
    }
    for(let iter=0;iter<12;iter++){
      for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){
        const i=idx(x,z)
        if(x+1<nx)constrain(i,idx(x+1,z),restX*width/(nx-1))
        if(z+1<nz)constrain(i,idx(x,z+1),restZ*depth/(nz-1))
      }
      if(!released){
        const lead=width/(nx-1)
        const trail=mix(0.22,0.62,amount)
        for(let x=0;x<nx;x++){
          const u=x-(nx-1)/2
          const arc=1-Math.abs(u)/((nx-1)/2)
          const nose=idx(x,0)
          pos[nose][0]=mix(pos[nose][0],anchor[0]+u*lead,0.42)
          pos[nose][1]=mix(pos[nose][1],anchor[1]+lift+arc*0.55,0.38)
          pos[nose][2]=mix(pos[nose][2],anchor[2]-depth*0.55,0.34)
          const tail=idx(x,nz-1)
          pos[tail][0]=mix(pos[tail][0],anchor[0]+u*trail,0.4)
          pos[tail][1]=mix(pos[tail][1],anchor[1]+mix(0.55,4.6,amount)+arc*0.25,0.28)
          pos[tail][2]=mix(pos[tail][2],anchor[2]+depth*0.28,0.34)
        }
      }
    }
    let minX=Infinity,maxX=-Infinity
    for(const p of pos){minX=Math.min(minX,p[0]);maxX=Math.max(maxX,p[0])}
    span=maxX-minX
    const c=pos[idx(Math.floor(nx/2),Math.floor(nz/2))]
    world=copy3(c)
  }

  function constrain(i,j,rest){
    const dx=pos[j][0]-pos[i][0],dy=pos[j][1]-pos[i][1],dz=pos[j][2]-pos[i][2]
    const dist=Math.hypot(dx,dy,dz)||1e-6
    const diff=(dist-rest)/dist*0.5
    pos[i][0]+=dx*diff;pos[i][1]+=dy*diff;pos[i][2]+=dz*diff
    pos[j][0]-=dx*diff;pos[j][1]-=dy*diff;pos[j][2]-=dz*diff
  }

  function update(dt,state,opts={}){
    const anchor=opts.anchor||state.playerPosition
    const wind=opts.wind||[1.5,0,0.4]
    if(!chuteVisible(state)){
      placePacked(anchor)
      return
    }
    if(state.chute.state==='cutaway'||state.chute.state==='landed'){
      released=true
      const target=state.chute.position||[anchor[0]-2,anchor[1]-2,anchor[2]-4]
      // Keep the released canopy around the contract position.
      const c=pos[idx(Math.floor(nx/2),Math.floor(nz/2))]
      const dx=target[0]-c[0],dy=target[1]-c[1],dz=target[2]-c[2]
      for(let i=0;i<count;i++){pos[i][0]+=dx;pos[i][1]+=dy;pos[i][2]+=dz}
      solve(target,0.55,dt,wind)
      const collapse=state.chute.state==='landed'?0.62:0.48
      for(let z=0;z<nz;z++)for(let x=0;x<nx;x++){
        const i=idx(x,z)
        const u=x-(nx-1)/2
        const v=z-(nz-1)/2
        pos[i][0]=mix(pos[i][0],target[0]+u*collapse,0.35)
        pos[i][1]=mix(pos[i][1],target[1]+0.15+Math.sin(x+z)*0.08,0.3)
        pos[i][2]=mix(pos[i][2],target[2]+v*collapse*0.7,0.35)
      }
      span=Math.max(span,collapse*(nx-1))
      world=copy3(target)
      jolt=Math.max(0,jolt-dt*1.5)
      return
    }
    released=false
    const amount=inflateAmount(state)
    if(state.chute.state==='deploying'&&state.chute.progress<0.35){
      jolt=Math.max(jolt,0.35+state.chute.progress*2.2)
    }else jolt=Math.max(0,jolt-dt*0.8)
    if(span<0.5)placePacked(anchor)
    solve(anchor,amount,dt,wind)
  }

  function seek(time,state,opts={}){
    placePacked(opts.anchor||state.playerPosition)
    const start=Math.max(0,time-3)
    const dt=1/24
    for(let t=start;t<=time+1e-9;t+=dt){
      const u=clamp((t-76.2)/2.4,0,1)
      const local={
        ...state,
        time:t,
        chute:t<76.2?{state:'stowed',progress:0,position:null}
          :t<78.6?{state:'deploying',progress:u,position:null}
          :state.chute
      }
      if(t>=time-1e-9)local.chute=state.chute
      update(dt,local,opts)
    }
    return api
  }

  const api={
    update,seek,
    span:()=>span,
    jolt:()=>jolt,
    lineCount:()=>lines.length,
    canopyPoints:()=>pos.map(copy3),
    worldPosition:()=>copy3(world),
    lines:()=>lines.map(line=>({
      from:copy3(pos[line.b]||pos[line.a]),
      to:copy3(pos[line.a])
    })),
    reset:anchor=>placePacked(anchor||[0,0,0]),
    rand
  }
  return api
}
