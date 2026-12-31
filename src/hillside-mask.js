// A tile is a continuous, opaque, double-sided sheet. Its two end
// polylines survive all four ground levels, including the stitching fans.
// Work from the displaced Float32 coordinates, before the upload drops
// them. Neither a height query nor the next tile's border is equivalent.
function section(p,first,cols){
  const row=p.slice(3*first,3*(first+cols))
  // The row can fold back along X. Use blocks of eight segments as a
  // broad phase, including the common point at each block boundary.
  const spans=new Float32Array(2*Math.ceil((cols-1)/8))
  for(let j=0;j<spans.length;j+=2){
    let lo=Infinity,hi=-Infinity
    for(let k=j*12;k<=j*12+24&&k<row.length;k+=3){
      lo=Math.min(lo,row[k])
      hi=Math.max(hi,row[k])
    }
    spans[j]=lo
    spans[j+1]=hi
  }
  return {row,spans}
}

export function crossingProfile(p,cols){
  const last=p.length/3-cols
  if(!Number.isInteger(cols)||cols<2||last<cols||last%cols)return
  let left=-Infinity,right=Infinity
  for(let j=0;j<=last;j+=cols){
    left=Math.max(left,p[3*j])
    right=Math.min(right,p[3*(j+cols-1)])
  }
  return {left,right,front:section(p,0,cols),back:section(p,last,cols)}
}

// Project the whole padded box onto an end row of a nearer tile. Return
// a sign only when EVERY segment in this X interval agrees. Ambiguous
// corners, near/far clipping or an exit through either bank keep the draw.
function side(edge,profile,z,x,y,inv0,inv1,eye,planes){
  const {row,spans}=edge
  const station=z+row[2],dz=station-eye.z
  const a=dz*inv0,b=dz*inv1
  if(!(a>0&&a<1&&b>0&&b<1))return 0
  const lo=eye.x+Math.min(a*x[0],b*x[0])-.08,hi=eye.x+Math.max(a*x[1],b*x[1])+.08
  if(lo<=profile.left||hi>=profile.right)return 0
  const bottom=eye.y+Math.min(a*y[0],b*y[0])-.08,top=eye.y+Math.max(a*y[1],b*y[1])+.08
  for(let k=4;k<=5;k++){
    const {normal:n,constant:c}=planes[k]
    const d=c+n.x*(n.x<0?hi:lo)+n.y*(n.y<0?top:bottom)+n.z*station
    if(!(d>.08))return 0
  }
  let sign=0
  for(let j=0;j<spans.length;j+=2){
    if(spans[j]>hi||spans[j+1]<lo)continue
    for(let k=12*j,end=Math.min(k+24,row.length-3);k<end;k+=3){
      const x0=row[k],x1=row[k+3]
      if(Math.min(x0,x1)>hi||Math.max(x0,x1)<lo)continue
      let y0=row[k+1],y1=row[k+4]
      if(x1!==x0){
        const m=(y1-y0)/(x1-x0)
        y0+=m*(Math.min(hi,Math.max(lo,x0))-x0)
        y1+=m*(Math.min(hi,Math.max(lo,x1))-x1)
      }
      const s=y0<bottom&&y1<bottom?1:y0>top&&y1>top?-1:0
      if(!s||sign&&sign!==s)return 0
      sign=s
    }
  }
  return sign
}

// If the ray bundle passes above one edge and below the other of the
// SAME submitted tile, it crosses the sheet. A skyline on its own is
// insufficient, e.g. when the viewpoint is below an overhanging bank.
export function hillsideMask(){
  const x=[0,0],y=[0,0],list=[],offsets=[]
  let eye,planes,n=0,last=-1,wait=0
  const box=new Float64Array(6)
  return {
    begin(position,clip){
      eye=position
      planes=clip
      list.length=offsets.length=n=wait=0
      last=-1
    },
    add(profile,z){
      list[n]=profile
      offsets[n++]=z
    },
    covered(cx,cy,cz,rx,ry,rz){
      // Consecutive water patches generally pass behind the same
      // ridge. Keep the previous witness, but prove the entire box
      // again. On open water search for a new ridge only occasionally.
      if(!n)return false
      if(last<0&&wait>0){
        wait--
        return false
      }
      box[0]=cx-rx;box[1]=cy-ry;box[2]=cz-rz
      box[3]=cx+rx;box[4]=cy+ry;box[5]=cz+rz
      if(last>=0&&this.hidden(box,0,0,0,true))return true
      if(wait>0){
        wait--
        return false
      }
      wait=13
      last=-1
      return this.hidden(box,0,0,0,true)
    },
    hidden(box,i,dy,z,water=false){
      const a=box[i+2]+z-eye.z-.12,b=box[i+5]+z-eye.z+.12
      if(a<=0&&b>=0)return false
      x[0]=box[i]-eye.x-.12
      x[1]=box[i+3]-eye.x+.12
      y[0]=box[i+1]+dy-eye.y-.12
      y[1]=box[i+4]+dy-eye.y+.12
      const single=water&&last>=0
      for(let j=single?last:0,stop=single?last+1:n;j<stop;j++){
        const p=list[j],shift=offsets[j]
        const front=shift+p.front.row[2]-eye.z,back=shift+p.back.row[2]-eye.z
        if(a>0?(back<=0||front>=a):(front>=0||back<=b))continue
        const s=side(p.front,p,shift,x,y,1/a,1/b,eye,planes)
        if(s&&side(p.back,p,shift,x,y,1/a,1/b,eye,planes)===-s){
          if(water)last=j
          return true
        }
      }
      return false
    }
  }
}
