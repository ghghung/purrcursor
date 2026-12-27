import * as THREE from 'three';
import { getCatModel, type CatRig3D } from './models/index.js';
import { PELVIS_BONE_Y } from './models/skinned-cat.js';
import {
  createImpactDashTexture,
  createImpactRingTexture,
  createShadowTexture,
  createTextSpriteTexture,
  createToyTexture,
} from './models/geometry.js';
import { wrapAngle } from './physics.js';
import type { CatConfig, CatPhysicsState, CatState, CursorToy } from './types.js';

function damp(current: number, target: number, speed: number, dt: number): number {
  const k = 1 - Math.exp(-speed * Math.min(0.05, Math.max(0.001, dt)));
  return current + (target - current) * k;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

/**
 * Analytical 2-bone feline leg IK solver.
 * bendSign = -1 for front legs (backward-pointing elbow, forward forearm — real cat anatomy!)
 * bendSign = +1 for hind legs (forward-pointing knee/stifle, backward lower leg/hock).
 */
export function solveLegIK(
  targetZ: number,
  targetY: number,
  upperLen: number,
  lowerLen: number,
  bendSign: 1 | -1 = 1
): { hipX: number; kneeX: number } {
  const maxReach = (upperLen + lowerLen) * 0.985;
  const minReach = (upperLen + lowerLen) * 0.32;
  const rawD = Math.hypot(targetZ, targetY);
  const d = clamp(rawD, minReach, maxReach);
  const scale = rawD > 0.0001 ? d / rawD : 1;
  const z = targetZ * scale;
  const y = targetY * scale;

  const cosKnee = clamp(
    (d * d - upperLen * upperLen - lowerLen * lowerLen) / (2 * upperLen * lowerLen),
    -0.99,
    0.99
  );
  const phi = Math.acos(cosKnee);
  const kneeX = bendSign * phi;
  const beta = Math.atan2(lowerLen * Math.sin(phi), upperLen + lowerLen * Math.cos(phi));
  const hipX = -Math.atan2(z, -y) - bendSign * beta;
  return { hipX, kneeX };
}

/**
 * Biologically accurate 4-beat lateral feline walk phase offsets:
 * As cycle progresses 0 -> 1, legs lift in exact order:
 *   BR (S-P, Sau Phải) -> FR (T-P, Trước Phải) -> BL (S-T, Sau Trái) -> FL (T-T, Trước Trái)
 * Hind leg on each side ALWAYS steps before the front leg on that same side!
 */
export const WALK_PHASE_OFFSETS = {
  br: 0.0,
  fr: 0.75,
  bl: 0.5,
  fl: 0.25,
} as const;

/**
 * Samples an ultra-fluid C² feline foot trajectory in local leg coordinates (relative to hip).
 * During stance (u < stanceRatio): soft cushioned touchdown & toe-off roll-off, liftWeight = 0.
 * During swing (u >= stanceRatio): gracefully contoured low arc with quintic forward glide.
 */
export function sampleFelineFootPath(
  phase: number,
  stanceRatio: number,
  strideZ: number,
  groundH: number,
  liftH: number
): { z: number; y: number; liftWeight: number; stanceFrac: number; swingFrac: number } {
  const wrapped = ((phase % 1) + 1) % 1;
  if (wrapped < stanceRatio) {
    const t = wrapped / stanceRatio;
    const smoothT = t - Math.sin(t * Math.PI * 2) * 0.045;
    return {
      z: strideZ * (1 - 2 * smoothT),
      y: -groundH,
      liftWeight: 0,
      stanceFrac: t,
      swingFrac: 0,
    };
  }
  const s = (wrapped - stanceRatio) / (1 - stanceRatio);
  const quintic = s * s * s * (s * (s * 6 - 15) + 10);
  const liftWeight = Math.pow(Math.sin(s * Math.PI), 1.15);
  const lift = liftWeight * liftH;
  return {
    z: strideZ * (-1 + 2 * quintic),
    y: -groundH + lift,
    liftWeight,
    stanceFrac: 1,
    swingFrac: s,
  };
}

function solveDynamicPawX(hipX: number, kneeX: number, liftWeight: number): number {
  // Planted on floor: soft cute forward paw curve; lifted in air: straightens seamlessly inline with shin!
  const planted = clamp(-(hipX + kneeX) - 0.62, -0.75, -0.22);
  return planted + (0.12 - planted) * liftWeight;
}

/**
 * Front digitigrade paw articulation (vertical inline -Y bind paw):
 * - Stance: soft cute gentle forward curve on floor.
 * - Swing: straightens smoothly inline with softly curved forearm so no shoe/boot juts out!
 */
function solveFrontPawX(hipX: number, kneeX: number, foot: { liftWeight: number; swingFrac: number }): number {
  const flat = clamp(-(hipX + kneeX) - 0.62, -0.75, -0.22);
  if (foot.liftWeight <= 0.001) return flat;
  const inlineTarget = foot.swingFrac < 0.5
    ? 0.16
    : 0.16 + (-0.28 - 0.16) * ((foot.swingFrac - 0.5) / 0.5);
  return flat + (inlineTarget - flat) * foot.liftWeight;
}

/**
 * Hind digitigrade paw articulation (vertical inline -Y bind paw):
 * - Stance: soft gentle forward curve; push-off (stanceFrac > 0.78) extends smoothly to -0.12.
 * - Swing: sleek streamlined inline paw blending naturally into curved shin (never hooks upward!).
 */
function solveHindPawX(hipX: number, kneeX: number, foot: { liftWeight: number; stanceFrac: number; swingFrac: number }): number {
  const flat = clamp(-(hipX + kneeX) - 0.62, -0.75, -0.22);
  let result = flat;
  if (foot.liftWeight <= 0.001) {
    if (foot.stanceFrac > 0.78) {
      const push = (foot.stanceFrac - 0.78) / 0.22;
      result = flat + (-0.12 - flat) * push;
    }
  } else {
    const swingTarget = foot.swingFrac < 0.65
      ? clamp(0.08 - (hipX + kneeX) * 0.18, -0.35, 0.12)
      : clamp(-0.34 - (hipX + kneeX) * 0.16, -0.58, -0.12);
    result = flat + (swingTarget - flat) * foot.liftWeight;
  }
  return Math.min(result, 1.15 - (hipX + kneeX));
}

/**
 * True 3D WebGL renderer powered by Three.js.
 * Proper horizontal quadruped rig with exponentially damped smooth transitions,
 * seamless exterior-only sticker outlines, and rolling cursor toy sprites.
 */
export class CatRenderer3D {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.OrthographicCamera;
  private readonly stageGroup = new THREE.Group();
  private readonly shadowMesh: THREE.Mesh;
  private readonly shadowTex: THREE.CanvasTexture;
  private readonly toySprite: THREE.Sprite;
  private readonly toyTextures: Record<CursorToy, THREE.CanvasTexture>;
  private readonly particlesGroup = new THREE.Group();
  private readonly spriteTextures: Record<string, THREE.CanvasTexture>;
  private readonly spritePool: THREE.Sprite[] = [];

  private rig: CatRig3D | null = null;
  private currentModelId = '';
  private currentToy: CursorToy = 'yarn';
  private width = 800;
  private height = 600;
  private tailUpdateAccum = 0;
  private bodyBaseY = 0;
  private bodyBasePitch = 0;
  private bodyYawOffset = 0;
  private spineStretch = 0;
  private rollOrbitBlend = 0;

  constructor(canvas: HTMLCanvasElement, initialConfig: CatConfig) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(
      typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1
    );

    this.camera = new THREE.OrthographicCamera(0, 800, 0, -600, -500, 500);
    this.camera.position.set(0, 0, 260);

    // Bright soft porcelain-plush 3-point studio lighting so Snow white fur stays creamy bright!
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xf2f4f8, 1.55);
    const keyLight = new THREE.DirectionalLight(0xfffcf7, 0.48);
    keyLight.position.set(120, 260, 260);
    const rimLight = new THREE.DirectionalLight(0xeef3ff, 0.28);
    rimLight.position.set(-180, 120, -120);
    this.scene.add(hemiLight, keyLight, rimLight);

    // Soft dynamic ground shadow disc
    this.shadowTex = createShadowTexture();
    const shadowGeom = new THREE.PlaneGeometry(66, 30);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
    });
    this.shadowMesh = new THREE.Mesh(shadowGeom, shadowMat);
    this.shadowMesh.renderOrder = -10;
    this.scene.add(this.shadowMesh);

    // Elevated cozy 3D camera feel (~21°)
    this.stageGroup.rotation.x = 0.36;
    this.scene.add(this.stageGroup);

    // Customizable rolling cursor toy sprites (default: cozy coral yarn ball!)
    this.toyTextures = {
      yarn: createToyTexture('yarn'),
      laser: createToyTexture('laser'),
      bell: createToyTexture('bell'),
      tennis: createToyTexture('tennis'),
      dot: createToyTexture('dot'),
    };
    this.currentToy = initialConfig.cursorToy ?? 'yarn';
    const toyMat = new THREE.SpriteMaterial({
      map: this.toyTextures[this.currentToy],
      transparent: true,
      depthTest: false,
    });
    this.toySprite = new THREE.Sprite(toyMat);
    this.toySprite.renderOrder = 999;
    this.scene.add(this.toySprite);

    // Floating particle textures
    this.spriteTextures = {
      z: createTextSpriteTexture('z', '#5c5f69', 'rgba(255,255,255,0.95)'),
      Z: createTextSpriteTexture('Z', '#4d5059', 'rgba(255,255,255,0.95)'),
      '!': createTextSpriteTexture('!', '#e04f4f', 'rgba(255,255,255,0.95)'),
      '♪': createTextSpriteTexture('♪', '#e9b53a', 'rgba(15,15,20,0.6)'),
      '♥': createTextSpriteTexture('♥', '#eb6b82', 'rgba(255,255,255,0.95)'),
      spark: createTextSpriteTexture('✦', '#e9b53a', 'rgba(255,255,255,0.8)'),
      'impact-dash': createImpactDashTexture(),
      'impact-ring': createImpactRingTexture(),
    };
    this.scene.add(this.particlesGroup);

    this.syncModel(initialConfig);
  }

  private syncModel(config: CatConfig): void {
    const toy = config.cursorToy ?? 'yarn';
    if (toy !== this.currentToy) {
      this.currentToy = toy;
      const mat = this.toySprite.material as THREE.SpriteMaterial;
      mat.map = this.toyTextures[toy];
      mat.needsUpdate = true;
    }

    const targetId = config.modelId || 'jiji';
    if (this.rig && this.currentModelId === targetId) {
      this.rig.setColors(config);
      return;
    }
    if (this.rig) {
      this.stageGroup.remove(this.rig.root);
      this.rig.dispose();
    }
    const model = getCatModel(targetId);
    this.rig = model.createRig(config);
    this.currentModelId = model.id;
    this.stageGroup.add(this.rig.root);
    this.tailUpdateAccum = 99;
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.left = 0;
    this.camera.right = this.width;
    this.camera.top = 0;
    this.camera.bottom = -this.height;
    this.camera.updateProjectionMatrix();
  }

  clear(): void {
    this.renderer.clear();
  }

  render(physics: CatPhysicsState, state: CatState, config: CatConfig, dt = 0.016): void {
    this.syncModel(config);
    if (!this.rig) return;

    const safeDt = Math.min(0.05, Math.max(0.001, dt));
    const rig = this.rig;
    const scale = config.size * 0.92;
    const nap = physics.napBlend;
    const cr = physics.crouchBlend;
    const leap = physics.leapStretch;
    const str = physics.stretchBlend;

    const isRollingActive =
      state === 'roll' ||
      Math.abs(physics.rollAngle) > 0.001 ||
      Math.abs(physics.rollPelvisAngle) > 0.001;
    const pelvisRoll = isRollingActive ? physics.rollPelvisAngle : 0;
    this.rollOrbitBlend = damp(this.rollOrbitBlend, isRollingActive ? 1 : 0, 10.0, safeDt);
    const orbitR = 17 * scale * this.rollOrbitBlend;
    const rollOrbitX =
      isRollingActive || this.rollOrbitBlend > 0.002 ? Math.sin(pelvisRoll) * orbitR : 0;
    const rollOrbitY =
      isRollingActive || this.rollOrbitBlend > 0.002
        ? (1 - Math.cos(pelvisRoll)) * orbitR * 0.56
        : 0;

    // Grounded run/walk bob + dramatic true parabolic pounce & leap arcs!
    let hopY = 0;
    if (state === 'leap') {
      const p = physics.leapProgress;
      if (p >= 0.22 && p <= 0.84) {
        const airT = (p - 0.22) / 0.62;
        hopY = 4 * airT * (1 - airT) * 92 * scale;
      }
    } else if (state === 'pounce') {
      const p = physics.swatProgress;
      if (p >= 0.22 && p <= 0.84) {
        const airT = (p - 0.22) / 0.62;
        hopY = 4 * airT * (1 - airT) * 58 * scale;
      }
    } else if (state === 'startle') {
      hopY = Math.sin(Math.min(1, physics.stateTime / 0.42) * Math.PI) * 24 * scale;
    } else if (state === 'run') {
      hopY = Math.max(0, Math.sin(physics.walkPhase)) * 2.2 * scale;
    }

    this.stageGroup.position.set(
      physics.pos.x + rollOrbitX,
      -(physics.pos.y + 8 * scale + rollOrbitY) + hopY,
      0
    );
    this.stageGroup.scale.set(
      scale * physics.squashX,
      scale * physics.squashY,
      scale * (1 + leap * 0.28)
    );

    // Soft dynamic ground shadow
    const shadowScale = Math.max(0.32, 1 - hopY / (145 * scale));
    const shadowStretch = 1 + Math.max(0, this.spineStretch) * 0.42;
    this.shadowMesh.position.set(
      physics.pos.x + rollOrbitX,
      -(physics.pos.y + 10 * scale + rollOrbitY),
      -40
    );
    this.shadowMesh.scale.set(
      scale * shadowScale * (nap > 0.5 ? 1.2 : 1.05 * shadowStretch),
      scale * shadowScale * (nap > 0.5 ? 1.15 : 0.9),
      1
    );

    // Full 360° 3D Yaw rotation + lateral torso twist during high-overhead diagonal swat!
    let targetYawOffset = 0;
    if (state === 'swat') {
      const p = physics.swatProgress;
      const side = physics.swatSide;
      if (p < 0.34) {
        const t = p / 0.34;
        targetYawOffset = side * -0.28 * (1 - (1 - t) * (1 - t));
      } else if (p < 0.48) {
        const t = (p - 0.34) / 0.14;
        targetYawOffset = side * (-0.28 + (0.3 - -0.28) * (t * t));
      } else if (p < 0.64) {
        targetYawOffset = side * 0.3;
      } else {
        const t = (p - 0.64) / 0.36;
        targetYawOffset = side * 0.3 * (1 - t);
      }
    }
    this.bodyYawOffset = damp(this.bodyYawOffset, targetYawOffset, 26, safeDt);
    rig.root.rotation.y =
      physics.yaw + this.bodyYawOffset + (isRollingActive ? pelvisRoll : 0);

    const isSitting =
      state === 'idle' ||
      state === 'typing' ||
      state === 'meow' ||
      state === 'knead' ||
      state === 'groom' ||
      state === 'yawn';

    // ---- Seamless SkinnedMesh 25-bone organic spine animation ----
    if (rig.isSkinned && rig.pelvisBone && rig.midSpineBone && rig.chestBone && rig.neckBone) {
      let targetPelvisY = -1.2;
      let targetPelvisPitch = 0;
      let targetMidPitch = 0;
      let targetChestPitch = 0;
      let targetNeckPitch = 0;
      let targetMidYaw = 0;
      let targetChestYaw = 0;
      let targetNeckYaw = 0;
      let targetHeadExtraYaw = 0;
      let targetMidRoll = 0;
      let targetChestRoll = 0;
      let targetNeckRoll = 0;
      let targetHeadRoll = 0;
      let targetBodySX = 1;
      let targetBodySY = 1;
      let targetBodySZ = 1;
      let targetSpineStretch = 0;

      const rollTwist = isRollingActive
        ? clamp(wrapAngle(physics.rollAngle - physics.rollPelvisAngle), -1.12, 1.12)
        : 0;
      const rollSupine = isRollingActive ? 0.5 * (1 - Math.cos(pelvisRoll)) : 0;
      const rollSupineEnv = isRollingActive
        ? Math.min(1, 0.65 * (1 - Math.cos(physics.rollAngle)) + 0.65 * (1 - Math.cos(pelvisRoll)))
        : 0;
      const rollDir = physics.rollDirection || 1;
      if (isRollingActive) {
        targetMidRoll = 0.34 * rollTwist;
        targetChestRoll = 0.32 * rollTwist;
        targetNeckRoll = 0.2 * rollTwist;
        targetHeadRoll = 0.14 * rollTwist;
      }

      const sit = physics.sitBlend;
      const loaf = physics.loafBlend;
      const restSum = sit + loaf;
      const restW = Math.min(1, restSum);
      const loafFrac = restSum > 0.0001 ? loaf / restSum : 0;
      const yawDiffNow = wrapAngle(physics.targetYaw - physics.yaw);
      const dxPtr = physics.pointer.x - physics.pos.x;
      const dyPtr = physics.pointer.y - physics.pos.y;
      const aimError =
        Math.hypot(dxPtr, dyPtr) > 5 ? wrapAngle(Math.atan2(dxPtr, dyPtr) - physics.yaw) : 0;

      if (isSitting) {
        const sitPY = -1.8;
        const loafPY = -3.2;
        const turnBob =
          physics.turnBlend > 0.04 && restW < 0.35
            ? Math.abs(Math.sin(physics.walkPhase)) * 0.5 * physics.turnBlend
            : 0;
        targetPelvisY =
          -0.8 * (1 - restW) + (sitPY + (loafPY - sitPY) * loafFrac) * restW + turnBob;
        targetPelvisPitch = (-0.38 + (-0.14 - -0.38) * loafFrac) * restW;
        targetMidPitch = (-0.26 + (-0.12 - -0.26) * loafFrac) * restW;
        targetChestPitch = (-0.18 + (-0.1 - -0.18) * loafFrac) * restW;
        targetNeckPitch = (0.48 + (0.26 - 0.48) * loafFrac) * restW;

        if (physics.turnBlend > 0.04 && restW < 0.35) {
          // Graceful Purr-and-turn C-curve spine bend leading into the turn!
          const turnLead = clamp(yawDiffNow, -1, 1) * physics.turnBlend;
          targetMidYaw = turnLead * 0.18;
          targetChestYaw = turnLead * 0.22;
          targetNeckYaw = turnLead * 0.26;
        }
      } else if (state === 'walk' || state === 'stalk') {
        // Sleek extended low hunter creep (identical crouch for slow stalk and fast walk!)
        targetSpineStretch = 0.44;
        targetPelvisY = -2.6;
        targetPelvisPitch = 0.08;
        targetMidPitch = 0.14;
        targetChestPitch = 0.26;
        targetNeckPitch = 0.78;
        targetMidYaw = clamp(aimError * 0.14, -0.15, 0.15);
        targetChestYaw = clamp(aimError * 0.18, -0.18, 0.18);
        targetNeckYaw = clamp(aimError * 0.22, -0.22, 0.22);
      } else if (state === 'run') {
        // Dynamic cheetah-like accordion gallop (coils ~1.04x, stretches out to 1.68x on every stride!)
        const ext = Math.sin(physics.walkPhase);
        targetSpineStretch = 0.36 + ext * 0.32;
        targetPelvisY = -0.8 - ext * 0.6;
        targetPelvisPitch = ext * 0.14;
        targetMidPitch = -ext * 0.24;
        targetChestPitch = -ext * 0.18;
        targetNeckPitch = ext * 0.22;
      } else if (state === 'nap') {
        // Restore cuter low plump cozy sleeping dumpling — curl toward viewer on BOTH sides!
        const breath = Math.sin(physics.totalTime * 2.1) * 0.03;
        const napCurlDir = physics.facing >= 0 ? 1 : -1;
        targetPelvisY = -6.0;
        targetPelvisPitch = 0.08;
        targetMidPitch = 0.14;
        targetChestPitch = 0.24;
        targetNeckPitch = 0.34;
        targetMidYaw = 0.16 * napCurlDir;
        targetChestYaw = 0.18 * napCurlDir;
        targetNeckYaw = 0.12 * napCurlDir;
        targetHeadExtraYaw = 0.06 * napCurlDir;
        targetBodySX = 1.14 + breath;
        targetBodySY = 0.74 - breath * 0.4;
        targetBodySZ = 1.02 + breath * 0.3;
      } else if (state === 'stretch') {
        // Dramatic > 2x liquid-cat morning yoga stretch (pelvis-to-chest spine 2.35x)!
        const s = physics.stretchBlend;
        targetSpineStretch = 1.35 * s;
        targetPelvisY = -1.2 - 1.0 * s;
        targetPelvisPitch = 0.3 * s;
        targetMidPitch = 0.16 * s;
        targetChestPitch = -0.34 * s;
        targetNeckPitch = -0.14 * s;
      } else if (state === 'startle') {
        // Classic arched Halloween-cat spine!
        targetPelvisY = 0.4;
        targetMidPitch = -0.4;
        targetChestPitch = 0.36;
        targetNeckPitch = -0.1;
      } else if (state === 'swat') {
        const p = physics.swatProgress;
        if (p < 0.34) {
          const t = p / 0.34;
          const easeOut = 1 - (1 - t) * (1 - t);
          targetPelvisY = -1.0;
          targetPelvisPitch = -0.22 * easeOut;
          targetMidPitch = -0.14 * easeOut;
          targetChestPitch = -0.1 * easeOut;
          targetNeckPitch = 0.28 * easeOut;
        } else if (p < 0.48) {
          const t = (p - 0.34) / 0.14;
          const snap = t * t;
          targetPelvisY = -1.0 - 1.4 * snap;
          targetPelvisPitch = -0.22 + (0.14 - -0.22) * snap;
          targetMidPitch = -0.14 + (0.1 - -0.14) * snap;
          targetChestPitch = -0.1 + (0.12 - -0.1) * snap;
          targetNeckPitch = 0.28 - 0.42 * snap;
        } else if (p < 0.64) {
          targetPelvisY = -2.4;
          targetPelvisPitch = 0.14;
          targetMidPitch = 0.1;
          targetChestPitch = 0.12;
          targetNeckPitch = -0.14;
        } else {
          const t = (p - 0.64) / 0.36;
          const ease = 1 - (1 - t) * (1 - t);
          targetPelvisY = -2.4 * (1 - ease) - 1.0 * ease;
          targetPelvisPitch = 0.14 * (1 - ease);
          targetMidPitch = 0.1 * (1 - ease);
          targetChestPitch = 0.12 * (1 - ease);
          targetNeckPitch = -0.14 * (1 - ease);
        }
      } else if (state === 'pounce') {
        const p = physics.swatProgress;
        if (p < 0.22) {
          targetSpineStretch = -0.06;
          targetPelvisY = -3.8;
          targetPelvisPitch = 0.14;
          targetMidPitch = 0.08;
        } else if (p < 0.84) {
          const airT = (p - 0.22) / 0.62;
          targetSpineStretch = 0.68 * Math.sin(airT * Math.PI);
          targetPelvisY = 0.8;
          targetPelvisPitch = -0.28 * Math.cos(airT * Math.PI);
          targetMidPitch = -0.1;
        } else {
          targetSpineStretch = 0.05;
          targetPelvisY = -2.4;
          targetPelvisPitch = 0.12;
        }
      } else if (state === 'leap') {
        const p = physics.leapProgress;
        if (p < 0.22) {
          targetSpineStretch = -0.08;
          targetPelvisY = -4.2;
          targetPelvisPitch = 0.16;
          targetMidPitch = 0.1;
        } else if (p < 0.84) {
          const airT = (p - 0.22) / 0.62;
          const arc = Math.sin(airT * Math.PI);
          const tangent = Math.cos(airT * Math.PI);
          targetSpineStretch = 0.78 * arc;
          targetPelvisY = 0.8;
          targetPelvisPitch = -0.42 * tangent;
          targetMidPitch = -0.16 * tangent - 0.08 * arc;
          targetChestPitch = -0.08 * tangent;
        } else {
          targetSpineStretch = 0.04;
          targetPelvisY = -2.6;
          targetPelvisPitch = 0.12;
        }
      } else if (state === 'roll') {
        // Real-cat corkscrew barrel roll: curl chest & head ventrally (up off the floor when belly-up!)
        targetPelvisY = -1.6;
        targetPelvisPitch = 0.04 + 0.14 * rollSupineEnv;
        targetMidPitch = 0.08 + 0.22 * rollSupineEnv;
        targetChestPitch = 0.14 + 0.24 * rollSupineEnv;
        targetNeckPitch = 0.36 + 0.28 * rollSupineEnv;
        targetMidYaw = rollDir * 0.14 * rollSupine;
        targetChestYaw = rollDir * 0.16 * rollSupine;
        targetNeckYaw = rollDir * 0.14 * rollSupine;
        targetHeadExtraYaw = rollDir * 0.1 * rollSupine;
        targetBodySX = 1.04;
        targetBodySY = 0.94;
        targetBodySZ = 0.98;
      }

      const poseSpeed =
        state === 'nap'
          ? 5.0
          : state === 'swat' || state === 'pounce'
            ? 28.0
            : state === 'run'
              ? 18.0
              : state === 'roll'
                ? 20.0
                : isSitting
                  ? 6.5
                  : 9.5;

      const bodySX = damp(rig.bodyPivot.scale.x, targetBodySX, poseSpeed, safeDt);
      const bodySY = damp(rig.bodyPivot.scale.y, targetBodySY, poseSpeed, safeDt);
      const bodySZ = damp(rig.bodyPivot.scale.z, targetBodySZ, poseSpeed, safeDt);
      rig.bodyPivot.scale.set(bodySX, bodySY, bodySZ);
      rig.bodyPivot.rotation.x = 0;

      // Update pelvis Y first so barrel-roll pivot matches the actual torso centerline height
      rig.pelvisBone.position.y = damp(
        rig.pelvisBone.position.y,
        PELVIS_BONE_Y + targetPelvisY,
        poseSpeed,
        safeDt
      );

      // Exact center-of-mass pivot compensation around actual horizontal spine centerline
      const rollR = (rig.pelvisBone.position.y - 1.5) * bodySY;
      const hipRoll =
        state === 'walk' || state === 'stalk' ? Math.sin(physics.walkPhase) * 0.02 : 0;
      const turnSway =
        isSitting && physics.turnBlend > 0.04 && restW < 0.35
          ? clamp(yawDiffNow, -1, 1) * 0.055 * physics.turnBlend
          : 0;
      rig.bodyPivot.rotation.z = pelvisRoll + hipRoll + turnSway;
      rig.bodyPivot.position.x = pelvisRoll !== 0 ? rollR * Math.sin(pelvisRoll) : 0;
      rig.bodyPivot.position.y = pelvisRoll !== 0 ? rollR * (1 - Math.cos(pelvisRoll)) : 0;
      rig.bodyPivot.position.z = 0;

      // Animate organic 4-bone spine chain + longitudinal liquid-cat stretch (pure Z translation keeps head/legs 100% undistorted!)
      this.spineStretch = damp(
        this.spineStretch,
        targetSpineStretch,
        state === 'run' ? 18 : 11,
        safeDt
      );
      const ss = this.spineStretch;
      rig.pelvisBone.position.z = -7.2 - 6.3 * ss;
      rig.midSpineBone.position.z = 6.0 * (1 + ss);
      rig.chestBone.position.z = 6.6 * (1 + ss);
      rig.neckBone.position.z = 1.4 + Math.max(0, ss) * 1.6;
      rig.pelvisBone.rotation.x = damp(rig.pelvisBone.rotation.x, targetPelvisPitch, poseSpeed, safeDt);
      rig.midSpineBone.rotation.x = damp(rig.midSpineBone.rotation.x, targetMidPitch, poseSpeed, safeDt);
      rig.chestBone.rotation.x = damp(rig.chestBone.rotation.x, targetChestPitch, poseSpeed, safeDt);
      rig.neckBone.rotation.x = damp(rig.neckBone.rotation.x, targetNeckPitch, poseSpeed, safeDt);
      rig.midSpineBone.rotation.y = damp(rig.midSpineBone.rotation.y, targetMidYaw, poseSpeed, safeDt);
      rig.chestBone.rotation.y = damp(rig.chestBone.rotation.y, targetChestYaw, poseSpeed, safeDt);
      rig.neckBone.rotation.y = damp(rig.neckBone.rotation.y, targetNeckYaw, poseSpeed, safeDt);
      const twistSpeed = state === 'roll' ? 22.0 : 12.0;
      rig.midSpineBone.rotation.z = damp(rig.midSpineBone.rotation.z, targetMidRoll, twistSpeed, safeDt);
      rig.chestBone.rotation.z = damp(rig.chestBone.rotation.z, targetChestRoll, twistSpeed, safeDt);
      rig.neckBone.rotation.z = damp(rig.neckBone.rotation.z, targetNeckRoll, twistSpeed, safeDt);

      // Keep headGroup strictly at its exact bind offset (0, 5.0, 1.0) so neck never stretches!
      rig.headGroup.position.set(0, 5.0, 1.0);
      const totalSpinePitch =
        rig.pelvisBone.rotation.x +
        rig.midSpineBone.rotation.x +
        rig.chestBone.rotation.x +
        rig.neckBone.rotation.x;
      const napLookUp = state === 'nap' ? -0.36 : 0;
      let swatHeadPitch = 0;
      if (state === 'swat') {
        const p = physics.swatProgress;
        if (p < 0.34) swatHeadPitch = -0.18 * (p / 0.34);
        else if (p < 0.64) swatHeadPitch = 0.2;
        else swatHeadPitch = 0.2 * (1 - (p - 0.64) / 0.36);
      }
      const groomPitch = state === 'groom' ? 0.32 : 0;
      const groomYaw = state === 'groom' ? -0.24 : 0;
      const groomTilt = state === 'groom' ? 0.2 : 0;
      const headBob = state === 'typing' ? Math.sin(physics.totalTime * 6.5) * 0.08 : 0;
      const isProwling = state === 'walk' || state === 'stalk';
      const targetSkinnedHeadPitch =
        state === 'roll'
          ? -totalSpinePitch * (0.78 - 0.58 * rollSupineEnv)
          : isProwling
            ? -totalSpinePitch + 0.12 + headBob
            : -totalSpinePitch * 0.85 +
              physics.headPitch -
              physics.yawnAmount * 0.3 +
              napLookUp +
              swatHeadPitch +
              groomPitch +
              headBob;
      const spineYawSum =
        rig.midSpineBone.rotation.y + rig.chestBone.rotation.y + rig.neckBone.rotation.y;
      const targetSkinnedHeadYaw = isProwling
        ? clamp(aimError - spineYawSum, -0.36, 0.36)
        : physics.headYaw * 0.72 + targetHeadExtraYaw + groomYaw;
      rig.headGroup.rotation.set(
        damp(rig.headGroup.rotation.x, targetSkinnedHeadPitch, state === 'roll' ? 22 : 11, safeDt),
        damp(rig.headGroup.rotation.y, targetSkinnedHeadYaw, 11, safeDt),
        damp(
          rig.headGroup.rotation.z,
          isRollingActive ? targetHeadRoll : physics.headTilt + groomTilt,
          state === 'roll' ? 22 : 10,
          safeDt
        )
      );

      // Smooth airplane ears & twitch around exact bind orientation (0, 0, 0)
      const fold = physics.earFold;
      const earTargetX =
        state === 'nap'
          ? 0.14
          : state === 'roll'
            ? -0.1 + 0.34 * rollSupineEnv
            : isProwling
              ? 0.18 - fold * 0.32
              : -fold * 0.38;
      const earTargetZ =
        state === 'nap'
          ? 0.24
          : state === 'roll'
            ? 0.2 + 0.24 * rollSupineEnv
            : fold * 0.48;
      rig.earL.rotation.set(
        damp(rig.earL.rotation.x, earTargetX, 12, safeDt),
        0,
        damp(rig.earL.rotation.z, earTargetZ + physics.earTwitchL * 0.22, 12, safeDt)
      );
      rig.earR.rotation.set(
        damp(rig.earR.rotation.x, earTargetX, 12, safeDt),
        0,
        damp(rig.earR.rotation.z, -earTargetZ - physics.earTwitchR * 0.22, 12, safeDt)
      );

      // ---- Smooth Articulated 4-Leg 2-Bone IK Kinematics (scale clamped to [0.76, 1.0]) ----
      const L1 = rig.legUpperLen;
      const L2 = rig.legLowerLen;
      const totalLen = L1 + L2;
      const cycle = physics.walkPhase / (Math.PI * 2);

      let flX = 0;
      let frX = 0;
      let blX = 0;
      let brX = 0;
      let flK = -0.14;
      let frK = -0.14;
      let blK = 0.2;
      let brK = 0.2;
      let flP = -0.2;
      let frP = -0.2;
      let blP = -0.2;
      let brP = -0.2;
      let flZ = 0;
      let frZ = 0;
      let blZ = 0;
      let brZ = 0;
      let frontLegScaleY = 1.0;
      let hindLegScaleY = 1.0;
      let zigZagRoll = 0;
      let zigZagShiftX = 0;

      if (state === 'walk' || state === 'stalk') {
        const stance = 0.76;
        const strideZ = totalLen * 0.4;
        const groundH = totalLen * 0.74;
        const liftH = totalLen * 0.14;
        const pBR = sampleFelineFootPath(cycle + WALK_PHASE_OFFSETS.br, stance, strideZ, groundH, liftH);
        const pFR = sampleFelineFootPath(cycle + WALK_PHASE_OFFSETS.fr, stance, strideZ, groundH, liftH);
        const pBL = sampleFelineFootPath(cycle + WALK_PHASE_OFFSETS.bl, stance, strideZ, groundH, liftH);
        const pFL = sampleFelineFootPath(cycle + WALK_PHASE_OFFSETS.fl, stance, strideZ, groundH, liftH);
        const ikBR = solveLegIK(pBR.z, pBR.y, L1, L2, 1);
        const ikFR = solveLegIK(pFR.z, pFR.y, L1, L2, -1);
        const ikBL = solveLegIK(pBL.z, pBL.y, L1, L2, 1);
        const ikFL = solveLegIK(pFL.z, pFL.y, L1, L2, -1);
        brX = ikBR.hipX; brK = ikBR.kneeX; brP = solveHindPawX(brX, brK, pBR);
        frX = ikFR.hipX; frK = ikFR.kneeX; frP = solveFrontPawX(frX, frK, pFR);
        blX = ikBL.hipX; blK = ikBL.kneeX; blP = solveHindPawX(blX, blK, pBL);
        flX = ikFL.hipX; flK = ikFL.kneeX; flP = solveFrontPawX(flX, flK, pFL);
        const leftSup = (1 - pBL.liftWeight) + (1 - pFL.liftWeight);
        const rightSup = (1 - pBR.liftWeight) + (1 - pFR.liftWeight);
        zigZagRoll = (rightSup - leftSup) * 0.025;
        zigZagShiftX = (rightSup - leftSup) * 0.28;
      } else if (state === 'run') {
        const stance = 0.42;
        const strideZ = totalLen * 0.62;
        const groundH = totalLen * 0.86;
        const liftH = totalLen * 0.34;
        const pFL = sampleFelineFootPath(cycle + 0.0, stance, strideZ, groundH, liftH);
        const pFR = sampleFelineFootPath(cycle + 0.1, stance, strideZ, groundH, liftH);
        const pBL = sampleFelineFootPath(cycle + 0.5, stance, strideZ, groundH, liftH);
        const pBR = sampleFelineFootPath(cycle + 0.6, stance, strideZ, groundH, liftH);
        const ikFL = solveLegIK(pFL.z, pFL.y, L1, L2, -1);
        const ikFR = solveLegIK(pFR.z, pFR.y, L1, L2, -1);
        const ikBL = solveLegIK(pBL.z, pBL.y, L1, L2, 1);
        const ikBR = solveLegIK(pBR.z, pBR.y, L1, L2, 1);
        flX = ikFL.hipX; flK = ikFL.kneeX; flP = solveDynamicPawX(flX, flK, pFL.liftWeight);
        frX = ikFR.hipX; frK = ikFR.kneeX; frP = solveDynamicPawX(frX, frK, pFR.liftWeight);
        blX = ikBL.hipX; blK = ikBL.kneeX; blP = solveDynamicPawX(blX, blK, pBL.liftWeight);
        brX = ikBR.hipX; brK = ikBR.kneeX; brP = solveDynamicPawX(brX, brK, pBR.liftWeight);
      } else if (isSitting) {
        const turn = physics.turnBlend;
        let stFlX = 0.16; let stFrX = 0.16; let stFlK = -0.28; let stFrK = -0.28;
        let stFlP = -0.35; let stFrP = -0.35;
        let stBlX = -0.18; let stBrX = -0.18; let stBlK = 0.34; let stBrK = 0.34;
        let stBlP = -0.38; let stBrP = -0.38;

        if (sit < 0.35 && loaf < 0.25 && turn > 0.04) {
          const stance = 0.68;
          const strideZ = totalLen * 0.25 * turn;
          const groundH = totalLen * 0.9;
          const liftH = totalLen * 0.14 * turn;
          const pFL = sampleFelineFootPath(cycle + 0.0, stance, strideZ, groundH, liftH);
          const pBR = sampleFelineFootPath(cycle + 0.0, stance, strideZ, groundH, liftH);
          const pFR = sampleFelineFootPath(cycle + 0.5, stance, strideZ, groundH, liftH);
          const pBL = sampleFelineFootPath(cycle + 0.5, stance, strideZ, groundH, liftH);
          const ikBR = solveLegIK(pBR.z, pBR.y, L1, L2, 1);
          const ikFR = solveLegIK(pFR.z, pFR.y, L1, L2, -1);
          const ikBL = solveLegIK(pBL.z, pBL.y, L1, L2, 1);
          const ikFL = solveLegIK(pFL.z, pFL.y, L1, L2, -1);
          stBrX += (ikBR.hipX - stBrX) * turn; stBrK += (ikBR.kneeX - stBrK) * turn;
          stBrP += (solveHindPawX(ikBR.hipX, ikBR.kneeX, pBR) - stBrP) * turn;
          stFrX += (ikFR.hipX - stFrX) * turn; stFrK += (ikFR.kneeX - stFrK) * turn;
          stFrP += (solveFrontPawX(ikFR.hipX, ikFR.kneeX, pFR) - stFrP) * turn;
          stBlX += (ikBL.hipX - stBlX) * turn; stBlK += (ikBL.kneeX - stBlK) * turn;
          stBlP += (solveHindPawX(ikBL.hipX, ikBL.kneeX, pBL) - stBlP) * turn;
          stFlX += (ikFL.hipX - stFlX) * turn; stFlK += (ikFL.kneeX - stFlK) * turn;
          stFlP += (solveFrontPawX(ikFL.hipX, ikFL.kneeX, pFL) - stFlP) * turn;
        }

        // Seated targets: softly curved grounded front legs, folded hind haunches
        const sitFlX = 0.8; const sitFrX = 0.8; const sitFlK = -0.06; const sitFrK = -0.06;
        const sitFlP = -0.52; const sitFrP = -0.52; const sitFlZ = 0.05; const sitFrZ = -0.05;
        const sitBlX = -0.68; const sitBrX = -0.68; const sitBlK = 1.76; const sitBrK = 1.76;
        const sitBlP = -0.65; const sitBrP = -0.65;

        // Proud Sphinx Loaf ("nửa ngồi nửa nằm"): forearms folded forward cleanly along floor!
        const loafFlX = 0.46; const loafFrX = 0.46; const loafFlK = -1.68; const loafFrK = -1.68;
        const loafFlP = -0.22; const loafFrP = -0.22; const loafFlZ = 0.2; const loafFrZ = -0.2;
        const loafBlX = -0.82; const loafBrX = -0.82; const loafBlK = 1.95; const loafBrK = 1.95;
        const loafBlP = -0.65; const loafBrP = -0.65;

        const rFlX = sitFlX + (loafFlX - sitFlX) * loafFrac;
        const rFrX = sitFrX + (loafFrX - sitFrX) * loafFrac;
        const rFlK = sitFlK + (loafFlK - sitFlK) * loafFrac;
        const rFrK = sitFrK + (loafFrK - sitFrK) * loafFrac;
        const rFlP = sitFlP + (loafFlP - sitFlP) * loafFrac;
        const rFrP = sitFrP + (loafFrP - sitFrP) * loafFrac;
        const rFlZ = sitFlZ + (loafFlZ - sitFlZ) * loafFrac;
        const rFrZ = sitFrZ + (loafFrZ - sitFrZ) * loafFrac;
        const rBlX = sitBlX + (loafBlX - sitBlX) * loafFrac;
        const rBrX = sitBrX + (loafBrX - sitBrX) * loafFrac;
        const rBlK = sitBlK + (loafBlK - sitBlK) * loafFrac;
        const rBrK = sitBrK + (loafBrK - sitBrK) * loafFrac;
        const rBlP = sitBlP + (loafBlP - sitBlP) * loafFrac;
        const rBrP = sitBrP + (loafBrP - sitBrP) * loafFrac;

        frontLegScaleY = 1.0;
        hindLegScaleY = 1.0 - (0.14 + 0.08 * loafFrac) * restW;
        flX = stFlX + (rFlX - stFlX) * restW; frX = stFrX + (rFrX - stFrX) * restW;
        flK = stFlK + (rFlK - stFlK) * restW; frK = stFrK + (rFrK - stFrK) * restW;
        flP = stFlP + (rFlP - stFlP) * restW; frP = stFrP + (rFrP - stFrP) * restW;
        flZ = rFlZ * restW; frZ = rFrZ * restW;
        blX = stBlX + (rBlX - stBlX) * restW; brX = stBrX + (rBrX - stBrX) * restW;
        blK = stBlK + (rBlK - stBlK) * restW; brK = stBrK + (rBrK - stBrK) * restW;
        blP = stBlP + (rBlP - stBlP) * restW; brP = stBrP + (rBrP - stBrP) * restW;

        if (state === 'knead') {
          const kL = Math.sin(physics.kneadPhase);
          flX += kL * 0.28; frX -= kL * 0.28;
          flK = -0.18 - Math.max(0, kL) * 0.45;
          frK = -0.18 - Math.max(0, -kL) * 0.45;
        } else if (state === 'groom') {
          frX = -0.95 + Math.sin(physics.totalTime * 9) * 0.14;
          frK = -1.2 + Math.sin(physics.totalTime * 9) * 0.16;
          frP = 0.2;
          frZ = -0.28;
        }
      } else if (state === 'leap') {
        const p = physics.leapProgress;
        if (p < 0.22) {
          flX = -0.62; frX = -0.62; flK = -0.72; frK = -0.72;
          blX = -0.86; brX = -0.86; blK = 1.05; brK = 1.05;
          frontLegScaleY = 0.86; hindLegScaleY = 0.86;
        } else if (p < 0.84) {
          const airT = (p - 0.22) / 0.62;
          const fReach = -1.45 + 0.57 * airT;
          const hKick = 1.1 - 0.75 * airT * airT;
          flX = fReach; frX = fReach; flK = -0.12; frK = -0.12; flP = 0.2; frP = 0.2;
          blX = hKick; brX = hKick; blK = 0.16 + 0.24 * airT; brK = 0.16 + 0.24 * airT;
          blP = 0.22; brP = 0.22;
        } else {
          flX = -0.35; frX = -0.35; flK = -0.45; frK = -0.45;
          blX = 0.08; brX = 0.08; blK = 0.48; brK = 0.48;
        }
      } else if (state === 'stretch') {
        const s = physics.stretchBlend;
        flX = -1.38 * s; frX = -1.38 * s; flK = -0.08 * s; frK = -0.08 * s;
        flP = -0.15 * s; frP = -0.15 * s;
        blX = 0.38 * s; brX = 0.38 * s; blK = 0.18 * s; brK = 0.18 * s;
        blP = -0.48 * s; brP = -0.48 * s;
      } else if (state === 'swat') {
        const p = physics.swatProgress;
        let swing = 0; let wrist = -0.16; let pawAng = 0.15; let across = 0;
        if (p < 0.34) {
          const t = p / 0.34; const easeOut = 1 - (1 - t) * (1 - t);
          swing = -2.35 * easeOut; wrist = -0.28 * easeOut; across = 0.7 * easeOut;
        } else if (p < 0.48) {
          const t = (p - 0.34) / 0.14; const snap = t * t;
          swing = -2.35 + (-1.05 - -2.35) * snap; wrist = -0.28 + (-0.04 - -0.28) * snap;
          pawAng = 0.15 - 0.42 * snap; across = 0.7 + (-0.48 - 0.7) * snap;
        } else if (p < 0.64) {
          swing = -1.05; wrist = -0.04; pawAng = -0.27; across = -0.48;
        } else {
          const t = (p - 0.64) / 0.36; const ease = 1 - (1 - t) * (1 - t);
          swing = -1.05 * (1 - ease); wrist = -0.04 - 0.12 * ease; across = -0.48 * (1 - ease);
        }
        flX = 0.14; frX = 0.14; flK = -0.18; frK = -0.18;
        blX = 0.08; brX = 0.08; blK = 0.24; brK = 0.24;
        if (physics.swatSide < 0) {
          flX = swing; flK = wrist; flP = pawAng; flZ = -across;
        } else {
          frX = swing; frK = wrist; frP = pawAng; frZ = across;
        }
      } else if (state === 'pounce') {
        const p = physics.swatProgress;
        if (p < 0.22) {
          flX = -0.55; frX = -0.55; flK = -0.6; frK = -0.6;
          blX = -0.82; brX = -0.82; blK = 0.96; brK = 0.96;
          frontLegScaleY = 0.9; hindLegScaleY = 0.9;
        } else if (p < 0.84) {
          flX = -1.2; frX = -1.2; flK = -0.1; frK = -0.1; flP = 0.18; frP = 0.18;
          blX = 0.92; brX = 0.92; blK = 0.16; brK = 0.16; blP = 0.2; brP = 0.2;
        } else {
          flX = -0.68; frX = -0.68; flK = -0.28; frK = -0.28;
          blX = 0.12; brX = 0.12; blK = 0.42; brK = 0.42;
        }
      } else if (state === 'nap') {
        // Tuck cozy sleeping paws cleanly underneath the low plump dumpling
        frontLegScaleY = 0.65;
        hindLegScaleY = 0.65;
        flX = 0.75; frX = 0.75; flK = -2.15; frK = -2.15; flP = -0.1; frP = -0.1;
        flZ = 0.26; frZ = -0.26;
        blX = -0.95; brX = -0.95; blK = 2.25; brK = 2.25; blP = -0.7; brP = -0.7;
      } else if (state === 'roll') {
        // Soft real-cat bunny-paw curl & asymmetric hind push-off / belly-up splay!
        frontLegScaleY = 0.74;
        hindLegScaleY = 0.74;
        const twistShift = clamp(rollTwist, -1, 1);
        const sideAsym = Math.sin(pelvisRoll) * rollDir;
        flX = 0.52 - 0.36 * rollSupineEnv + 0.14 * twistShift;
        frX = 0.52 - 0.36 * rollSupineEnv - 0.14 * twistShift;
        flK = -1.5;
        frK = -1.5;
        flP = 0.65;
        frP = 0.65;
        flZ = 0.22 + 0.08 * twistShift;
        frZ = -0.22 + 0.08 * twistShift;
        blX = -0.68 - 0.1 * rollSupineEnv + 0.18 * sideAsym;
        brX = -0.68 - 0.1 * rollSupineEnv - 0.18 * sideAsym;
        blK = 1.58 - 0.22 * sideAsym;
        brK = 1.58 + 0.22 * sideAsym;
        blP = -0.4;
        brP = -0.4;
        blZ = -0.18 * rollSupine;
        brZ = 0.18 * rollSupine;
      }

      const legSpeed =
        state === 'swat' || state === 'pounce'
          ? 48.0
          : state === 'run'
            ? 26.0
            : state === 'walk' || state === 'stalk'
              ? 20.0
              : state === 'roll'
                ? 18.0
                : isSitting
                  ? 8.5
                  : 11.0;

      rig.legFL.rotation.x = damp(rig.legFL.rotation.x, flX, legSpeed, safeDt);
      rig.legFR.rotation.x = damp(rig.legFR.rotation.x, frX, legSpeed, safeDt);
      rig.legBL.rotation.x = damp(rig.legBL.rotation.x, blX, legSpeed, safeDt);
      rig.legBR.rotation.x = damp(rig.legBR.rotation.x, brX, legSpeed, safeDt);
      rig.kneeFL.rotation.x = damp(rig.kneeFL.rotation.x, flK, legSpeed, safeDt);
      rig.kneeFR.rotation.x = damp(rig.kneeFR.rotation.x, frK, legSpeed, safeDt);
      rig.kneeBL.rotation.x = damp(rig.kneeBL.rotation.x, blK, legSpeed, safeDt);
      rig.kneeBR.rotation.x = damp(rig.kneeBR.rotation.x, brK, legSpeed, safeDt);
      rig.pawFL.rotation.x = damp(rig.pawFL.rotation.x, flP, legSpeed, safeDt);
      rig.pawFR.rotation.x = damp(rig.pawFR.rotation.x, frP, legSpeed, safeDt);
      rig.pawBL.rotation.x = damp(rig.pawBL.rotation.x, blP, legSpeed, safeDt);
      rig.pawBR.rotation.x = damp(rig.pawBR.rotation.x, brP, legSpeed, safeDt);
      rig.legFL.rotation.z = damp(rig.legFL.rotation.z, flZ, legSpeed, safeDt);
      rig.legFR.rotation.z = damp(rig.legFR.rotation.z, frZ, legSpeed, safeDt);
      rig.legBL.rotation.z = damp(rig.legBL.rotation.z, blZ, legSpeed, safeDt);
      rig.legBR.rotation.z = damp(rig.legBR.rotation.z, brZ, legSpeed, safeDt);

      const legScaleSpeed = state === 'roll' ? 14.0 : 9.0;
      const frontLs = damp(rig.legFL.scale.y, frontLegScaleY, legScaleSpeed, safeDt);
      const hindLs = damp(rig.legBL.scale.y, hindLegScaleY, legScaleSpeed, safeDt);
      rig.legFL.scale.y = frontLs; rig.legFR.scale.y = frontLs;
      rig.legBL.scale.y = hindLs; rig.legBR.scale.y = hindLs;

      if (state === 'walk' || state === 'stalk') {
        rig.bodyPivot.rotation.z += zigZagRoll;
        rig.bodyPivot.position.x += zigZagShiftX;
      }

      // Facial expressions & tail bone rotations
      const isDizzy = state === 'roll' && rig.eyesDizzyGroup.children.length > 0;
      const isHappy = state === 'knead';
      const isClosed = state === 'nap' || state === 'yawn' || physics.blinkAmount > 0.72;
      rig.eyesDizzyGroup.visible = isDizzy;
      rig.eyesHappyGroup.visible = !isDizzy && isHappy;
      rig.eyesClosedGroup.visible = !isDizzy && !isHappy && isClosed;
      rig.eyesOpenGroup.visible = !isDizzy && !isHappy && !isClosed;
      if (rig.eyesOpenGroup.visible) {
        const stalkSquint = state === 'stalk' || state === 'walk' ? 0.68 : 1.0;
        const startleWide = state === 'startle' ? 1.18 : 1.0;
        rig.eyesOpenGroup.scale.set(
          startleWide,
          (1 - physics.blinkAmount * 0.7) * stalkSquint * startleWide,
          1
        );
      }
      if (physics.yawnAmount > 0.14) {
        rig.mouthMesh.visible = true;
        rig.mouthMesh.scale.set(1.15 * physics.yawnAmount, 1.75 * physics.yawnAmount, 1);
      } else if (physics.mouthOpen > 0.14) {
        rig.mouthMesh.visible = true;
        rig.mouthMesh.scale.set(0.85, physics.mouthOpen, 1);
      } else {
        rig.mouthMesh.visible = false;
      }

      rig.updateTail(physics.tail3D, 1 + physics.furPuff * 0.85);
      this.updateParticleSprites(physics);

      this.toySprite.visible = config.showDot;
      if (config.showDot) {
        const toySize = this.currentToy === 'dot' ? 16 : this.currentToy === 'laser' ? 24 : 26;
        this.toySprite.scale.set(toySize, toySize, 1);
        this.toySprite.position.set(physics.pointer.x, -physics.pointer.y, 120);
        const toyMat = this.toySprite.material as THREE.SpriteMaterial;
        toyMat.rotation = this.currentToy === 'yarn' || this.currentToy === 'tennis' ? physics.toyAngle : 0;
      }
      this.renderer.render(this.scene, this.camera);
      void str;
      return;
    }

    // ---- Smooth Exponentially Damped 3D Pose Targets (legacy non-skinned fallback) ----

    // Horizontal torso means walk/run/stalk/leap stay naturally at rot.x ≈ 0!
    let targetBodyPitch = 0;
    let targetBodyY = 0;
    let targetBodySX = 1;
    let targetBodySY = 1;
    let targetBodySZ = 1;

    const sit = physics.sitBlend;
    const loaf = physics.loafBlend;
    const restSum = sit + loaf;
    const restW = Math.min(1, restSum);
    const loafFrac = restSum > 0.0001 ? loaf / restSum : 0;

    if (isSitting) {
      // Smooth continuous stand -> sit -> proud Sphinx Loaf ("nửa ngồi nửa nằm")!
      const sitPitch = -0.72;
      const sitY = -0.8;
      const loafPitch = -0.26;
      const loafY = -2.4;
      const turnBob = physics.turnBlend > 0.04 && restW < 0.35
        ? Math.abs(Math.sin(physics.walkPhase)) * 0.55 * physics.turnBlend
        : 0;
      targetBodyPitch = (sitPitch + (loafPitch - sitPitch) * loafFrac) * restW;
      targetBodyY = (sitY + (loafY - sitY) * loafFrac) * restW + turnBob;
      targetBodySX = 1 + 0.06 * loafFrac * restW;
      targetBodySY = 1 - 0.1 * loafFrac * restW;
      targetBodySZ = 1 + 0.02 * loafFrac * restW;
    } else if (state === 'swat') {
      // High-overhead wide wind-up -> explosive diagonal down-across feline slap!
      const p = physics.swatProgress;
      if (p < 0.34) {
        const t = p / 0.34;
        const easeOut = 1 - (1 - t) * (1 - t);
        targetBodyPitch = -0.45 * easeOut;
        targetBodyY = 1.6 * easeOut;
      } else if (p < 0.48) {
        const t = (p - 0.34) / 0.14;
        const snap = t * t;
        targetBodyPitch = -0.45 + (0.34 - -0.45) * snap;
        targetBodyY = 1.6 + (-2.6 - 1.6) * snap;
      } else if (p < 0.64) {
        targetBodyPitch = 0.34;
        targetBodyY = -2.6;
      } else {
        const t = (p - 0.64) / 0.36;
        const ease = 1 - (1 - t) * (1 - t);
        targetBodyPitch = 0.34 * (1 - ease);
        targetBodyY = -2.6 * (1 - ease);
      }
    } else if (state === 'pounce') {
      const p = physics.swatProgress;
      if (p < 0.22) {
        targetBodyPitch = 0.14;
        targetBodyY = -4.5;
        targetBodySY = 0.82;
        targetBodySZ = 1.06;
      } else if (p < 0.84) {
        const airT = (p - 0.22) / 0.62;
        targetBodyPitch = -0.34 * Math.cos(airT * Math.PI);
        targetBodyY = 1.8;
        targetBodySZ = 1.22;
      } else {
        targetBodyPitch = 0.18;
        targetBodyY = -2.8;
        targetBodySY = 0.82;
      }
    } else if (state === 'nap') {
      const breath = Math.sin(physics.totalTime * 2.1) * 0.04;
      targetBodyPitch = 0.06;
      targetBodyY = -5.6;
      targetBodySX = 1.14 + breath;
      targetBodySY = 0.68 - breath * 0.5;
      targetBodySZ = 1.04 + breath * 0.4;
    } else if (state === 'stalk' || state === 'walk') {
      targetBodyPitch = 0.07;
      targetBodyY = -3.1;
      targetBodySY = 0.87;
      targetBodySZ = 1.08;
    } else if (state === 'stretch') {
      const s = physics.stretchBlend;
      targetBodyPitch = 0.5 * s;
      targetBodyY = -4.2 * s;
      targetBodySX = 1 - 0.08 * s;
      targetBodySY = 1 - 0.16 * s;
      targetBodySZ = 1 + 0.46 * s;
    } else if (state === 'startle') {
      targetBodyPitch = -0.18;
      targetBodyY = 2.5;
      targetBodySY = 1.1;
    } else if (state === 'roll') {
      // Playful horizontal barrel roll strictly in place around the longitudinal spine (Z) axis!
      targetBodyPitch = 0;
      targetBodyY = -2.0;
      targetBodySX = 1.0;
      targetBodySY = 0.96;
      targetBodySZ = 1.0;
    } else if (state === 'run') {
      // TRUE FELINE ACCORDION GALLOP (matching cat-cursor-xi 12-frame run strip!)
      const ext = Math.sin(physics.walkPhase); // +1 extended launch, -1 tightly gathered coil
      targetBodyPitch = -ext * 0.2;
      targetBodyY = -0.6 - ext * 0.8;
      targetBodySY = 0.99 - ext * 0.11;
      targetBodySZ = 1.05 + ext * 0.27;
    } else if (state === 'leap') {
      const p = physics.leapProgress;
      if (p < 0.28) {
        // Grounded anticipation crouch!
        targetBodyPitch = 0.14;
        targetBodyY = -5.0;
        targetBodySY = 0.82;
        targetBodySZ = 1.06;
      } else if (p < 0.84) {
        // Airborne stretched arc!
        const airT = (p - 0.28) / 0.56;
        targetBodyPitch = -0.22 * Math.cos(airT * Math.PI);
        targetBodyY = 1.5;
        targetBodySZ = 1.24;
      } else {
        // Soft landing cushion
        targetBodyPitch = 0.1;
        targetBodyY = -2.2;
        targetBodySY = 0.88;
      }
    }

    const poseSpeed =
      state === 'nap'
        ? 5.5
        : state === 'swat' || state === 'pounce'
          ? 28.0
          : state === 'run'
            ? 18.0
            : isSitting
              ? 6.0
              : 9.0;
    const bodySX = damp(rig.bodyPivot.scale.x, targetBodySX, poseSpeed, safeDt);
    const bodySY = damp(rig.bodyPivot.scale.y, targetBodySY, poseSpeed, safeDt);
    const bodySZ = damp(rig.bodyPivot.scale.z, targetBodySZ, poseSpeed, safeDt);
    rig.bodyPivot.scale.set(bodySX, bodySY, bodySZ);

    this.bodyBaseY = damp(this.bodyBaseY, targetBodyY, poseSpeed, safeDt);
    this.bodyBasePitch = damp(this.bodyBasePitch, targetBodyPitch, poseSpeed, safeDt);
    rig.bodyPivot.rotation.x = this.bodyBasePitch;

    // Exact center-of-mass pivot compensation around torso center (0, 14.5 * bodySY, 0)
    // for horizontal longitudinal Z-axis barrel roll strictly in place!
    const rollAngle = Math.abs(physics.rollAngle) > 0.001 ? physics.rollAngle : 0;
    const rollR = 14.5 * bodySY;
    const hipRoll =
      state === 'walk' || state === 'stalk' ? Math.sin(physics.walkPhase) * 0.025 : 0;
    const turnSway =
      isSitting && physics.turnBlend > 0.04 && restW < 0.35
        ? clamp(wrapAngle(physics.targetYaw - physics.yaw), -1, 1) * 0.055 * physics.turnBlend
        : 0;
    rig.bodyPivot.rotation.z = rollAngle + hipRoll + turnSway;
    rig.bodyPivot.position.x = rollAngle !== 0 ? rollR * Math.sin(rollAngle) : 0;
    rig.bodyPivot.position.y =
      this.bodyBaseY + (rollAngle !== 0 ? rollR * (1 - Math.cos(rollAngle)) : 0);
    rig.bodyPivot.position.z = 0;

    // ---- Smooth High Upright Head ----
    const headBob = state === 'typing' ? Math.sin(physics.totalTime * 6.5) * 1.1 : 0;
    const isQuad = !isSitting && state !== 'nap' && state !== 'swat' && state !== 'pounce';
    const headBaseY = isSitting
      ? rig.headQuadPos.y +
        (rig.headSeatedPos.y - rig.headQuadPos.y) * restW -
        1.0 * loafFrac * restW
      : isQuad
        ? rig.headQuadPos.y
        : rig.headSeatedPos.y;
    const headBaseZ = isSitting
      ? rig.headQuadPos.z +
        (rig.headSeatedPos.z - rig.headQuadPos.z) * restW +
        0.8 * loafFrac * restW
      : isQuad
        ? rig.headQuadPos.z
        : rig.headSeatedPos.z;
    const isProwlWalk = state === 'walk' || state === 'stalk';
    const targetHeadY =
      state === 'roll'
        ? 16.5
        : headBaseY +
          headBob -
          cr * 2.6 -
          str * 4.5 +
          (state === 'nap' ? -4.5 : 0);
    const targetHeadZ =
      state === 'roll'
        ? 14.5
        : headBaseZ +
          str * 4.5 +
          (isProwlWalk ? 2.8 : state === 'nap' ? 0.5 : 0);

    rig.headGroup.position.set(
      damp(rig.headGroup.position.x, isQuad ? rig.headQuadPos.x : rig.headSeatedPos.x, 9, safeDt),
      damp(rig.headGroup.position.y, targetHeadY, 9, safeDt),
      damp(rig.headGroup.position.z, targetHeadZ, 9, safeDt)
    );

    // Counter-rotate head so face stays proudly level (tilted UP when napping so closed eyes clearly show!)
    const napLookUp = state === 'nap' ? -0.34 : 0;
    let swatHeadPitch = 0;
    if (state === 'swat') {
      const p = physics.swatProgress;
      if (p < 0.34) {
        const t = p / 0.34;
        swatHeadPitch = -0.22 * (1 - (1 - t) * (1 - t));
      } else if (p < 0.64) {
        swatHeadPitch = 0.24;
      } else {
        const t = (p - 0.64) / 0.36;
        swatHeadPitch = 0.24 * (1 - t);
      }
    }
    const groomPitch = state === 'groom' ? 0.32 : 0;
    const groomYaw = state === 'groom' ? -0.24 : 0;
    const groomTilt = state === 'groom' ? 0.22 : 0;
    const targetHeadPitch =
      state === 'roll'
        ? 0
        : -this.bodyBasePitch * 0.92 +
          physics.headPitch -
          physics.yawnAmount * 0.34 +
          napLookUp +
          swatHeadPitch +
          groomPitch;
    const targetHeadTilt = state === 'roll' ? 0 : physics.headTilt + groomTilt;
    rig.headGroup.rotation.set(
      damp(rig.headGroup.rotation.x, targetHeadPitch, 11, safeDt),
      damp(rig.headGroup.rotation.y, physics.headYaw * 0.85 + groomYaw, 11, safeDt),
      damp(rig.headGroup.rotation.z, targetHeadTilt, 10, safeDt)
    );

    // ---- Smooth Airplane Ears & Twitch ----
    const fold = physics.earFold;
    rig.earL.rotation.set(
      damp(rig.earL.rotation.x, 0.06 - fold * 0.45, 12, safeDt),
      0.14,
      damp(rig.earL.rotation.z, 0.18 + fold * 0.58 + physics.earTwitchL * 0.25, 12, safeDt)
    );
    rig.earR.rotation.set(
      damp(rig.earR.rotation.x, 0.06 - fold * 0.45, 12, safeDt),
      -0.14,
      damp(rig.earR.rotation.z, -0.18 - fold * 0.58 - physics.earTwitchR * 0.25, 12, safeDt)
    );

    // ---- Smooth Articulated 4-Leg 2-Bone IK Kinematics ----
    const L1 = rig.legUpperLen;
    const L2 = rig.legLowerLen;
    const totalLen = L1 + L2;

    // Default target hip & knee angles + vertical tuck scale for all 4 legs
    let flX = 0;
    let frX = 0;
    let blX = 0;
    let brX = 0;
    let flK = 0.12;
    let frK = 0.12;
    let blK = 0.12;
    let brK = 0.12;
    let flP = -0.55;
    let frP = -0.55;
    let blP = -0.45;
    let brP = -0.45;
    let flZ = 0;
    let frZ = 0;
    let frontLegScaleY = 1;
    let hindLegScaleY = 1;
    let legYOff = 0;
    let legFrontZOff = 0;
    let zigZagRoll = 0;
    let zigZagShiftX = 0;

    const cycle = physics.walkPhase / (Math.PI * 2);

    if (state === 'walk' || state === 'stalk') {
      // Creeping 4-beat feline stalk (identical crouch for slow stalk and fast walk!)
      const stance = 0.76;
      const strideZ = totalLen * 0.42;
      const groundH = totalLen * 0.82;
      const liftH = totalLen * 0.13;
      const pBR = sampleFelineFootPath(cycle + WALK_PHASE_OFFSETS.br, stance, strideZ, groundH, liftH);
      const pFR = sampleFelineFootPath(cycle + WALK_PHASE_OFFSETS.fr, stance, strideZ, groundH, liftH);
      const pBL = sampleFelineFootPath(cycle + WALK_PHASE_OFFSETS.bl, stance, strideZ, groundH, liftH);
      const pFL = sampleFelineFootPath(cycle + WALK_PHASE_OFFSETS.fl, stance, strideZ, groundH, liftH);
      const ikBR = solveLegIK(pBR.z, pBR.y, L1, L2, 1);
      const ikFR = solveLegIK(pFR.z, pFR.y, L1, L2, -1);
      const ikBL = solveLegIK(pBL.z, pBL.y, L1, L2, 1);
      const ikFL = solveLegIK(pFL.z, pFL.y, L1, L2, -1);
      brX = ikBR.hipX;
      brK = ikBR.kneeX;
      brP = solveHindPawX(brX, brK, pBR);
      frX = ikFR.hipX;
      frK = ikFR.kneeX;
      frP = solveFrontPawX(frX, frK, pFR);
      blX = ikBL.hipX;
      blK = ikBL.kneeX;
      blP = solveHindPawX(blX, blK, pBL);
      flX = ikFL.hipX;
      flK = ikFL.kneeX;
      flP = solveFrontPawX(flX, flK, pFL);

      const leftSupport = (1 - pBL.liftWeight) + (1 - pFL.liftWeight);
      const rightSupport = (1 - pBR.liftWeight) + (1 - pFR.liftWeight);
      zigZagRoll = (rightSupport - leftSupport) * 0.03;
      zigZagShiftX = (rightSupport - leftSupport) * 0.35;
    } else if (state === 'run') {
      // Authentic rotary bounding gallop synchronized with accordion spine stretch/gather
      const stance = 0.42;
      const strideZ = totalLen * 0.66;
      const groundH = totalLen * 0.88;
      const liftH = totalLen * 0.36;
      const pFL = sampleFelineFootPath(cycle + 0.0, stance, strideZ, groundH, liftH);
      const pFR = sampleFelineFootPath(cycle + 0.1, stance, strideZ, groundH, liftH);
      const pBL = sampleFelineFootPath(cycle + 0.5, stance, strideZ, groundH, liftH);
      const pBR = sampleFelineFootPath(cycle + 0.6, stance, strideZ, groundH, liftH);
      const ikFL = solveLegIK(pFL.z, pFL.y, L1, L2, -1);
      const ikFR = solveLegIK(pFR.z, pFR.y, L1, L2, -1);
      const ikBL = solveLegIK(pBL.z, pBL.y, L1, L2, 1);
      const ikBR = solveLegIK(pBR.z, pBR.y, L1, L2, 1);
      flX = ikFL.hipX;
      flK = ikFL.kneeX;
      flP = solveDynamicPawX(flX, flK, pFL.liftWeight);
      frX = ikFR.hipX;
      frK = ikFR.kneeX;
      frP = solveDynamicPawX(frX, frK, pFR.liftWeight);
      blX = ikBL.hipX;
      blK = ikBL.kneeX;
      blP = solveDynamicPawX(blX, blK, pBL.liftWeight);
      brX = ikBR.hipX;
      brK = ikBR.kneeX;
      brP = solveDynamicPawX(brX, brK, pBR.liftWeight);
    } else if (state === 'leap') {
      const p = physics.leapProgress;
      if (p < 0.28) {
        // Coiled anticipation crouch!
        flX = -0.65;
        frX = -0.65;
        flK = 0.72;
        frK = 0.72;
        flP = -0.75;
        frP = -0.75;
        blX = -0.92;
        brX = -0.92;
        blK = 1.05;
        brK = 1.05;
        blP = -0.75;
        brP = -0.75;
        frontLegScaleY = 0.9;
        hindLegScaleY = 0.9;
      } else if (p < 0.84) {
        // Airborne stretched dive: soft extended paws inline with limbs!
        flX = -1.32;
        frX = -1.32;
        flK = 0.14;
        frK = 0.14;
        flP = 0.18;
        frP = 0.18;
        blX = 0.98;
        brX = 0.98;
        blK = 0.18;
        brK = 0.18;
        blP = 0.2;
        brP = 0.2;
      } else {
        // Cushion landing!
        flX = -0.45;
        frX = -0.45;
        flK = 0.6;
        frK = 0.6;
        flP = -0.82;
        frP = -0.82;
        blX = 0.1;
        brX = 0.1;
        blK = 0.55;
        brK = 0.55;
        blP = -0.8;
        brP = -0.8;
      }
    } else if (state === 'stretch') {
      const s = physics.stretchBlend;
      flX = -1.42 * s;
      frX = -1.42 * s;
      flK = 0.04;
      frK = 0.04;
      flP = -0.32;
      frP = -0.32;
      blX = 0.38 * s;
      brX = 0.38 * s;
      blK = 0.14;
      brK = 0.14;
      blP = -0.78;
      brP = -0.78;
    } else if (isSitting) {
      // Base standing (or gentle 4-beat in-place turning steps while facing back to front!)
      const turn = physics.turnBlend;
      let stFlX = 0.12;
      let stFrX = 0.12;
      let stFlK = -0.22;
      let stFrK = -0.22;
      let stFlP = -0.92;
      let stFrP = -0.92;
      let stBlX = -0.14;
      let stBrX = -0.14;
      let stBlK = 0.28;
      let stBrK = 0.28;
      let stBlP = -0.88;
      let stBrP = -0.88;

      if (sit < 0.35 && loaf < 0.25 && turn > 0.04) {
        // Delicate alternating diagonal low-lift stepping inspired by Purr and turn!
        const stance = 0.68;
        const strideZ = totalLen * 0.25 * turn;
        const groundH = totalLen * 0.90;
        const liftH = totalLen * 0.14 * turn;
        const pFL = sampleFelineFootPath(cycle + 0.0, stance, strideZ, groundH, liftH);
        const pBR = sampleFelineFootPath(cycle + 0.0, stance, strideZ, groundH, liftH);
        const pFR = sampleFelineFootPath(cycle + 0.5, stance, strideZ, groundH, liftH);
        const pBL = sampleFelineFootPath(cycle + 0.5, stance, strideZ, groundH, liftH);
        const ikBR = solveLegIK(pBR.z, pBR.y, L1, L2, 1);
        const ikFR = solveLegIK(pFR.z, pFR.y, L1, L2, -1);
        const ikBL = solveLegIK(pBL.z, pBL.y, L1, L2, 1);
        const ikFL = solveLegIK(pFL.z, pFL.y, L1, L2, -1);
        stBrX = stBrX + (ikBR.hipX - stBrX) * turn;
        stBrK = stBrK + (ikBR.kneeX - stBrK) * turn;
        stBrP = stBrP + (solveHindPawX(ikBR.hipX, ikBR.kneeX, pBR) - stBrP) * turn;
        stFrX = stFrX + (ikFR.hipX - stFrX) * turn;
        stFrK = stFrK + (ikFR.kneeX - stFrK) * turn;
        stFrP = stFrP + (solveFrontPawX(ikFR.hipX, ikFR.kneeX, pFR) - stFrP) * turn;
        stBlX = stBlX + (ikBL.hipX - stBlX) * turn;
        stBlK = stBlK + (ikBL.kneeX - stBlK) * turn;
        stBlP = stBlP + (solveHindPawX(ikBL.hipX, ikBL.kneeX, pBL) - stBlP) * turn;
        stFlX = stFlX + (ikFL.hipX - stFlX) * turn;
        stFlK = stFlK + (ikFL.kneeX - stFlK) * turn;
        stFlP = stFlP + (solveFrontPawX(ikFL.hipX, ikFL.kneeX, pFL) - stFlP) * turn;
      }

      // Seated targets (front paws lowered squarely flush with rump & floor; tucked hind thighs)
      const sitFlX = 0.72;
      const sitFrX = 0.72;
      const sitFlK = 0.04;
      const sitFrK = 0.04;
      const sitFlP = -0.92;
      const sitFrP = -0.92;
      const sitFlZ = 0.06;
      const sitFrZ = -0.06;
      const sitBlX = -0.48;
      const sitBrX = -0.48;
      const sitBlK = 1.65;
      const sitBrK = 1.65;
      const sitBlP = -0.75;
      const sitBrP = -0.75;
      const sitFrontScale = 1.0;
      const sitHindScale = 0.56;
      const sitLegYOff = -0.8;
      const sitLegFrontZOff = -1.0;

      // Proud Sphinx Loaf ("nửa ngồi nửa nằm"): front forearms + paws folded FORWARD along floor!
      const loafFlX = 0.52;
      const loafFrX = 0.52;
      const loafFlK = -1.72;
      const loafFrK = -1.72;
      const loafFlP = -0.18;
      const loafFrP = -0.18;
      const loafFlZ = 0.2;
      const loafFrZ = -0.2;
      const loafBlX = -0.45;
      const loafBrX = -0.45;
      const loafBlK = 1.65;
      const loafBrK = 1.65;
      const loafBlP = -0.7;
      const loafBrP = -0.7;
      const loafFrontScale = 0.9;
      const loafHindScale = 0.44;
      const loafLegYOff = -1.2;
      const loafLegFrontZOff = -0.6;

      // Blend: (sit -> loaf) by loafFrac, then (stand/turn -> rest) by restW
      const restFlX = sitFlX + (loafFlX - sitFlX) * loafFrac;
      const restFrX = sitFrX + (loafFrX - sitFrX) * loafFrac;
      const restFlK = sitFlK + (loafFlK - sitFlK) * loafFrac;
      const restFrK = sitFrK + (loafFrK - sitFrK) * loafFrac;
      const restFlP = sitFlP + (loafFlP - sitFlP) * loafFrac;
      const restFrP = sitFrP + (loafFrP - sitFrP) * loafFrac;
      const restFlZ = sitFlZ + (loafFlZ - sitFlZ) * loafFrac;
      const restFrZ = sitFrZ + (loafFrZ - sitFrZ) * loafFrac;
      const restBlX = sitBlX + (loafBlX - sitBlX) * loafFrac;
      const restBrX = sitBrX + (loafBrX - sitBrX) * loafFrac;
      const restBlK = sitBlK + (loafBlK - sitBlK) * loafFrac;
      const restBrK = sitBrK + (loafBrK - sitBrK) * loafFrac;
      const restBlP = sitBlP + (loafBlP - sitBlP) * loafFrac;
      const restBrP = sitBrP + (loafBrP - sitBrP) * loafFrac;

      frontLegScaleY = 1.0 + (sitFrontScale + (loafFrontScale - sitFrontScale) * loafFrac - 1.0) * restW;
      hindLegScaleY = 1.0 + (sitHindScale + (loafHindScale - sitHindScale) * loafFrac - 1.0) * restW;
      flX = stFlX + (restFlX - stFlX) * restW;
      frX = stFrX + (restFrX - stFrX) * restW;
      flK = stFlK + (restFlK - stFlK) * restW;
      frK = stFrK + (restFrK - stFrK) * restW;
      flP = stFlP + (restFlP - stFlP) * restW;
      frP = stFrP + (restFrP - stFrP) * restW;
      flZ = restFlZ * restW;
      frZ = restFrZ * restW;
      blX = stBlX + (restBlX - stBlX) * restW;
      brX = stBrX + (restBrX - stBrX) * restW;
      blK = stBlK + (restBlK - stBlK) * restW;
      brK = stBrK + (restBrK - stBrK) * restW;
      blP = stBlP + (restBlP - stBlP) * restW;
      brP = stBrP + (restBrP - stBrP) * restW;
      legYOff = (sitLegYOff + (loafLegYOff - sitLegYOff) * loafFrac) * restW;
      legFrontZOff = (sitLegFrontZOff + (loafLegFrontZOff - sitLegFrontZOff) * loafFrac) * restW;
      if (state === 'knead') {
        const kL = Math.sin(physics.kneadPhase);
        flX += kL * 0.34;
        frX -= kL * 0.34;
        flK = 0.26 + Math.max(0, kL) * 0.55;
        frK = 0.26 + Math.max(0, -kL) * 0.55;
        flP = -0.75 + kL * 0.35;
        frP = -0.75 - kL * 0.35;
        legYOff += Math.abs(kL) * 1.1;
      } else if (state === 'groom') {
        frX = -1.25 + Math.sin(physics.totalTime * 9) * 0.16;
        frK = 1.18 + Math.sin(physics.totalTime * 9) * 0.18;
        frP = 0.22;
        frZ = -0.34;
      }
    } else if (state === 'swat') {
      // High-overhead wide wind-up -> explosive diagonal down-across feline slap!
      const p = physics.swatProgress;
      let swing = 0;
      let wrist = 0.18;
      let pawAng = 0.2;
      let across = 0;
      let plantedFront = 0;
      let plantedFrontK = 0.24;
      let plantedHind = 0;
      let plantedHindK = 0.28;
      if (p < 0.34) {
        const t = p / 0.34;
        const easeOut = 1 - (1 - t) * (1 - t);
        swing = -2.55 * easeOut;
        wrist = 0.35 * easeOut;
        pawAng = 0.25;
        across = 0.82 * easeOut;
        plantedFront = 0.28 * easeOut;
        plantedFrontK = 0.36;
        plantedHind = -0.28 * easeOut;
        plantedHindK = 0.48 * easeOut;
      } else if (p < 0.48) {
        const t = (p - 0.34) / 0.14;
        const snap = t * t;
        swing = -2.55 + (-1.08 - -2.55) * snap;
        wrist = 0.35 + (0.04 - 0.35) * snap;
        pawAng = 0.25 + (-0.35 - 0.25) * snap;
        across = 0.82 + (-0.52 - 0.82) * snap;
        plantedFront = 0.28 + (0.12 - 0.28) * snap;
        plantedFrontK = 0.36 + (0.65 - 0.36) * snap;
        plantedHind = -0.28 + (0.08 - -0.28) * snap;
        plantedHindK = 0.48 + (0.24 - 0.48) * snap;
      } else if (p < 0.64) {
        swing = -1.08;
        wrist = 0.04;
        pawAng = -0.35;
        across = -0.52;
        plantedFront = 0.12;
        plantedFrontK = 0.65;
        plantedHind = 0.08;
        plantedHindK = 0.24;
      } else {
        const t = (p - 0.64) / 0.36;
        const ease = 1 - (1 - t) * (1 - t);
        swing = -1.08 * (1 - ease);
        wrist = 0.04 + 0.14 * ease;
        pawAng = -0.35 + (0.15 - -0.35) * ease;
        across = -0.52 * (1 - ease);
        plantedFront = 0.12 * (1 - ease);
        plantedFrontK = 0.65 + (0.18 - 0.65) * ease;
        plantedHind = 0.08 * (1 - ease);
        plantedHindK = 0.24 + (0.18 - 0.24) * ease;
      }
      flX = plantedFront;
      frX = plantedFront;
      flK = plantedFrontK;
      frK = plantedFrontK;
      flP = -0.82;
      frP = -0.82;
      blX = plantedHind;
      brX = plantedHind;
      blK = plantedHindK;
      brK = plantedHindK;
      blP = -0.8;
      brP = -0.8;
      if (physics.swatSide < 0) {
        flX = swing;
        flK = wrist;
        flP = pawAng;
        flZ = -across;
      } else {
        frX = swing;
        frK = wrist;
        frP = pawAng;
        frZ = across;
      }
    } else if (state === 'pounce') {
      const p = physics.swatProgress;
      if (p < 0.22) {
        flX = -0.62;
        frX = -0.62;
        flK = 0.72;
        frK = 0.72;
        flP = -0.75;
        frP = -0.75;
        blX = -0.95;
        brX = -0.95;
        blK = 1.05;
        brK = 1.05;
        blP = -0.75;
        brP = -0.75;
        frontLegScaleY = 0.9;
        hindLegScaleY = 0.9;
      } else if (p < 0.84) {
        flX = -1.25;
        frX = -1.25;
        flK = 0.12;
        frK = 0.12;
        flP = 0.18;
        frP = 0.18;
        flZ = -0.14;
        frZ = 0.14;
        blX = 0.96;
        brX = 0.96;
        blK = 0.16;
        brK = 0.16;
        blP = 0.2;
        brP = 0.2;
      } else {
        flX = -0.82;
        frX = -0.82;
        flK = 0.34;
        frK = 0.34;
        flP = -0.68;
        frP = -0.68;
        blX = 0.14;
        brX = 0.14;
        blK = 0.45;
        brK = 0.45;
        blP = -0.68;
        brP = -0.68;
      }
    } else if (state === 'nap') {
      // Tuck all 4 legs COMPLETELY under/inside the cozy sleeping loaf!
      frontLegScaleY = 0.04;
      hindLegScaleY = 0.04;
      flX = 1.2;
      frX = 1.2;
      flK = 1.4;
      frK = 1.4;
      flP = 0.2;
      frP = 0.2;
      blX = -1.2;
      brX = -1.2;
      blK = 1.4;
      brK = 1.4;
      blP = 0.2;
      brP = 0.2;
    } else if (state === 'roll') {
      // Gently curl all 4 legs at belly height with soft relaxed paws rolling belly-up!
      frontLegScaleY = 0.76;
      hindLegScaleY = 0.76;
      flX = -0.55;
      frX = -0.55;
      flK = 1.1;
      frK = 1.1;
      flP = 0.25;
      frP = 0.25;
      blX = -0.25;
      brX = -0.25;
      blK = 1.1;
      brK = 1.1;
      blP = 0.25;
      brP = 0.25;
    }

    const legSpeed =
      state === 'swat' || state === 'pounce'
        ? 48.0
        : state === 'run'
          ? 26.0
          : state === 'walk' || state === 'stalk'
            ? 20.0
            : isSitting
              ? 8.5
              : 11.0;
    rig.legFL.rotation.x = damp(rig.legFL.rotation.x, flX, legSpeed, safeDt);
    rig.legFR.rotation.x = damp(rig.legFR.rotation.x, frX, legSpeed, safeDt);
    rig.legBL.rotation.x = damp(rig.legBL.rotation.x, blX, legSpeed, safeDt);
    rig.legBR.rotation.x = damp(rig.legBR.rotation.x, brX, legSpeed, safeDt);
    rig.kneeFL.rotation.x = damp(rig.kneeFL.rotation.x, flK, legSpeed, safeDt);
    rig.kneeFR.rotation.x = damp(rig.kneeFR.rotation.x, frK, legSpeed, safeDt);
    rig.kneeBL.rotation.x = damp(rig.kneeBL.rotation.x, blK, legSpeed, safeDt);
    rig.kneeBR.rotation.x = damp(rig.kneeBR.rotation.x, brK, legSpeed, safeDt);
    rig.pawFL.rotation.x = damp(rig.pawFL.rotation.x, flP, legSpeed, safeDt);
    rig.pawFR.rotation.x = damp(rig.pawFR.rotation.x, frP, legSpeed, safeDt);
    rig.pawBL.rotation.x = damp(rig.pawBL.rotation.x, blP, legSpeed, safeDt);
    rig.pawBR.rotation.x = damp(rig.pawBR.rotation.x, brP, legSpeed, safeDt);
    rig.legFL.rotation.z = damp(rig.legFL.rotation.z, flZ, legSpeed, safeDt);
    rig.legFR.rotation.z = damp(rig.legFR.rotation.z, frZ, legSpeed, safeDt);

    const frontLs = damp(rig.legFL.scale.y, frontLegScaleY, 9.0, safeDt);
    const hindLs = damp(rig.legBL.scale.y, hindLegScaleY, 9.0, safeDt);
    rig.legFL.scale.y = frontLs;
    rig.legFR.scale.y = frontLs;
    rig.legBL.scale.y = hindLs;
    rig.legBR.scale.y = hindLs;

    rig.legFL.position.y = damp(rig.legFL.position.y, rig.legBaseY + legYOff, 12, safeDt);
    rig.legFR.position.y = damp(rig.legFR.position.y, rig.legBaseY + legYOff, 12, safeDt);
    rig.legFL.position.z = damp(rig.legFL.position.z, rig.legFrontZ + legFrontZOff, 12, safeDt);
    rig.legFR.position.z = damp(rig.legFR.position.z, rig.legFrontZ + legFrontZOff, 12, safeDt);

    // Apply physically driven zig-zag weight shift toward the grounded side during walk/stalk
    if (state === 'walk' || state === 'stalk') {
      rig.bodyPivot.rotation.z += zigZagRoll;
      rig.bodyPivot.position.x += zigZagShiftX;
    }

    // ---- Facial Expression Groups ----
    const isDizzy = state === 'roll' && rig.eyesDizzyGroup.children.length > 0;
    const isHappy = state === 'knead';
    const isClosed = state === 'nap' || state === 'yawn' || physics.blinkAmount > 0.72;

    rig.eyesDizzyGroup.visible = isDizzy;
    rig.eyesHappyGroup.visible = !isDizzy && isHappy;
    rig.eyesClosedGroup.visible = !isDizzy && !isHappy && isClosed;
    rig.eyesOpenGroup.visible = !isDizzy && !isHappy && !isClosed;

    if (rig.eyesOpenGroup.visible) {
      const stalkSquint = state === 'stalk' || state === 'walk' ? 0.68 : 1.0;
      const startleWide = state === 'startle' ? 1.18 : 1.0;
      rig.eyesOpenGroup.scale.set(
        startleWide,
        (1 - physics.blinkAmount * 0.7) * stalkSquint * startleWide,
        1
      );
    }

    if (physics.yawnAmount > 0.14) {
      rig.mouthMesh.visible = true;
      rig.mouthMesh.scale.set(1.15 * physics.yawnAmount, 1.75 * physics.yawnAmount, 1);
    } else if (physics.mouthOpen > 0.14) {
      rig.mouthMesh.visible = true;
      rig.mouthMesh.scale.set(0.85, physics.mouthOpen, 1);
    } else {
      rig.mouthMesh.visible = false;
    }

    // ---- Dynamic 3D TubeGeometry Tail (silky 60Hz update!) ----
    this.tailUpdateAccum += safeDt;
    if (this.tailUpdateAccum >= 0.015) {
      this.tailUpdateAccum = 0;
      const puffScale = 1 + physics.furPuff * 0.85;
      rig.updateTail(physics.tail3D, puffScale);
    }

    // ---- Floating 3D Sprite Particles ----
    this.updateParticleSprites(physics);

    // ---- Rolling Cursor Toy Sprite (Yarn / Laser / Bell / Tennis / Dot) ----
    this.toySprite.visible = config.showDot;
    if (config.showDot) {
      const toySize =
        this.currentToy === 'dot'
          ? 16
          : this.currentToy === 'laser'
            ? 24
            : 26;
      this.toySprite.scale.set(toySize, toySize, 1);
      this.toySprite.position.set(physics.pointer.x, -physics.pointer.y, 120);
      const toyMat = this.toySprite.material as THREE.SpriteMaterial;
      toyMat.rotation =
        this.currentToy === 'yarn' || this.currentToy === 'tennis'
          ? physics.toyAngle
          : 0;
    }

    this.renderer.render(this.scene, this.camera);
    void str;
  }

  private updateParticleSprites(physics: CatPhysicsState): void {
    const count = physics.particles.length;
    while (this.spritePool.length < count) {
      const mat = new THREE.SpriteMaterial({ transparent: true, depthTest: false });
      const sp = new THREE.Sprite(mat);
      sp.renderOrder = 950;
      this.spritePool.push(sp);
      this.particlesGroup.add(sp);
    }

    for (let i = 0; i < this.spritePool.length; i++) {
      const sp = this.spritePool[i];
      if (i >= count) {
        sp.visible = false;
        continue;
      }
      const p = physics.particles[i];
      const life = Math.min(1, p.age / p.maxAge);
      const key =
        p.kind === 'bang'
          ? '!'
          : p.kind === 'heart'
            ? '♥'
            : p.kind === 'note'
              ? '♪'
              : p.kind === 'z'
                ? p.text === 'Z'
                  ? 'Z'
                  : 'z'
                : p.kind === 'impact-dash'
                  ? 'impact-dash'
                  : p.kind === 'impact-ring'
                    ? 'impact-ring'
                    : 'spark';
      const mat = sp.material as THREE.SpriteMaterial;
      mat.map = this.spriteTextures[key];
      mat.opacity = Math.max(0, 1 - life * (p.kind === 'impact-ring' ? 1.15 : 1)) * (p.kind === 'impact-ring' ? 0.72 : 1);
      mat.rotation = p.kind === 'impact-dash' ? -p.rotation : 0;
      mat.needsUpdate = true;

      sp.visible = true;
      if (p.kind === 'impact-dash') {
        const dashScale = Math.max(7, p.size * 1.45);
        sp.scale.set(dashScale, dashScale * 0.48, 1);
      } else if (p.kind === 'impact-ring') {
        const ringScale = Math.max(10, p.size * (0.9 + life * 1.2));
        sp.scale.set(ringScale, ringScale, 1);
      } else {
        const sz = Math.max(12, p.size * 1.9);
        sp.scale.set(sz, sz, 1);
      }
      sp.position.set(p.x, -p.y, 110);
    }
  }

  dispose(): void {
    if (this.rig) {
      this.rig.dispose();
      this.rig = null;
    }
    this.shadowTex.dispose();
    for (const tex of Object.values(this.toyTextures)) {
      tex.dispose();
    }
    for (const tex of Object.values(this.spriteTextures)) {
      tex.dispose();
    }
    this.renderer.dispose();
  }
}
