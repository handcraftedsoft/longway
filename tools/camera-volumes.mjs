// Sample the same route used by the game to size offline visibility cells.
// An unsampled camera outside a volume simply disables that volume's mask.
import {LENGTH,route} from '../src/route.js'
import {path,turns} from '../src/turnoffs.js'

const count=Number(process.argv[2])
const step=LENGTH/count
const boxes=[]
for(let row=0;row<count;row++){
  const from=step*row,to=step*(row+1)
  let west=Infinity,east=-Infinity,high=-Infinity
  for(let lap=0;lap<12;lap++)for(let d=from;d<=to;d+=2){
    const {x,h}=route(lap*LENGTH+d)
    west=Math.min(west,x)
    east=Math.max(east,x)
    high=Math.max(high,h)
  }
  boxes.push([Math.floor(west)-24,Math.ceil(east)+24,Math.ceil(high)+16,from,to])
}
// The quay can be 150 m east of the road, and the pass doubles back
// several times at the same station. Fit separate volumes so the main
// road keeps its narrow, more effective occlusion proofs.
for(const {id,from} of turns){
  const lines=Array.from({length:12},(_,lap)=>path(id,lap*LENGTH+from))
  const spans=Math.ceil(Math.max(...lines.map(l=>l.length))/48)
  for(let i=0;i<spans;i++){
    let west=Infinity,east=-Infinity,high=-Infinity,lo=Infinity,hi=-Infinity
    for(const [lap,line] of lines.entries())for(let j=0;j<=24;j++){
      const {x,h,s}=line.at((i+j/24)/spans*line.length)
      const station=s-lap*LENGTH
      west=Math.min(west,x)
      east=Math.max(east,x)
      lo=Math.min(lo,station)
      hi=Math.max(hi,station)
      high=Math.max(high,h)
    }
    boxes.push([Math.floor(west)-16,Math.ceil(east)+16,Math.ceil(high)+14,Math.floor(lo)-16,Math.ceil(hi)+16])
  }
}
console.log(JSON.stringify(boxes))
