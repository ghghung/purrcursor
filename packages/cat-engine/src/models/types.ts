import type * as THREE from 'three';
import type { CatConfig, Vec3 } from '../types.js';

export interface CatRig3D {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  headGroup: THREE.Group | THREE.Bone;
  earL: THREE.Group | THREE.Bone;
  earR: THREE.Group | THREE.Bone;
  legFL: THREE.Group | THREE.Bone;
  legFR: THREE.Group | THREE.Bone;
  legBL: THREE.Group | THREE.Bone;
  legBR: THREE.Group | THREE.Bone;
  kneeFL: THREE.Group | THREE.Bone;
  kneeFR: THREE.Group | THREE.Bone;
  kneeBL: THREE.Group | THREE.Bone;
  kneeBR: THREE.Group | THREE.Bone;
  pawFL: THREE.Group | THREE.Bone;
  pawFR: THREE.Group | THREE.Bone;
  pawBL: THREE.Group | THREE.Bone;
  pawBR: THREE.Group | THREE.Bone;
  /** Optional seamless SkinnedMesh spine handles */
  pelvisBone?: THREE.Bone;
  midSpineBone?: THREE.Bone;
  chestBone?: THREE.Bone;
  neckBone?: THREE.Bone;
  isSkinned?: boolean;
  legUpperLen: number;
  legLowerLen: number;
  eyesOpenGroup: THREE.Group;
  eyesClosedGroup: THREE.Group;
  eyesHappyGroup: THREE.Group;
  eyesDizzyGroup: THREE.Group;
  mouthMesh: THREE.Mesh;
  whiskersGroup?: THREE.Group;
  /** Default vertical offset from floor to bodyPivot when standing/sitting */
  baseHeight: number;
  /** Default head position relative to bodyPivot in upright seated pose */
  headSeatedPos: Vec3;
  /** Default head position relative to bodyPivot in horizontal quadruped pose */
  headQuadPos: Vec3;
  /** Default leg offsets relative to bodyPivot */
  legBaseY: number;
  legFrontZ: number;
  setColors(config: CatConfig): void;
  updateTail(points3D: Vec3[], radiusScale: number): void;
  dispose(): void;
}

export interface CatModelDefinition {
  id: string;
  createRig(config: CatConfig): CatRig3D;
}
