export const GENERIC_TRAFFIC_FILES=[
  'dz-fx-airliner.glb',
  'dz-fx-fighter.glb',
  'dz-fx-helicopter.glb',
  'dz-fx-supersonic.glb'
]

export const SHIPPED_MODELS={
  airliner:'models/dz-fx-airliner.glb',
  fighter:'models/dz-fx-fighter.glb',
  helicopter:'models/dz-fx-helicopter.glb',
  supersonic:'models/dz-fx-supersonic.glb'
}

const BRANDS=[
  'boeing','lockheed','mcdonnell','douglas','airbus','huey',
  'nasa','usaf','dreamliner','blackbird','saturn',
  'quesst','spacex','porsche','maserati','red bull','g-zbkc',
  'b787','f-15','f-16','f-35','sr-71','sr71','x-59','x59'
]

function latin1(data){
  if(typeof data==='string')return data
  if(typeof Buffer!=='undefined')return Buffer.from(data).toString('latin1')
  const bytes=data instanceof ArrayBuffer?new Uint8Array(data):data
  let text=''
  for(let i=0;i<bytes.length;i++)text+=String.fromCharCode(bytes[i])
  return text
}

function glbJson(data){
  const bytes=typeof data==='string'?null:(typeof Buffer!=='undefined'?Buffer.from(data):data instanceof ArrayBuffer?new Uint8Array(data):data)
  if(!bytes||bytes.length<20)return latin1(data)
  const magic=bytes[0]|bytes[1]<<8|bytes[2]<<16|bytes[3]<<24
  if(magic!==0x46546c67)return latin1(data)
  const jsonLen=bytes[12]|bytes[13]<<8|bytes[14]<<16|bytes[15]<<24
  return latin1(bytes.subarray(20,20+jsonLen))
}

export function scanModelBrands(data){
  const text=glbJson(data).toLowerCase()
  return BRANDS.filter(brand=>text.includes(brand))
}

export function trafficModelPath(type){
  if(type==='airliner')return SHIPPED_MODELS.airliner
  if(type==='fighter')return SHIPPED_MODELS.fighter
  if(type==='helicopter')return SHIPPED_MODELS.helicopter
  if(type==='supersonic')return SHIPPED_MODELS.supersonic
  return null
}
