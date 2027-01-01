// Drop Zone HUD constants. Values match the shared CORE contract.
export const DESTINATIONS = Object.freeze(['nz', 'lakes', 'dolomites'])
export const CARS = Object.freeze(['targa', 'spyder'])
export const TIMES_OF_DAY = Object.freeze(['dawn', 'day', 'sunset', 'night'])
export const WEATHERS = Object.freeze(['clear', 'cloudy', 'overcast', 'rain', 'snow'])
export const PHASES = Object.freeze([
  'loading', 'capsule', 'hatch', 'freefall', 'clouds', 'canopy',
  'cutaway', 'handoff', 'driving', 'error'
])

export const DESTINATION_LABELS = Object.freeze({
  nz: 'Tasman Valley',
  lakes: 'Italian Lakes',
  dolomites: 'Dolomites Pass'
})

export const CAR_LABELS = Object.freeze({
  targa: '912 Targa',
  spyder: 'Valdora Spyder'
})

export const EXPORT_FPS = 24
export const EXPORT_DT = 1 / EXPORT_FPS
export const EXPORT_WIDTH = 1920
export const EXPORT_HEIGHT = 1080

export const LIVE_VOICE_ENDPOINT = '/api/dropzone/voice'
export const LIVE_VOICE_TIMEOUT_MS = 400

export const MACH_FLASH = 1.25
export const GRAPH_WINDOW_S = 130
export const LOOK_SENSITIVITY = 0.0022
export const STEER_TOUCH_RADIUS = 0.18
