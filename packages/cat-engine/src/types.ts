export type CatState =
  | 'idle'
  | 'stalk'
  | 'walk'
  | 'run'
  | 'leap'
  | 'swat'
  | 'pounce'
  | 'roll'
  | 'groom'
  | 'yawn'
  | 'nap'
  | 'stretch'
  | 'meow'
  | 'knead'
  | 'startle'
  | 'typing';

export type ManualAction =
  | 'meow'
  | 'roll'
  | 'yawn'
  | 'nap'
  | 'swat'
  | 'pounce'
  | 'stretch'
  | 'groom'
  | 'stalk'
  | 'leap'
  | 'knead'
  | 'startle'
  | 'typing';

export type CoatPattern = 'solid' | 'tabby' | 'tuxedo' | 'calico' | 'siamese';

export type Locale = 'en' | 'vi';

export type CursorToy = 'yarn' | 'laser' | 'bell' | 'tennis' | 'dot';

export interface CatPreset {
  id: string;
  furColor: string;
  secondaryColor: string;
  accentColor?: string;
  eyeColor: string;
  pattern: CoatPattern;
}

export interface CatConfig {
  modelId: string; // 'jiji' | 'doodle' | 'sketch' | 'classic' | 'starry' (extensible via registerCatModel)
  presetId: string;
  furColor: string;
  secondaryColor: string;
  accentColor?: string;
  eyeColor: string;
  pattern: CoatPattern;
  size: number; // 0.5 - 2.0
  speed: number; // 0.5 - 4.0
  showDot: boolean;
  cursorToy: CursorToy;
  clickToMove: boolean;
  hideOsCursor: boolean;
  soundEnabled: boolean;
  volume: number; // 0.0 - 1.0
  customSoundDataUrl: string | null;
  locale: Locale;
  paused: boolean;
  powerSaveEnabled: boolean;
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface FloatingParticle {
  kind: 'z' | 'note' | 'spark' | 'heart' | 'swat-arc' | 'bang' | 'impact-dash' | 'impact-ring';
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  maxAge: number;
  size: number;
  rotation: number;
  text?: string;
}

export interface TailSegment3D {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface CatPhysicsState {
  pos: Vec2;
  vel: Vec2;
  target: Vec2;
  pointer: Vec2;
  facing: number; // 1 = right, -1 = left
  yaw: number;
  targetYaw: number;
  headYaw: number;
  headPitch: number;
  headTilt: number;
  earFold: number;
  sitBlend: number;
  loafBlend: number;
  idleRestTime: number;
  turnBlend: number;
  napBlend: number;
  stretchBlend: number;
  crouchBlend: number;
  furPuff: number; // 0..1 spiky arched back & puffed tail during startle
  yawnAmount: number; // 0..1 wide open yawn mouth
  kneadPhase: number; // alternating paw-pressing phase during knead
  leapProgress: number;
  leapStretch: number;
  landSquash: number;
  moveSpeed: number;
  walkPhase: number;
  stateTime: number;
  totalTime: number;
  bodyTilt: number;
  squashX: number;
  squashY: number;
  headAngle: number;
  earTwitchL: number;
  earTwitchR: number;
  blinkTimer: number;
  blinkAmount: number;
  gazeX: number;
  gazeY: number;
  swatProgress: number;
  swatSide: number; // -1 = left paw, 1 = right paw
  swatImpactSpawned: boolean;
  rollAngle: number; // continuous leading head/shoulder roll angle around spine Z axis
  rollPelvisAngle: number; // elastically lagging pelvis roll angle for corkscrew torsion
  rollTargetAngle: number; // target angle incremented by ±2π on each scroll event
  rollDirection: number;
  rollOrbitAngle: number; // accumulated circle heading angle across consecutive rolls
  rollAnchorX: number; // floor loop start X (cat returns here after ROLLS_PER_CIRCLE rolls)
  rollAnchorY: number; // floor loop start Y
  rollAnchorYaw: number; // heading at start of floor loop
  rollAnchorActive: boolean;
  mouthOpen: number;
  tail3D: TailSegment3D[];
  particles: FloatingParticle[];
  lastClickTime: number;
  toyAngle: number; // cumulative rolling angle of yarn/bell/tennis ball
  zStep: number;
}

export interface StateChangeEvent {
  from: CatState;
  to: CatState;
}

export interface ControllerCallbacks {
  onStateChange?: (state: CatState, previous: CatState) => void;
  onFpsUpdate?: (fps: number) => void;
}
