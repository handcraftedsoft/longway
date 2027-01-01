import {frame,landY} from '../../route.js'

// Existing Endless Road stations. The route already contains New Zealand
// and Italian sections, so Drop Zone lands on that surveyed world.
export const DROPZONE_DESTINATIONS={
  nz:{
    id:'nz',
    label:'Tasman Valley',
    region:'New Zealand Alps',
    lat:-43.734,
    lon:170.096,
    elevation:618,
    station:140,
    lotOffset:16
  },
  lakes:{
    id:'lakes',
    label:'Varenna',
    region:'Italian lakes',
    lat:46.0103,
    lon:9.2847,
    elevation:220,
    station:5388,
    // Offset 18 drops about 16 m down the lake slope into trees.
    // The inland shoulder stays level with the road.
    lotOffset:-8
  },
  dolomites:{
    id:'dolomites',
    label:'Passo delle Torri',
    region:'Dolomites',
    lat:46.5405,
    lon:12.1357,
    elevation:2230,
    station:13640,
    lotOffset:17
  }
}

export function destinationById(id){
  return DROPZONE_DESTINATIONS[id]||null
}

export function parkingPose(id){
  const dest=destinationById(id)
  if(!dest)return null
  const road=frame(dest.station)
  const yaw=road.yaw
  const side=dest.lotOffset
  const x=road.x+Math.cos(yaw)*side
  const z=-dest.station+Math.sin(yaw)*side
  const y=landY(dest.station,side)
  return {
    ...dest,
    road,
    lot:{x,y,z,yaw},
    cars:{
      targa:{x:x-Math.sin(yaw)*3.4,y,z:z-Math.cos(yaw)*3.4,yaw},
      spyder:{x:x+Math.sin(yaw)*3.4,y,z:z+Math.cos(yaw)*3.4,yaw}
    }
  }
}

export function earthRadius(){
  return 6371000
}

export function geodeticToLocal(lat,lon,height,origin){
  const R=earthRadius()
  const dLat=(lat-origin.lat)*Math.PI/180
  const dLon=(lon-origin.lon)*Math.PI/180
  const north=dLat*R
  const east=dLon*R*Math.cos(origin.lat*Math.PI/180)
  return [east,height,north]
}
