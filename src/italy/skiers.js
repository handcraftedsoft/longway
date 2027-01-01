import {dim} from './kit.js'

const {sin,cos}=Math
const trousers=0x222936,boots=0x231d1b,gloves=0x292122,skin=0xb98566

// The two groups leave the doorway and the ends of the benches clear.
// X, Z, bearing, parka, knit cap, gesture and stature in the chalet frame.
export const terraceGuests=[
  [-7.82,15.8,1.83,0x284965,0xb0762b,3,1.02],
  [-6.74,15.87,-1.73,0x943427,0xceb994,3,.92],
  [-6.91,14.93,.34,0xd86631,0x2c4a38,3,.988],
  [-3.54,15.27,.91,0x2e5243,0x942a24,3,.97],
  [-2.75,15.86,-1.91,0x9b3627,0x1e2834,3,1.04],
  [3.12,15.45,-.25,0xb78338,0x1c252b,0,.97],
  [6.91,15.72,2.01,0x25405a,0xcebba0,3,1.04],
  [7.84,15.25,-.98,0x852e25,0x2e3743,3,.96]
]

// Coordinates in metres from the sole. The same hand points drive
// the pole shafts and the skis, even after rotating the whole figure.
export function skier(m,jacket,hat,pose,scale=1,x=0,y=0,z=0,yaw=0){
  const s=sin(yaw),c=cos(yaw)
  const point=([a,b,d])=>[x+scale*(a*c+d*s),y+scale*b,z+scale*(d*c-a*s)]
  const tube=(points,col)=>m.pipe(points.map(p=>[...point(p),scale*p[3]]),0,col,5)
  const beam=(a,b,w,col,depth=w)=>m.beam(point(a),point(b),scale*w,col,0,scale*depth)
  function contour(layers,n=6){
    m.rings(layers.length-1,n,0,1,(t,a)=>{
      const [h,u,v,rx,rz,col]=layers[Math.round(t*(layers.length-1))]
      return [...point([u+rx*cos(a),h,v+rz*sin(a)]),col]
    })
  }

  const lean=pose===2?.142:pose===3?.067:pose===0?.031:.011
  const sway=pose===2?0:scale<1?-.034:.037
  const shin=pose===2?.067:.012
  for(const side of [-1,1]){
    const hip=side*.101+sway,base=side*(.114+.22*lean)
    const stride=(pose===1?.126:pose===2?.037:.065)*side*(scale<1?1:-1)
    contour([
      [0,base,stride+.038,.078,.151,boots],[.093,base,stride+.04,.082,.138,boots],
      [.148,base,stride,.081,.094,boots],[.272,base,stride,.095,.091,dim(trousers,1.23)],
      [.469,base,stride*.4+.036+shin,.081,.089,trousers],
      [.868,hip,-.042,.114,.117,trousers]
    ])
  }
  contour([
    [.756,sway,-.03,.193,.151,dim(jacket,.51)],
    [.818,sway,-.03,.221,.152,jacket],[1.016,sway,lean*.24,.188,.13,dim(jacket,.75)],
    [1.198,sway,lean*.71,.208,.143,jacket],[1.341,sway,lean,.223,.133,dim(jacket,1.16)],
    [1.408,sway,lean,.168,.114,jacket],[1.427,sway,lean,.134,.135,dim(hat,.8)],
    [1.501,sway,lean,.127,.114,hat]
  ],7)
  contour([
    [1.459,sway,lean+.056,.074,.085,dim(skin,.56)],
    [1.536,sway,lean+.048,.094,.116,skin],
    [1.596,sway,lean+.035,.104,.105,dim(skin,.77)],
    [1.601,sway,lean+.024,.113,.126,dim(hat,.6)],
    [1.643,sway,lean+.012,.114,.128,hat],
    [1.713,sway,lean-.006,.094,.096,hat],[1.75,sway,lean-.021,0,0,dim(hat,1.23)]
  ],7)

  for(const side of [-1,1]){
    const carry=side===1&&pose===1,poles=pose===2
    const up=side===1&&pose===0,talk=pose===3&&side===(scale<1?1:-1)
    const shoulder=[side*.174+sway,1.348,lean]
    const elbow=[side*(carry?.315:.286)+sway,carry?1.193:1.074,lean+(carry?.161:poles?.156:.027)]
    const grip=poles?[.28*side,1.075,.397]:up?[.325,1.088,.141]:carry?[.201+sway,1.461,.231]:
      talk?[.189*side,1.206,.253]:[.243*side+sway,.91,.141]
    const towards=t=>grip.map((v,i)=>elbow[i]+(v-elbow[i])*t)
    tube([[...shoulder,.102],[...elbow,.075],[...towards(.81),.067]],dim(jacket,.91))
    tube([[...towards(.74),.059],[...grip,.053],[...towards(1.19),0]],gloves)
    if(up)beam([.36,0,.19],[.30,1.865,.106],.079,0xa83123,.033)
    if(poles)beam([.36*side,0,.341],[.272*side,1.18,.402],.016,0x979395)
    if(carry)beam([grip[0],1.187,-.694],[grip[0],1.687,.991],.076,0xad3929,.034)
  }
}
