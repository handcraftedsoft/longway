import {MeshStandardNodeMaterial,MeshPhysicalNodeMaterial,PhysicalLightingModel} from 'three/webgpu'

// The world SH light is a diffuse irradiance integral. Three's ambient
// light also feeds irradiance / PI to the specular lobe by default. For
// a surface with its own reflected radiance that second white reflection
// fills every dark part of the mirror, most visibly on polished nickel.
// Leave GGX, direct lights, shadows and diffuse irradiance intact.
class ProbeLighting extends PhysicalLightingModel {
  indirectRadiance(){}
}

// Use only with materials supplying a prefiltered, directional return.
// The compact car pass already evaluates only the key and diffuse fill.
export class ProbeMetal extends MeshStandardNodeMaterial {
  static get type(){return 'ProbeMetal'}
  setupLightingModel(){return new ProbeLighting()}
}

export class ProbeLacquer extends MeshPhysicalNodeMaterial {
  static get type(){return 'ProbeLacquer'}
  setupLightingModel(){return new ProbeLighting(this.useClearcoat)}
}

export class BrushedTrim extends MeshPhysicalNodeMaterial {
  static get type(){return 'BrushedTrim'}
  setupLightingModel(){return new ProbeLighting(false,false,false,this.useAnisotropy)}
}
