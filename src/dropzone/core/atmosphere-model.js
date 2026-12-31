// International Standard Atmosphere, enough for Mach and drag.
const G=9.80665
const R=287.05287
const GAMMA=1.4

const LAYERS=[
  {h:0,t:288.15,p:101325,lapse:-0.0065},
  {h:11000,t:216.65,p:22632.1,lapse:0},
  {h:20000,t:216.65,p:5474.89,lapse:0.001},
  {h:32000,t:228.65,p:868.019,lapse:0.0028},
  {h:47000,t:270.65,p:110.906,lapse:0},
  {h:51000,t:270.65,p:66.9389,lapse:-0.0028},
  {h:71000,t:214.65,p:3.95642,lapse:-0.002}
]

export function atmosphereAt(altitude){
  const h=Math.max(0,altitude)
  let layer=LAYERS[0]
  for(const next of LAYERS){
    if(h>=next.h)layer=next
    else break
  }
  const dh=h-layer.h
  const temperature=layer.t+layer.lapse*dh
  const pressure=layer.lapse===0
    ?layer.p*Math.exp(-G*dh/(R*layer.t))
    :layer.p*Math.pow(temperature/layer.t,-G/(layer.lapse*R))
  const density=pressure/(R*temperature)
  const sound=Math.sqrt(GAMMA*R*temperature)
  return {temperature,pressure,density,sound}
}

export function machNumber(speed,altitude){
  const {sound}=atmosphereAt(altitude)
  return sound>0?speed/sound:0
}

export function dynamicPressure(speed,altitude){
  return 0.5*atmosphereAt(altitude).density*speed*speed
}
