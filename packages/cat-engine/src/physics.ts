import type { CatConfig, CatPhysicsState, CatState, FloatingParticle, TailSegment3D } from './types.js';

const TAIL_SEGMENTS = 7;
export const ROLLS_PER_CIRCLE = 4;
const ROLL_CIRCLE_RADIUS = 34;
const LEAP_DURATION = 0.78;

export function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(current: number, target: number, t: number): number {
  const diff = wrapAngle(target - current);
  return wrapAngle(current + diff * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function createInitialPhysics(x = 200, y = 200): CatPhysicsState {
  const tail3D: TailSegment3D[] = [];
  for (let i = 0; i < TAIL_SEGMENTS; i++) {
    tail3D.push({
      x: 0,
      y: 14.0 + i * 2.15,
      z: -9.8 - i * 3.25,
      vx: 0,
      vy: 0,
      vz: 0,
    });
  }
  return {
    pos: { x, y },
    vel: { x: 0, y: 0 },
    target: { x, y },
    pointer: { x, y },
    facing: 1,
    yaw: 0.36,
    targetYaw: 0.36,
    headYaw: 0,
    headPitch: 0,
    headTilt: 0,
    earFold: 0,
    sitBlend: 1,
    loafBlend: 0,
    idleRestTime: 2.5,
    turnBlend: 0,
    napBlend: 0,
    stretchBlend: 0,
    crouchBlend: 0,
    furPuff: 0,
    yawnAmount: 0,
    kneadPhase: 0,
    leapProgress: 0,
    leapStretch: 0,
    landSquash: 0,
    moveSpeed: 0,
    walkPhase: 0,
    stateTime: 0,
    totalTime: 0,
    bodyTilt: 0,
    squashX: 1,
    squashY: 1,
    headAngle: 0,
    earTwitchL: 0,
    earTwitchR: 0,
    blinkTimer: 2.8,
    blinkAmount: 0,
    gazeX: 0,
    gazeY: 0,
    swatProgress: 0,
    swatSide: -1,
    swatImpactSpawned: false,
    rollAngle: 0,
    rollPelvisAngle: 0,
    rollTargetAngle: 0,
    rollDirection: 1,
    rollOrbitAngle: 0,
    rollAnchorX: x,
    rollAnchorY: y,
    rollAnchorYaw: 0.36,
    rollAnchorActive: false,
    mouthOpen: 0,
    tail3D,
    particles: [],
    lastClickTime: -10,
    toyAngle: 0,
    zStep: 0,
  };
}

export function spawnSwatParticles(physics: CatPhysicsState, size: number, big: boolean): void {
  const baseAngle = Math.atan2(
    physics.pointer.y - physics.pos.y,
    physics.pointer.x - physics.pos.x
  );
  // Delicate compact comic impact dashes radiating outward from slapped cursor!
  const dashCount = big ? 5 : 4;
  for (let i = 0; i < dashCount; i++) {
    const spread = (i / (dashCount - 1) - 0.5) * 1.95;
    const angle = baseAngle + spread + (Math.random() - 0.5) * 0.14;
    const startR = (big ? 8 : 6) * size;
    const speed = (big ? 68 : 48) + Math.random() * 16;
    physics.particles.push({
      kind: 'impact-dash',
      x: physics.pointer.x + Math.cos(angle) * startR,
      y: physics.pointer.y + Math.sin(angle) * startR,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      age: 0,
      maxAge: big ? 0.28 : 0.22,
      size: (big ? 6.8 : 5.2) * size,
      rotation: angle,
    });
  }
  // Compact white-rimmed soft impact shock ring right at the cursor!
  physics.particles.push({
    kind: 'impact-ring',
    x: physics.pointer.x,
    y: physics.pointer.y,
    vx: 0,
    vy: 0,
    age: 0,
    maxAge: big ? 0.24 : 0.19,
    size: (big ? 11 : 8.5) * size,
    rotation: 0,
  });
}

export function spawnBangParticle(physics: CatPhysicsState, size: number): void {
  physics.particles.push({
    kind: 'bang',
    x: physics.pos.x + physics.facing * 12 * size,
    y: physics.pos.y - 46 * size,
    vx: physics.facing * 8,
    vy: -28,
    age: 0,
    maxAge: 0.72,
    size: 20 * size,
    rotation: -0.08,
    text: '!',
  });
}

export function spawnMeowParticle(physics: CatPhysicsState, size: number): void {
  physics.particles.push({
    kind: 'note',
    x: physics.pos.x + physics.facing * 16 * size,
    y: physics.pos.y - 42 * size,
    vx: physics.facing * 14,
    vy: -36,
    age: 0,
    maxAge: 0.95,
    size: 14 * size,
    rotation: (Math.random() - 0.5) * 0.25,
    text: '♪',
  });
}

export function spawnHeartParticle(physics: CatPhysicsState, size: number): void {
  physics.particles.push({
    kind: 'heart',
    x: physics.pos.x + (Math.random() - 0.5) * 26 * size,
    y: physics.pos.y - 42 * size,
    vx: (Math.random() - 0.5) * 20,
    vy: -38 - Math.random() * 14,
    age: 0,
    maxAge: 1.05,
    size: (12 + Math.random() * 3.5) * size,
    rotation: (Math.random() - 0.5) * 0.25,
    text: '♥',
  });
}

export function spawnZParticle(physics: CatPhysicsState, size: number): void {
  const step = physics.zStep % 3;
  physics.zStep = (physics.zStep + 1) % 3;
  const sizes = [11, 14.5, 18];
  const texts = ['z', 'z', 'Z'];
  physics.particles.push({
    kind: 'z',
    x: physics.pos.x + (12 + step * 5) * size,
    y: physics.pos.y - (22 + step * 3) * size,
    vx: 10 + step * 3.5,
    vy: -24 - step * 3,
    age: 0,
    maxAge: 1.85,
    size: sizes[step] * size,
    rotation: -0.14 + step * 0.05,
    text: texts[step],
  });
}

export interface PhysicsStepResult {
  distanceToTarget: number;
  pointerSpeed: number;
}

export function stepPhysics(
  physics: CatPhysicsState,
  state: CatState,
  prevState: CatState,
  config: CatConfig,
  dt: number
): PhysicsStepResult {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  physics.totalTime += safeDt;

  if (state !== prevState) {
    physics.stateTime = 0;
    // Immediately clear stale sleeping Zzz particles whenever waking from nap!
    if (prevState === 'nap' && state !== 'nap') {
      physics.particles = physics.particles.filter((p) => p.kind !== 'z');
    }
    if (prevState === 'leap' || prevState === 'pounce') {
      physics.landSquash = 1.0;
    }

    if (state === 'swat') {
      physics.squashX = 1.06;
      physics.squashY = 0.94;
      physics.swatImpactSpawned = false;
    } else if (state === 'pounce') {
      physics.squashX = 1.18;
      physics.squashY = 0.84;
      spawnSwatParticles(physics, config.size, true);
    } else if (state === 'leap') {
      physics.leapProgress = 0;
      physics.squashX = 0.88;
      physics.squashY = 1.16;
      const spd = Math.hypot(physics.vel.x, physics.vel.y);
      if (spd > 860) {
        const s = 860 / spd;
        physics.vel.x *= s;
        physics.vel.y *= s;
      }
    } else if (state === 'startle') {
      physics.furPuff = 1.0;
      physics.squashX = 0.9;
      physics.squashY = 1.2;
      spawnBangParticle(physics, config.size);
      // Little startled hop back away from pointer
      physics.vel.x = -physics.facing * 180;
    } else if (state === 'meow') {
      spawnMeowParticle(physics, config.size);
    } else if (state === 'stretch') {
      physics.squashX = 1.16;
      physics.squashY = 0.88;
    } else if (state === 'roll') {
      if (!physics.rollAnchorActive) {
        physics.rollAnchorX = physics.pos.x;
        physics.rollAnchorY = physics.pos.y;
        physics.rollAnchorYaw = physics.yaw;
        physics.rollOrbitAngle = 0;
        physics.rollAnchorActive = true;
      }
      if (Math.abs(physics.rollTargetAngle) < 0.1) {
        physics.rollAngle = 0;
        physics.rollPelvisAngle = 0;
        physics.rollTargetAngle = physics.rollDirection * Math.PI * 2;
      }
    } else if (state === 'nap') {
      physics.zStep = 0;
      spawnZParticle(physics, config.size);
    } else if (state === 'knead') {
      spawnHeartParticle(physics, config.size);
    }
  } else {
    physics.stateTime += safeDt;
  }

  physics.landSquash = Math.max(0, physics.landSquash - safeDt * 4.2);

  if (
    state === 'walk' ||
    state === 'stalk' ||
    state === 'run' ||
    state === 'leap' ||
    state === 'pounce' ||
    state === 'swat' ||
    state === 'startle'
  ) {
    physics.rollAnchorActive = false;
  }

  // Offset target dynamically: close onto the cursor toy during pounce, keep steady during idle/swat!
  const offsetDist = state === 'pounce' ? 6 * config.size : 24 * config.size;
  const dxPtr = physics.pointer.x - physics.pos.x;
  const dyPtr = physics.pointer.y - physics.pos.y;
  const rawDist = Math.hypot(dxPtr, dyPtr);

  if (physics.rollAnchorActive && state !== 'pounce' && state !== 'swat') {
    physics.target.x = physics.pos.x;
    physics.target.y = physics.pos.y;
  } else if (rawDist > 6) {
    const dirX = dxPtr / rawDist;
    const dirY = dyPtr / rawDist;
    physics.target.x = physics.pointer.x - dirX * offsetDist;
    physics.target.y = physics.pointer.y - dirY * offsetDist;
  } else {
    physics.target.x = physics.pointer.x - physics.facing * offsetDist;
    physics.target.y = physics.pointer.y;
  }

  const dx = physics.target.x - physics.pos.x;
  const dy = physics.target.y - physics.pos.y;
  const distToTarget = Math.hypot(dx, dy);

  const canMove =
    state === 'stalk' ||
    state === 'walk' ||
    state === 'run' ||
    state === 'leap' ||
    state === 'pounce' ||
    state === 'swat';

  const prevPosX = physics.pos.x;
  const prevPosY = physics.pos.y;
  const speedVal = clamp(config.speed, 0.5, 4.0);
  const chaseScale =
    speedVal <= 1.0 ? speedVal : speedVal * (1 + (speedVal - 1) * 0.45);

  if (canMove) {
    if (state === 'leap') {
      // Smooth continuous live-cursor pursuit while hopping along a parabolic arc (no stop-freeze/brake jerk!)
      const leapRate = 6.5 + clamp(speedVal - 1, -0.4, 3.0) * 0.7;
      const leapMaxSpeed = 920 + clamp(speedVal - 1, -0.4, 3.0) * 110;
      let desiredVx = dx * leapRate;
      let desiredVy = dy * leapRate;
      const desiredSpd = Math.hypot(desiredVx, desiredVy);
      if (desiredSpd > leapMaxSpeed) {
        const s = leapMaxSpeed / desiredSpd;
        desiredVx *= s;
        desiredVy *= s;
      }
      physics.vel.x = lerp(physics.vel.x, desiredVx, clamp(safeDt * 12, 0, 1));
      physics.vel.y = lerp(physics.vel.y, desiredVy, clamp(safeDt * 12, 0, 1));
      let stepX = physics.vel.x * safeDt;
      let stepY = physics.vel.y * safeDt;
      const stepLen = Math.hypot(stepX, stepY);
      if (stepLen > distToTarget && stepLen > 0.0001) {
        const s = distToTarget / stepLen;
        stepX *= s;
        stepY *= s;
        physics.vel.x = stepX / safeDt;
        physics.vel.y = stepY / safeDt;
      }
      physics.pos.x += stepX;
      physics.pos.y += stepY;
    } else if (
      speedVal > 1.5 &&
      (state === 'walk' || state === 'stalk' || state === 'run')
    ) {
      if (distToTarget <= 1.2) {
        physics.pos.x = physics.target.x;
        physics.pos.y = physics.target.y;
        physics.vel.x = 0;
        physics.vel.y = 0;
      } else {
        // Critically-damped, overshoot-free high-speed cursor lock (glued at 400%!)
        const baseStiff = state === 'stalk' ? 6.2 : state === 'run' ? 15.5 : 10.5;
        const baseMax = state === 'stalk' ? 290 : state === 'run' ? 860 : 440;
        const tightRate =
          speedVal >= 3.8
            ? 180
            : baseStiff * chaseScale * (1 + Math.max(0, speedVal - 2.0) * 1.15);
        const frac = 1 - Math.exp(-tightRate * safeDt);
        const maxStep =
          (speedVal >= 3.8
            ? 24000
            : baseMax * chaseScale * (1 + Math.max(0, speedVal - 2.5) * 1.2)) * safeDt;
        let stepX = dx * frac;
        let stepY = dy * frac;
        const stepLen = Math.hypot(stepX, stepY);
        const cap = Math.min(maxStep, distToTarget);
        if (stepLen > cap && stepLen > 0.0001) {
          const s = cap / stepLen;
          stepX *= s;
          stepY *= s;
        }
        physics.pos.x += stepX;
        physics.pos.y += stepY;
        let rawVx = stepX / safeDt;
        let rawVy = stepY / safeDt;
        const rawSpd = Math.hypot(rawVx, rawVy);
        if (rawSpd > 860) {
          const s = 860 / rawSpd;
          rawVx *= s;
          rawVy *= s;
        }
        physics.vel.x = rawVx;
        physics.vel.y = rawVy;
      }
    } else {
      let stiffness = 10.5;
      let maxSpeed = 440;
      if (state === 'stalk') {
        stiffness = 6.2;
        maxSpeed = 290;
      } else if (state === 'run') {
        stiffness = 15.5;
        maxSpeed = 860;
      } else if (state === 'swat') {
        // Quick lean/step forward right up to the cursor toy to swat it accurately!
        stiffness = 11.0;
        maxSpeed = 380;
      } else if (state === 'pounce') {
        // 3-phase parabolic pounce propulsion: coil 0..0.22, fast lunge 0.22..0.84, land 0.84..1.0
        const p = clamp(physics.stateTime / 0.64, 0, 1);
        if (p < 0.22) {
          stiffness = 0.0;
          maxSpeed = 0.0;
        } else if (p > 0.84) {
          stiffness = 3.0;
          maxSpeed = 100;
        } else {
          stiffness = 18.0;
          maxSpeed = 1150;
        }
      }

      stiffness *= chaseScale;
      maxSpeed *= chaseScale;

      // Gentle deceleration on final steps so the cat steps carefully into its resting spot
      if (state === 'walk' && distToTarget < 35) {
        maxSpeed = Math.min(maxSpeed, Math.max(48, distToTarget * 4.5 * chaseScale));
      }

      if (maxSpeed === 0) {
        physics.vel.x = 0;
        physics.vel.y = 0;
      } else {
        const damping = state === 'stalk' ? 0.82 : 0.8;
        const desiredVx = dx * stiffness;
        const desiredVy = dy * stiffness;
        physics.vel.x = lerp(physics.vel.x, desiredVx, clamp(safeDt * 13 * chaseScale, 0, 1));
        physics.vel.y = lerp(physics.vel.y, desiredVy, clamp(safeDt * 13 * chaseScale, 0, 1));
        physics.vel.x *= Math.pow(damping, safeDt * 60 * 0.14);
        physics.vel.y *= Math.pow(damping, safeDt * 60 * 0.14);

        const spd = Math.hypot(physics.vel.x, physics.vel.y);
        if (spd > maxSpeed) {
          const s = maxSpeed / spd;
          physics.vel.x *= s;
          physics.vel.y *= s;
        }
      }

      physics.pos.x += physics.vel.x * safeDt;
      physics.pos.y += physics.vel.y * safeDt;
    }
  } else if (state === 'startle') {
    const brake = Math.pow(0.002, safeDt);
    physics.vel.x *= brake;
    physics.vel.y *= brake;
    physics.pos.x += physics.vel.x * safeDt;
    physics.pos.y += physics.vel.y * safeDt;
  } else {
    // Hard zero velocity in resting states so high-speed chase never overshoots into jitter!
    physics.vel.x = 0;
    physics.vel.y = 0;
  }

  const movedDist = Math.hypot(physics.pos.x - prevPosX, physics.pos.y - prevPosY);
  physics.moveSpeed = Math.hypot(physics.vel.x, physics.vel.y);

  // Facing direction & yaw
  if ((canMove && rawDist > 7) || (state === 'swat' && rawDist > 4)) {
    physics.facing = dxPtr >= 0 ? 1 : -1;
    physics.targetYaw = Math.atan2(dxPtr, dyPtr);
  } else if (state === 'nap') {
    physics.targetYaw = physics.facing >= 0 ? -0.55 : 0.55;
  } else if (state === 'stretch') {
    physics.targetYaw = physics.facing >= 0 ? 1.15 : -1.15;
  } else if (
    state === 'idle' ||
    state === 'groom' ||
    state === 'meow' ||
    state === 'knead' ||
    state === 'typing' ||
    state === 'yawn'
  ) {
    // When roughly facing front already, settle gently near current yaw; otherwise turn around smoothly!
    const currentWrapped = wrapAngle(physics.yaw);
    if (physics.rollAnchorActive) {
      physics.targetYaw = wrapAngle(physics.rollAnchorYaw + physics.rollOrbitAngle);
    } else if (state === 'idle' && Math.abs(currentWrapped) < 0.75) {
      physics.targetYaw = clamp(currentWrapped, -0.5, 0.5);
    } else {
      physics.targetYaw = dxPtr >= 0 ? 0.34 : -0.34;
    }
  }

  const yawDiff = wrapAngle(physics.targetYaw - physics.yaw);
  const isStationaryState =
    state === 'idle' ||
    state === 'groom' ||
    state === 'meow' ||
    state === 'knead' ||
    state === 'typing' ||
    state === 'yawn' ||
    state === 'nap';
  const prevYaw = physics.yaw;
  if (isStationaryState) {
    // Calm rate-limited smooth turn inspired by Purr and turn (~1.35s per 180°, never whips!)
    const maxStep = 2.2 * safeDt;
    const smoothStep = clamp(yawDiff * 4.5 * safeDt, -maxStep, maxStep);
    physics.yaw = wrapAngle(physics.yaw + smoothStep);
  } else {
    const yawSpeed =
      state === 'leap' || state === 'pounce'
        ? 16.0
        : state === 'run' || state === 'walk' || state === 'swat'
          ? 11.5 * (speedVal > 1.0 ? Math.min(2.6, 1 + (speedVal - 1) * 0.55) : 1.0)
          : 8.0 * (speedVal > 1.0 ? Math.min(2.2, 1 + (speedVal - 1) * 0.4) : 1.0);
    physics.yaw = lerpAngle(physics.yaw, physics.targetYaw, clamp(safeDt * yawSpeed, 0, 1));
  }
  const yawDelta = wrapAngle(physics.yaw - prevYaw);
  const yawRemaining = Math.abs(wrapAngle(physics.targetYaw - physics.yaw));

  // Track continuous stationary resting timer (NEVER reset on passive idle -> groom/meow -> idle!)
  const isActiveState =
    state === 'walk' ||
    state === 'run' ||
    state === 'stalk' ||
    state === 'leap' ||
    state === 'swat' ||
    state === 'pounce' ||
    state === 'roll' ||
    state === 'startle' ||
    state === 'stretch';

  const isTurningInPlace =
    state === 'idle' &&
    physics.sitBlend < 0.35 &&
    physics.loafBlend < 0.25 &&
    Math.abs(yawDiff) > 0.10;

  if (isActiveState) {
    physics.idleRestTime = 0;
  } else if (state !== 'nap' && !(state === 'idle' && Math.abs(yawDiff) > 0.14 && physics.sitBlend < 0.35)) {
    physics.idleRestTime += safeDt;
  }
  void yawRemaining;

  // Smooth in-place step-by-step turning blend
  const targetTurn = isTurningInPlace ? 1 : 0;
  physics.turnBlend = lerp(physics.turnBlend, targetTurn, clamp(safeDt * 10, 0, 1));

  // Continuous resting progression:
  //   0.0s .. 1.8s -> standing (and turning step-by-step if needed!)
  //   1.8s .. 6.0s -> seated upright
  //   >= 6.0s      -> half-sit / half-lie Sphinx Loaf (awake, alert!)
  let targetSit = 0;
  let targetLoaf = 0;
  if (
    state === 'groom' ||
    state === 'meow' ||
    state === 'knead' ||
    state === 'typing'
  ) {
    targetSit = 1;
  } else if (state === 'yawn') {
    if (physics.idleRestTime >= 6.0) {
      targetSit = 0;
      targetLoaf = 1;
    } else {
      targetSit = 1;
    }
  } else if (state === 'idle') {
    if (physics.idleRestTime >= 6.0) {
      targetSit = 0;
      targetLoaf = 1;
    } else if (physics.idleRestTime >= 1.8) {
      targetSit = 1;
    }
  } else if (state === 'swat') {
    targetSit = 0.45;
  }
  const targetNap = state === 'nap' ? 1 : 0;
  const targetCrouch = state === 'stalk' || state === 'walk' ? 1 : 0;
  let targetStretch = 0;
  if (state === 'stretch') {
    // True 3-phase stretch: ~0.52s extend -> ~1.12s sustained full-stretch HOLD -> ~0.51s release!
    const p = clamp(physics.stateTime / 2.15, 0, 1);
    if (p < 0.24) {
      const t = p / 0.24;
      targetStretch = t * t * (3 - 2 * t);
    } else if (p <= 0.76) {
      targetStretch = 1.0 + Math.sin(physics.stateTime * 5.0) * 0.015;
    } else {
      const t = (1 - p) / 0.24;
      targetStretch = t * t * (3 - 2 * t);
    }
  }
  const targetEarFold =
    state === 'leap' || state === 'pounce'
      ? 0.78
      : state === 'run'
        ? 0.36
        : state === 'stalk' || state === 'walk'
          ? -0.12
          : 0;
  const targetFurPuff = state === 'startle' ? 1 : 0;
  const targetYawn =
    state === 'yawn' ? Math.sin(clamp(physics.stateTime / 0.95, 0, 1) * Math.PI) : 0;

  physics.sitBlend = lerp(physics.sitBlend, targetSit, clamp(safeDt * 3.8, 0, 1));
  physics.loafBlend = lerp(physics.loafBlend, targetLoaf, clamp(safeDt * 3.2, 0, 1));
  physics.napBlend = lerp(physics.napBlend, targetNap, clamp(safeDt * 6.0, 0, 1));
  physics.crouchBlend = lerp(physics.crouchBlend, targetCrouch, clamp(safeDt * 9.5, 0, 1));
  physics.stretchBlend = lerp(physics.stretchBlend, targetStretch, clamp(safeDt * 14, 0, 1));
  physics.earFold = lerp(physics.earFold, targetEarFold, clamp(safeDt * 11, 0, 1));
  physics.furPuff = lerp(physics.furPuff, targetFurPuff, clamp(safeDt * (state === 'startle' ? 18 : 5), 0, 1));
  physics.yawnAmount = lerp(physics.yawnAmount, targetYawn, clamp(safeDt * 16, 0, 1));

  // Distance-locked stride cycles: exact steps from A to B with zero floating/ice-skating!
  const sz = Math.max(0.5, config.size);
  if (state === 'stalk' || state === 'walk') {
    physics.walkPhase += (movedDist / (30 * sz)) * Math.PI * 2;
  } else if (state === 'run') {
    physics.walkPhase += (movedDist / (68 * sz)) * Math.PI * 2;
  } else if (state === 'pounce') {
    physics.walkPhase += safeDt * 18;
  } else if (isTurningInPlace) {
    // Advance delicate paw-by-paw stepping phase while turning around in place!
    physics.walkPhase += Math.abs(yawDelta) * 5.2;
  } else {
    physics.walkPhase = lerp(
      physics.walkPhase,
      Math.round(physics.walkPhase / Math.PI) * Math.PI,
      clamp(safeDt * 6, 0, 1)
    );
  }

  if (state === 'knead') {
    physics.kneadPhase += safeDt * 9.5;
  }

  // Squash & stretch
  let targetTilt = 0;
  let targetSquashX = 1 + physics.landSquash * 0.22;
  let targetSquashY = 1 - physics.landSquash * 0.2;
  let targetMouth = 0;

  if (state === 'leap') {
    physics.leapProgress = clamp(physics.stateTime / LEAP_DURATION, 0, 1);
    const p = physics.leapProgress;
    if (p < 0.06) {
      // Quick spring-off dip!
      const c = Math.sin((p / 0.06) * Math.PI * 0.5);
      physics.leapStretch = 0;
      targetSquashX = 1 + 0.14 * c;
      targetSquashY = 1 - 0.16 * c;
    } else if (p < 0.92) {
      // Smooth continuous airborne parabolic stretch!
      const airT = (p - 0.06) / 0.86;
      const arc = Math.sin(airT * Math.PI);
      physics.leapStretch = arc;
      targetSquashX = 1 - 0.08 * arc;
      targetSquashY = 1 + 0.1 * arc;
    } else {
      // Soft landing cushion!
      const landT = (p - 0.92) / 0.08;
      const bump = Math.sin(landT * Math.PI);
      physics.leapStretch = 0;
      targetSquashX = 1 + 0.16 * bump;
      targetSquashY = 1 - 0.16 * bump;
    }
  } else {
    physics.leapProgress = 0;
    physics.leapStretch = lerp(physics.leapStretch, 0, clamp(safeDt * 14, 0, 1));
  }

  if (state === 'stalk' || state === 'walk') {
    targetSquashX = 1.07 + Math.sin(physics.totalTime * 11) * 0.025;
    targetSquashY = 0.84;
  } else if (state === 'startle') {
    targetSquashX = 0.92 + Math.sin(physics.totalTime * 36) * 0.03;
    targetSquashY = 1.12;
  } else if (state === 'run') {
    const bob = Math.abs(Math.sin(physics.walkPhase));
    targetSquashX += 0.06 * bob;
    targetSquashY -= 0.045 * bob;
  } else if (state === 'swat') {
    physics.swatProgress = clamp(physics.stateTime / 0.48, 0, 1);
    targetTilt = -0.06 * Math.sin(physics.swatProgress * Math.PI);
    // Fire delicate comic impact burst right at the exact diagonal slap moment!
    if (physics.swatProgress >= 0.4 && !physics.swatImpactSpawned) {
      physics.swatImpactSpawned = true;
      physics.squashX = 1.14;
      physics.squashY = 0.88;
      spawnSwatParticles(physics, config.size, false);
    }
  } else if (state === 'pounce') {
    physics.swatProgress = clamp(physics.stateTime / 0.64, 0, 1);
    const p = physics.swatProgress;
    if (p < 0.22) {
      // Grounded wind-up coil!
      const c = Math.sin((p / 0.22) * Math.PI * 0.5);
      physics.leapStretch = 0;
      targetSquashX = 1 + 0.15 * c;
      targetSquashY = 1 - 0.2 * c;
    } else if (p < 0.84) {
      // Parabolic pounce stretch!
      const t = (p - 0.22) / 0.62;
      const arc = 4 * t * (1 - t);
      physics.leapStretch = arc;
      targetSquashX = 1 - 0.08 * arc;
      targetSquashY = 1 + 0.08 * arc;
    } else {
      // Snappy capture landing squash!
      const landT = (p - 0.84) / 0.16;
      const bump = Math.sin(landT * Math.PI);
      physics.leapStretch = 0;
      targetSquashX = 1 + 0.18 * bump;
      targetSquashY = 1 - 0.18 * bump;
    }
  } else if (state === 'roll') {
    // Ensure roll always anchors at the cat's CURRENT position even if entered with state === prevState
    if (!physics.rollAnchorActive) {
      physics.rollAnchorX = physics.pos.x;
      physics.rollAnchorY = physics.pos.y;
      physics.rollAnchorYaw = physics.yaw;
      physics.rollOrbitAngle = 0;
      physics.rollAnchorActive = true;
    }
    // Seamless continuous forward somersault along a closed floor loop (4 rolls = back to start!)
    const prevPelvisRoll = physics.rollPelvisAngle;
    const remaining = physics.rollTargetAngle - physics.rollAngle;
    const step = clamp(remaining * 8.5, -10.5, 10.5) * safeDt;
    if (Math.abs(remaining) <= Math.abs(step) + 0.02) {
      physics.rollAngle = physics.rollTargetAngle;
    } else {
      physics.rollAngle += step;
    }
    // Elastic lumbar lag: pelvis follows head/shoulders smoothly (capped at ~64° twist)
    const pelvisGap = physics.rollAngle - physics.rollPelvisAngle;
    physics.rollPelvisAngle += pelvisGap * clamp(safeDt * 8.2, 0, 1);
    const clampedGap = clamp(physics.rollAngle - physics.rollPelvisAngle, -1.12, 1.12);
    physics.rollPelvisAngle = physics.rollAngle - clampedGap;

    const dPelvis = physics.rollPelvisAngle - prevPelvisRoll;
    physics.rollOrbitAngle += dPelvis / ROLLS_PER_CIRCLE;
    const orbitR = ROLL_CIRCLE_RADIUS * config.size;
    const psi0 = physics.rollAnchorYaw;
    const psi = psi0 + physics.rollOrbitAngle;
    physics.pos.x = physics.rollAnchorX - orbitR * (Math.sin(psi) - Math.sin(psi0));
    physics.pos.y = physics.rollAnchorY - orbitR * (Math.cos(psi) - Math.cos(psi0));
    physics.yaw = wrapAngle(psi);
    physics.targetYaw = physics.yaw;
    physics.facing = Math.sin(physics.yaw) >= 0 ? 1 : -1;

    targetSquashX = 0.98;
    targetSquashY = 0.94;
  } else if (state === 'nap') {
    const breath = Math.sin(physics.totalTime * 2.1);
    targetSquashX = 1 + 0.032 * breath;
    targetSquashY = 1 - 0.028 * breath;
    if (
      physics.stateTime > 0.35 &&
      Math.floor(physics.stateTime / 1.15) !== Math.floor((physics.stateTime - safeDt) / 1.15)
    ) {
      spawnZParticle(physics, config.size);
    }
  } else if (state === 'knead') {
    const purrBob = Math.sin(physics.totalTime * 9.0);
    targetSquashX = 1.04 + purrBob * 0.02;
    targetSquashY = 0.96 - purrBob * 0.02;
    if (
      physics.stateTime > 0.18 &&
      Math.floor(physics.stateTime / 0.52) !== Math.floor((physics.stateTime - safeDt) / 0.52)
    ) {
      spawnHeartParticle(physics, config.size);
    }
  } else if (state === 'meow') {
    const p = clamp(physics.stateTime / 0.72, 0, 1);
    targetMouth = Math.sin(p * Math.PI);
    targetSquashY = 1 + 0.04 * targetMouth;
    targetSquashX = 1 - 0.02 * targetMouth;
  }

  physics.bodyTilt = lerp(physics.bodyTilt, targetTilt, clamp(safeDt * 12, 0, 1));
  physics.squashX = lerp(physics.squashX, targetSquashX, clamp(safeDt * 16, 0, 1));
  physics.squashY = lerp(physics.squashY, targetSquashY, clamp(safeDt * 16, 0, 1));
  physics.mouthOpen = lerp(physics.mouthOpen, targetMouth, clamp(safeDt * 18, 0, 1));

  if (state !== 'roll') {
    const prevPelvisRoll = physics.rollPelvisAngle;
    physics.rollAngle = lerpAngle(physics.rollAngle, 0, clamp(safeDt * 14, 0, 1));
    physics.rollPelvisAngle = lerpAngle(physics.rollPelvisAngle, 0, clamp(safeDt * 14, 0, 1));
    physics.rollTargetAngle = 0;
    if (physics.rollAnchorActive) {
      const dFinish = wrapAngle(physics.rollPelvisAngle - prevPelvisRoll);
      if (Math.abs(dFinish) > 0.0001) {
        physics.rollOrbitAngle += dFinish / ROLLS_PER_CIRCLE;
        const orbitR = ROLL_CIRCLE_RADIUS * config.size;
        const psi0 = physics.rollAnchorYaw;
        const psi = psi0 + physics.rollOrbitAngle;
        physics.pos.x = physics.rollAnchorX - orbitR * (Math.sin(psi) - Math.sin(psi0));
        physics.pos.y = physics.rollAnchorY - orbitR * (Math.cos(psi) - Math.cos(psi0));
        physics.yaw = wrapAngle(psi);
        physics.targetYaw = physics.yaw;
        physics.facing = Math.sin(physics.yaw) >= 0 ? 1 : -1;
      }
    }
  }
  if (state !== 'swat' && state !== 'pounce') {
    physics.swatProgress = 0;
  }

  // Head leads the turn (Purr and turn!) and looks curiously toward nearby pointer when calm
  let targetHeadYaw = 0;
  if (isTurningInPlace) {
    targetHeadYaw = clamp(yawDiff * 0.55, -0.48, 0.48);
  } else if (state === 'walk' || state === 'run' || state === 'stalk') {
    targetHeadYaw = clamp(yawDiff * 0.35, -0.32, 0.32);
  } else if (state !== 'nap' && rawDist < 220 * config.size) {
    targetHeadYaw = clamp(wrapAngle(Math.atan2(dxPtr, dyPtr) - physics.yaw) * 0.32, -0.34, 0.34);
  }
  physics.headYaw = lerp(physics.headYaw, targetHeadYaw, clamp(safeDt * 8.5, 0, 1));

  // Head tilt & gaze tracking
  const curiousTilt =
    (state === 'idle' && rawDist < 120 * config.size
      ? clamp(dxPtr / (120 * config.size), -1, 1) * 0.22
      : state === 'typing'
        ? Math.sin(physics.totalTime * 3.8) * 0.14
        : state === 'knead'
          ? Math.sin(physics.totalTime * 5.2) * 0.13
          : 0) +
    clamp(yawDiff, -1, 1) * 0.08 * physics.turnBlend;

  physics.headTilt = lerp(physics.headTilt, curiousTilt, clamp(safeDt * 7.5, 0, 1));
  physics.gazeX = lerp(
    physics.gazeX,
    state === 'nap' ? 0 : clamp((dxPtr / 130) * physics.facing, -1, 1),
    clamp(safeDt * 10, 0, 1)
  );
  physics.gazeY = lerp(
    physics.gazeY,
    state === 'nap' ? 0 : clamp(dyPtr / 130, -1, 1),
    clamp(safeDt * 10, 0, 1)
  );

  // Ear twitch
  if (Math.random() < safeDt * 0.75 && state !== 'nap') {
    if (Math.random() < 0.5) physics.earTwitchL = 1;
    else physics.earTwitchR = 1;
  }
  physics.earTwitchL = Math.max(0, physics.earTwitchL - safeDt * 5.5);
  physics.earTwitchR = Math.max(0, physics.earTwitchR - safeDt * 5.5);

  // Natural blinking
  if (state === 'nap' || state === 'knead' || state === 'yawn') {
    physics.blinkAmount = lerp(physics.blinkAmount, 1, clamp(safeDt * 10, 0, 1));
  } else if (state === 'groom') {
    physics.blinkAmount = lerp(physics.blinkAmount, 0.62, clamp(safeDt * 8, 0, 1));
  } else {
    physics.blinkTimer -= safeDt;
    if (physics.blinkTimer <= 0) {
      if (physics.blinkTimer > -0.14) {
        physics.blinkAmount = Math.sin(((-physics.blinkTimer) / 0.14) * Math.PI);
      } else {
        physics.blinkAmount = 0;
        physics.blinkTimer = 2.6 + Math.random() * 3.8;
      }
    } else {
      physics.blinkAmount = lerp(physics.blinkAmount, 0, clamp(safeDt * 16, 0, 1));
    }
  }

  // Dynamic 3D 7-segment tail anchored cleanly at pelvis of seamless SkinnedMesh rig
  const segLen = 3.9;
  const tail = physics.tail3D;
  const nap = physics.napBlend;
  const str = physics.stretchBlend;
  const t = physics.totalTime;

  // Pelvis anchor (z = -9.8, y = 14.0) with progressive-flexibility wave & turn inertia!
  tail[0].x = lerp(0, 2.4, nap);
  tail[0].y = lerp(14.0, 9.6, nap) - physics.loafBlend * 1.6 + str * 1.6;
  tail[0].z = lerp(-9.8, -8.5, nap);

  const turnInertia = clamp(-yawDelta * 26, -3.2, 3.2);
  const curlDir = physics.facing >= 0 ? 1 : -1;

  for (let i = 1; i < tail.length; i++) {
    const prev = tail[i - 1];
    const seg = tail[i];
    const frac = i / (tail.length - 1);
    const flex = 0.25 + frac * frac * 0.95; // stiff near pelvis, silky whippy at tip!

    let gx = turnInertia * flex + Math.sin(t * 2.6 - i * 0.65) * (0.9 + flex * 1.4);
    let gy = 3.2 + frac * 1.8;
    let gz = -2.4 + frac * 1.6;

    if (state === 'idle' || state === 'typing' || state === 'meow' || state === 'knead' || state === 'yawn' || state === 'groom') {
      if ((state === 'idle' || state === 'yawn') && physics.loafBlend > 0.35) {
        // Half-sit/half-lie Sphinx Loaf: smooth downward slope resting along floor behind rump
        gx =
          turnInertia * flex * 0.4 +
          curlDir * (0.6 + frac * 0.9) +
          Math.sin(t * 1.7 - i * 0.6) * (0.16 + flex * 0.4);
        gy = -1.8 * (1 - frac * 0.35);
        gz = -3.8 + frac * 0.4;
      } else if (state === 'idle' && (physics.turnBlend > 0.2 || (physics.sitBlend < 0.25 && physics.loafBlend < 0.25))) {
        // Purr and turn / standing idle: graceful smooth upright S-curve (35° -> 90° smoothly!)
        const elev = 0.62 + frac * 0.96;
        gx = turnInertia * flex * 1.1 + Math.sin(t * 2.4 - i * 0.55) * (0.28 + flex * 0.72);
        gy = Math.sin(elev) * 4.0;
        gz = -Math.cos(elev) * 4.0;
      } else {
        // Seated resting: hugs low around the side of the seated hip with a gentle curled tip
        const sweep = frac * 1.85;
        gx =
          turnInertia * flex * 0.5 +
          curlDir * Math.sin(sweep) * 3.6 +
          Math.sin(t * 2.0 - i * 0.55) * (0.22 + flex * 0.55);
        gy = i <= 2 ? -2.2 + frac * 1.4 : -0.3 + Math.max(0, frac - 0.55) * 3.2;
        gz = -Math.cos(sweep) * 3.6;
      }
    } else if (state === 'startle' || physics.furPuff > 0.35) {
      const elev = 0.82 + frac * 0.88;
      gx = Math.sin(t * 24 - i) * 0.6;
      gy = Math.sin(elev) * 4.2;
      gz = -Math.cos(elev) * 4.2;
    } else if (state === 'stalk' || state === 'walk') {
      // Completely still, low, and straight back while stalking prey (no wagging or twitching!)
      gx = turnInertia * flex * 0.16;
      gy = -0.2;
      gz = -5.3;
    } else if (state === 'roll') {
      // Counterbalance C-curve sweep as the pelvis rolls belly-up and over!
      const rollDir = physics.rollDirection || 1;
      const supine = 0.5 * (1 - Math.cos(physics.rollPelvisAngle));
      gx = -rollDir * (0.4 + frac * 1.4) * (0.35 + 0.65 * supine) + Math.sin(t * 5 - i * 0.5) * 0.25;
      gy = 0.25 - 0.5 * supine * (1 - frac);
      gz = -4.3;
    } else if (state === 'swat') {
      // Dip slightly for counterbalance on wind-up, whip smoothly upright on slam!
      if (physics.swatProgress < 0.31) {
        gx = Math.sin(t * 6 - i * 0.5) * 0.5;
        gy = -0.4 + frac * 1.4;
        gz = -4.2;
      } else {
        const elev = 0.68 + frac * 1.05;
        gx = Math.sin(t * 10 - i * 0.55) * 0.35;
        gy = Math.sin(elev) * 4.2;
        gz = -Math.cos(elev) * 4.2;
      }
    } else if (state === 'run') {
      // Stream straight back ~22° above horizontal (slightly higher on stretch, lower on gather)
      const ext = Math.sin(physics.walkPhase);
      gx = turnInertia * flex + Math.sin(t * 16 - i * 0.55) * (0.45 + flex * 0.9);
      gy = 1.9 + ext * 0.7;
      gz = -5.0;
    } else if (state === 'leap' || state === 'pounce') {
      gx = turnInertia * flex + Math.sin(t * 16 - i * 0.55) * (0.5 + flex * 1.1);
      gy = 0.35 + frac * 0.25;
      gz = -5.3;
    } else if (state === 'nap') {
      // Exits straight-back-sideways (~20°) so root bend stays < 60°, then sweeps smoothly around side!
      const ang = (0.08 + frac * 0.95) * Math.PI * 0.72;
      gx = curlDir * Math.sin(ang) * 3.7;
      gy = i === 1 ? -0.35 : i === 2 ? -0.95 : -0.45;
      gz = -Math.cos(ang) * 3.7;
    } else if (state === 'stretch') {
      // Silky continuous question-mark elevation curve (~11° per segment, zero kinks!)
      const elev = 0.72 + frac * 1.15;
      gx = Math.sin(t * 2.8 - i * 0.45) * (0.18 + flex * 0.42);
      gy = Math.sin(elev) * 4.1;
      gz = -Math.cos(elev) * 4.1;
    } else {
      // Low stealth fallback tail (matches stalk)
      gx = turnInertia * flex * 0.16;
      gy = -0.2;
      gz = -5.3;
    }

    const goalX = prev.x + gx;
    const goalY = prev.y + gy;
    const goalZ = prev.z + gz;

    const k = clamp(safeDt * (state === 'roll' ? 22 : 14), 0, 1);
    seg.vx = lerp(seg.vx, (goalX - seg.x) * 16, k);
    seg.vy = lerp(seg.vy, (goalY - seg.y) * 16, k);
    seg.vz = lerp(seg.vz, (goalZ - seg.z) * 16, k);
    seg.x += seg.vx * safeDt;
    seg.y += seg.vy * safeDt;
    seg.z += seg.vz * safeDt;

    const sdx = seg.x - prev.x;
    const sdy = seg.y - prev.y;
    const sdz = seg.z - prev.z;
    const sd = Math.hypot(sdx, sdy, sdz) || 0.0001;
    seg.x = prev.x + (sdx / sd) * segLen;
    seg.y = prev.y + (sdy / sd) * segLen;
    seg.z = prev.z + (sdz / sd) * segLen;
    if ((state === 'idle' || state === 'yawn') && physics.loafBlend > 0.35) {
      seg.y = Math.max(2.2, seg.y);
    } else if (state === 'nap') {
      seg.y = Math.max(2.1, seg.y);
    } else if (
      (state === 'idle' || state === 'typing' || state === 'meow' || state === 'knead' || state === 'groom') &&
      physics.sitBlend > 0.35
    ) {
      seg.y = Math.max(2.2, seg.y);
    }
  }

  // Update floating particles
  const alive: FloatingParticle[] = [];
  for (const p of physics.particles) {
    p.age += safeDt;
    if (p.age < p.maxAge) {
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      if (p.kind === 'spark' || p.kind === 'impact-dash') {
        p.vx *= Math.pow(0.06, safeDt);
        p.vy *= Math.pow(0.06, safeDt);
      }
      alive.push(p);
    }
  }
  physics.particles = alive;

  return {
    distanceToTarget: distToTarget,
    pointerSpeed: 0,
  };
}
