import { describe, expect, it } from 'vitest';
import { createInitialPhysics, ROLLS_PER_CIRCLE, stepPhysics, wrapAngle } from '../physics.js';
import { createDefaultConfig } from '../presets.js';
import { sampleFelineFootPath, solveLegIK, WALK_PHASE_OFFSETS } from '../renderer.js';
import { ACTION_DURATIONS, CatStateMachine } from '../state-machine.js';

describe('3D Physics & Feline Kinematics', () => {
  const cfg = createDefaultConfig();

  it('wraps angles into [-PI, PI]', () => {
    expect(wrapAngle(Math.PI * 2)).toBeCloseTo(0);
    expect(wrapAngle(Math.PI * 1.5)).toBeCloseTo(-Math.PI / 2);
    expect(wrapAngle(-Math.PI * 1.5)).toBeCloseTo(Math.PI / 2);
  });

  it('turns smoothly in 360° toward pointer direction while walking', () => {
    const p = createInitialPhysics(100, 100);
    p.pointer.x = 100;
    p.pointer.y = 0;

    for (let i = 0; i < 40; i++) {
      stepPhysics(p, 'walk', 'walk', cfg, 0.02);
    }
    expect(Math.abs(p.yaw)).toBeGreaterThan(2.5);

    p.pointer.x = p.pos.x + 200;
    p.pointer.y = p.pos.y;
    for (let i = 0; i < 40; i++) {
      stepPhysics(p, 'walk', 'walk', cfg, 0.02);
    }
    expect(p.yaw).toBeGreaterThan(1.1);
    expect(p.yaw).toBeLessThan(2.0);
  });

  it('progresses continuously stand -> sit -> loaf without re-standing after groom, and steps to turn around', () => {
    const p = createInitialPhysics(100, 100);
    p.sitBlend = 0;
    p.loafBlend = 0;
    p.idleRestTime = 0;
    p.napBlend = 0;

    // 0..1.5s of idle -> stays standing!
    for (let i = 0; i < 50; i++) {
      stepPhysics(p, 'idle', 'idle', cfg, 0.03);
    }
    expect(p.sitBlend).toBeLessThan(0.1);
    expect(p.loafBlend).toBeLessThan(0.1);

    // ~3.5s total in idle -> smoothly seated!
    for (let i = 0; i < 65; i++) {
      stepPhysics(p, 'idle', 'idle', cfg, 0.03);
    }
    expect(p.sitBlend).toBeGreaterThan(0.85);

    // Returning from groom -> idle MUST stay seated (NEVER stand back up!)
    stepPhysics(p, 'groom', 'idle', cfg, 0.03);
    for (let i = 0; i < 20; i++) {
      stepPhysics(p, 'groom', 'groom', cfg, 0.03);
    }
    stepPhysics(p, 'idle', 'groom', cfg, 0.03);
    for (let i = 0; i < 15; i++) {
      stepPhysics(p, 'idle', 'idle', cfg, 0.03);
    }
    expect(p.sitBlend).toBeGreaterThan(0.85);

    // Past 6.0s total rest -> smoothly transitions into half-sit/half-lie Sphinx Loaf!
    for (let i = 0; i < 120; i++) {
      stepPhysics(p, 'idle', 'idle', cfg, 0.03);
    }
    expect(p.loafBlend).toBeGreaterThan(0.85);

    // Turning around while standing facing away (yaw = 2.8) triggers step-by-step turnBlend!
    const pTurn = createInitialPhysics(100, 100);
    pTurn.yaw = 2.8;
    pTurn.sitBlend = 0;
    pTurn.loafBlend = 0;
    pTurn.idleRestTime = 0;
    const startPhase = pTurn.walkPhase;
    for (let i = 0; i < 12; i++) {
      stepPhysics(pTurn, 'idle', 'idle', cfg, 0.03);
    }
    expect(pTurn.turnBlend).toBeGreaterThan(0.5);
    expect(pTurn.walkPhase).toBeGreaterThan(startPhase + 0.5);
    expect(pTurn.sitBlend).toBeLessThan(0.1);

    for (let i = 0; i < 30; i++) {
      stepPhysics(p, 'stalk', 'stalk', cfg, 0.03);
    }
    expect(p.crouchBlend).toBeGreaterThan(0.85);

    for (let i = 0; i < 40; i++) {
      stepPhysics(p, 'nap', 'nap', cfg, 0.03);
    }
    expect(p.napBlend).toBeGreaterThan(0.85);
    expect(p.sitBlend).toBeLessThan(0.1);
  });

  it('hops smoothly along a 0.78s arc while continuously following live pointer movement', () => {
    const p = createInitialPhysics(100, 100);
    p.pointer.x = 500;
    p.pointer.y = 100;

    // Immediate smooth forward motion (no frozen takeoff delay!)
    stepPhysics(p, 'leap', 'idle', cfg, 0.016);
    for (let i = 0; i < 4; i++) {
      stepPhysics(p, 'leap', 'leap', cfg, 0.02);
    }
    expect(p.pos.x).toBeGreaterThan(112);

    // Move pointer vertically mid-air -> cat immediately curves smoothly toward new live cursor Y!
    p.pointer.y = 320;
    for (let i = 0; i < 14; i++) {
      stepPhysics(p, 'leap', 'leap', cfg, 0.02);
    }
    expect(p.leapStretch).toBeGreaterThan(0.8);
    expect(p.earFold).toBeGreaterThan(0.5);
    expect(p.pos.y).toBeGreaterThan(140);

    stepPhysics(p, 'idle', 'leap', cfg, 0.016);
    expect(p.landSquash).toBeGreaterThan(0.8);

    // Leap travel speed at speed = 4.0 stays readable (within 1.4x of speed = 1.0)
    const fastCfg = createDefaultConfig({ speed: 4.0 });
    const p1 = createInitialPhysics(100, 100);
    const p4 = createInitialPhysics(100, 100);
    p1.pointer.x = 700;
    p1.pointer.y = 100;
    p4.pointer.x = 700;
    p4.pointer.y = 100;
    stepPhysics(p1, 'leap', 'idle', cfg, 0.016);
    stepPhysics(p4, 'leap', 'idle', fastCfg, 0.016);
    for (let i = 0; i < 20; i++) {
      stepPhysics(p1, 'leap', 'leap', cfg, 0.02);
      stepPhysics(p4, 'leap', 'leap', fastCfg, 0.02);
    }
    const dist1 = p1.pos.x - 100;
    const dist4 = p4.pos.x - 100;
    expect(dist4).toBeLessThanOrEqual(dist1 * 1.4);
  });

  it('settles cleanly with zero jitter at speed = 4.0 when pointer is stationary', () => {
    const fastCfg = createDefaultConfig({ speed: 4.0 });
    const fsm = new CatStateMachine();
    const p = createInitialPhysics(100, 100);
    p.pointer.x = 420;
    p.pointer.y = 260;

    let state = fsm.state;
    // Approach and arrive
    for (let i = 0; i < 40; i++) {
      const dist = Math.hypot(p.target.x - p.pos.x, p.target.y - p.pos.y);
      const prev = state;
      state = fsm.update({ dt: 0.016, distanceToTarget: dist, pointerSpeed: 0, paused: false });
      stepPhysics(p, state, prev, fastCfg, 0.016);
      if (state === 'idle' && i > 10) break;
    }
    expect(state).toBe('idle');

    // Over 60 subsequent stationary frames, cat must stay rock-steady in idle (< 0.5px drift)
    const restX = p.pos.x;
    const restY = p.pos.y;
    for (let i = 0; i < 60; i++) {
      const offsetDist = 24 * fastCfg.size;
      const dxPtr = p.pointer.x - p.pos.x;
      const dyPtr = p.pointer.y - p.pos.y;
      const rawDist = Math.hypot(dxPtr, dyPtr);
      const tx = rawDist > 6 ? p.pointer.x - (dxPtr / rawDist) * offsetDist : p.pointer.x - p.facing * offsetDist;
      const ty = rawDist > 6 ? p.pointer.y - (dyPtr / rawDist) * offsetDist : p.pointer.y;
      const dist = Math.hypot(tx - p.pos.x, ty - p.pos.y);
      const prev = state;
      state = fsm.update({ dt: 0.016, distanceToTarget: dist, pointerSpeed: 0, paused: false });
      stepPhysics(p, state, prev, fastCfg, 0.016);
      expect(state).not.toBe('walk');
      expect(Math.hypot(p.pos.x - restX, p.pos.y - restY)).toBeLessThan(0.5);
    }
  });

  it('rolls around a closed floor circle over 4 full barrel rolls and returns to the exact starting spot', () => {
    expect(ROLLS_PER_CIRCLE).toBe(4);
    const p = createInitialPhysics(250, 220);
    const startX = p.pos.x;
    const startY = p.pos.y;
    const startYaw = p.yaw;

    const runOneRoll = (isFirst: boolean) => {
      p.rollDirection = 1;
      p.rollTargetAngle = (Math.round(p.rollTargetAngle / (Math.PI * 2)) + 1) * Math.PI * 2;
      stepPhysics(p, 'roll', isFirst ? 'idle' : 'idle', cfg, 0.016);
      for (let i = 0; i < 65; i++) {
        stepPhysics(p, 'roll', 'roll', cfg, 0.016);
      }
      // Settle lumbar lag completely
      for (let i = 0; i < 35; i++) {
        stepPhysics(p, 'idle', i === 0 ? 'roll' : 'idle', cfg, 0.02);
      }
    };

    runOneRoll(true);
    expect(Math.hypot(p.pos.x - startX, p.pos.y - startY)).toBeGreaterThan(30);
    expect(wrapAngle(p.yaw - startYaw)).toBeCloseTo(Math.PI / 2, 1);

    runOneRoll(false);
    expect(Math.hypot(p.pos.x - startX, p.pos.y - startY)).toBeGreaterThan(50);

    runOneRoll(false);
    expect(Math.hypot(p.pos.x - startX, p.pos.y - startY)).toBeGreaterThan(30);

    runOneRoll(false);
    expect(Math.hypot(p.pos.x - startX, p.pos.y - startY)).toBeLessThan(2.0);
    expect(Math.abs(wrapAngle(p.yaw - startYaw))).toBeLessThan(0.08);
  });

  it('anchors roll at the cat current position after moving even when state === prevState === roll', () => {
    const p = createInitialPhysics(100, 100);
    p.pointer.x = 600;
    p.pointer.y = 400;
    for (let i = 0; i < 40; i++) {
      stepPhysics(p, 'run', 'run', cfg, 0.025);
    }
    expect(p.rollAnchorActive).toBe(false);
    const beforeX = p.pos.x;
    const beforeY = p.pos.y;
    expect(Math.hypot(beforeX - 100, beforeY - 100)).toBeGreaterThan(200);

    // Simulate controller.onScroll updating fsm.state to 'roll' before tick() runs
    p.rollDirection = 1;
    p.rollAngle = 0;
    p.rollPelvisAngle = 0;
    p.rollTargetAngle = Math.PI * 2;
    stepPhysics(p, 'roll', 'roll', cfg, 0.016);
    expect(p.rollAnchorActive).toBe(true);
    expect(Math.hypot(p.pos.x - beforeX, p.pos.y - beforeY)).toBeLessThan(5);
  });

  it('never flings off-screen when transitioning from 400% speed run straight into leap', () => {
    const fastCfg = createDefaultConfig({ speed: 4.0 });
    const p = createInitialPhysics(120, 200);
    const startX = p.pos.x;
    p.pointer.x = 600;
    p.pointer.y = 200;

    // One ultra-fast run frame (previously stored ~15,000 px/s velocity!)
    stepPhysics(p, 'run', 'idle', fastCfg, 0.016);

    // Transition immediately into leap toward (900, 200)
    p.pointer.x = 900;
    p.pointer.y = 200;
    stepPhysics(p, 'leap', 'run', fastCfg, 0.016);
    for (let i = 0; i < 52; i++) {
      stepPhysics(p, 'leap', 'leap', fastCfg, 0.016);
      expect(Number.isFinite(p.pos.x)).toBe(true);
      expect(Number.isFinite(p.pos.y)).toBe(true);
      expect(p.pos.x).toBeGreaterThanOrEqual(startX - 5);
      expect(p.pos.x).toBeLessThanOrEqual(900);
      expect(Math.hypot(p.vel.x, p.vel.y)).toBeLessThanOrEqual(1300);
    }
  });

  it('tightly locks onto fast pointers at speed = 4.0 with zero overshoot while keeping 1.0 smooth', () => {
    const fastCfg = createDefaultConfig({ speed: 4.0 });
    const pFast = createInitialPhysics(100, 100);
    pFast.pointer.x = 900;
    pFast.pointer.y = 100;

    const pNorm = createInitialPhysics(100, 100);
    pNorm.pointer.x = 900;
    pNorm.pointer.y = 100;

    for (let i = 0; i < 3; i++) {
      stepPhysics(pFast, 'run', 'run', fastCfg, 0.016);
      stepPhysics(pNorm, 'run', 'run', cfg, 0.016);
    }

    expect(pFast.pos.x).toBeGreaterThan(pFast.target.x - 10);
    expect(pFast.pos.x).toBeLessThanOrEqual(pFast.target.x + 1);
    expect(pNorm.pos.x).toBeLessThan(200);
  });

  it('rolls continuously across multiple 360° spins when scroll target increases', () => {
    const p = createInitialPhysics(100, 100);
    p.rollDirection = 1;
    p.rollAngle = 0;
    p.rollTargetAngle = Math.PI * 4; // two continuous spins
    stepPhysics(p, 'roll', 'idle', cfg, 0.016);
    for (let i = 0; i < 40; i++) {
      stepPhysics(p, 'roll', 'roll', cfg, 0.025);
    }
    expect(p.rollAngle).toBeGreaterThan(Math.PI * 2);

    const pRev = createInitialPhysics(100, 100);
    pRev.rollDirection = -1;
    pRev.rollAngle = 0;
    pRev.rollTargetAngle = -Math.PI * 2;
    stepPhysics(pRev, 'roll', 'idle', cfg, 0.016);
    for (let i = 0; i < 15; i++) {
      stepPhysics(pRev, 'roll', 'roll', cfg, 0.025);
    }
    expect(pRev.rollAngle).toBeLessThan(-1.0);
  });

  it('clears stale Z sleep particles immediately upon waking from nap', () => {
    const p = createInitialPhysics(100, 100);
    stepPhysics(p, 'nap', 'idle', cfg, 0.016);
    expect(p.particles.some((pt) => pt.kind === 'z')).toBe(true);

    stepPhysics(p, 'walk', 'nap', cfg, 0.016);
    expect(p.particles.some((pt) => pt.kind === 'z')).toBe(false);
  });

  it('restarts swatProgress cleanly from 0 on repeated same-spot swat re-triggers and matches 0.48s arc', () => {
    const p = createInitialPhysics(100, 100);
    p.pointer.x = 124;
    p.pointer.y = 100;

    stepPhysics(p, 'swat', 'idle', cfg, 0.016);
    for (let i = 0; i < 10; i++) {
      stepPhysics(p, 'swat', 'swat', cfg, 0.02);
    }
    expect(p.swatProgress).toBeGreaterThan(0.38);
    expect(p.swatProgress).toBeLessThan(0.5);

    // Simulate controller restartSwatOrPounce on same-spot repeated click
    p.stateTime = 0;
    p.swatProgress = 0;
    stepPhysics(p, 'swat', 'swat', cfg, 0.016);
    expect(p.swatProgress).toBeCloseTo(0.016 / 0.48, 3);
    expect(p.swatProgress).toBeLessThan(0.1);
  });

  it('keeps tail completely still and ears perked forward while stalking', () => {
    const p = createInitialPhysics(100, 100);
    p.pointer.x = 124;
    p.pointer.y = 100;

    // Settle into stalk pose
    for (let i = 0; i < 40; i++) {
      stepPhysics(p, 'stalk', 'stalk', cfg, 0.025);
    }
    expect(p.earFold).toBeLessThan(-0.08);
    const tipX1 = p.tail3D[p.tail3D.length - 1].x;

    // Advance time — tail tip must remain completely still (no wagging/twitching!)
    for (let i = 0; i < 30; i++) {
      stepPhysics(p, 'stalk', 'stalk', cfg, 0.03);
    }
    const tipX2 = p.tail3D[p.tail3D.length - 1].x;
    expect(Math.abs(tipX2 - tipX1)).toBeLessThan(0.15);
  });

  it('uses the exact same crouched stalking pose for walk, just moving faster', () => {
    const pStalk = createInitialPhysics(100, 100);
    pStalk.pointer.x = 600;
    pStalk.pointer.y = 100;
    const pWalk = createInitialPhysics(100, 100);
    pWalk.pointer.x = 600;
    pWalk.pointer.y = 100;

    for (let i = 0; i < 40; i++) {
      stepPhysics(pStalk, 'stalk', 'stalk', cfg, 0.025);
      stepPhysics(pWalk, 'walk', 'walk', cfg, 0.025);
    }

    expect(pWalk.crouchBlend).toBeGreaterThan(0.85);
    expect(pWalk.earFold).toBeLessThan(-0.08);
    expect(pWalk.squashY).toBeLessThan(0.88);
    expect(pWalk.pos.x).toBeGreaterThan(pStalk.pos.x + 80);

    const tipX1 = pWalk.tail3D[pWalk.tail3D.length - 1].x;
    for (let i = 0; i < 20; i++) {
      stepPhysics(pWalk, 'walk', 'walk', cfg, 0.025);
    }
    const tipX2 = pWalk.tail3D[pWalk.tail3D.length - 1].x;
    expect(Math.abs(tipX2 - tipX1)).toBeLessThan(0.15);
  });

  it('solves 2-bone feline leg IK accurately for both front elbows (-1) and hind knees (+1)', () => {
    const L1 = 5.6;
    const L2 = 5.4;
    for (const [tz, ty] of [
      [0, -9.2],
      [4.5, -9.2],
      [-4.5, -9.2],
      [2.0, -5.0],
    ] as const) {
      // Hind leg (+1): forward-pointing knee/stifle (kneeX > 0)
      const hind = solveLegIK(tz, ty, L1, L2, 1);
      const hindTheta = -hind.hipX;
      expect(L1 * Math.sin(hindTheta) + L2 * Math.sin(hindTheta - hind.kneeX)).toBeCloseTo(tz, 2);
      expect(-L1 * Math.cos(hindTheta) - L2 * Math.cos(hindTheta - hind.kneeX)).toBeCloseTo(ty, 2);
      expect(hind.kneeX).toBeGreaterThan(0);

      // Front leg (-1): backward-pointing elbow (kneeX < 0)
      const front = solveLegIK(tz, ty, L1, L2, -1);
      const frontTheta = -front.hipX;
      expect(L1 * Math.sin(frontTheta) + L2 * Math.sin(frontTheta - front.kneeX)).toBeCloseTo(tz, 2);
      expect(-L1 * Math.cos(frontTheta) - L2 * Math.cos(frontTheta - front.kneeX)).toBeCloseTo(ty, 2);
      expect(front.kneeX).toBeLessThan(0);
    }

    // Stance phase stays flat on ground (liftWeight=0); swing phase clearly lifts paw off floor (liftWeight>0.8)
    const stanceStart = sampleFelineFootPath(0.0, 0.64, 6.8, 9.8, 5.4);
    const stanceMid = sampleFelineFootPath(0.32, 0.64, 6.8, 9.8, 5.4);
    const swingPeak = sampleFelineFootPath(0.82, 0.64, 6.8, 9.8, 5.4);
    expect(stanceStart.y).toBeCloseTo(-9.8, 4);
    expect(stanceMid.y).toBeCloseTo(-9.8, 4);
    expect(stanceStart.liftWeight).toBe(0);
    expect(stanceMid.liftWeight).toBe(0);
    expect(stanceStart.z).toBeGreaterThan(stanceMid.z);
    expect(swingPeak.y).toBeGreaterThan(-5.0);
    expect(swingPeak.liftWeight).toBeGreaterThan(0.8);
  });

  it('walks in exact 4-beat feline order (BR/S-P -> FR/T-P -> BL/S-T -> FL/T-T) with at least 2-3 paws always grounded', () => {
    const stance = 0.72;
    const peakCycle: Record<keyof typeof WALK_PHASE_OFFSETS, number> = {
      br: 0,
      fr: 0,
      bl: 0,
      fl: 0,
    };
    const peakLift: Record<keyof typeof WALK_PHASE_OFFSETS, number> = {
      br: -1,
      fr: -1,
      bl: -1,
      fl: -1,
    };

    for (let i = 0; i < 200; i++) {
      const c = i / 200;
      let grounded = 0;
      for (const leg of ['br', 'fr', 'bl', 'fl'] as const) {
        const sample = sampleFelineFootPath(c + WALK_PHASE_OFFSETS[leg], stance, 6.2, 9.4, 2.1);
        if (sample.liftWeight === 0) grounded++;
        if (sample.liftWeight > peakLift[leg]) {
          peakLift[leg] = sample.liftWeight;
          peakCycle[leg] = c;
        }
      }
      // At least 2 (usually 3) paws MUST touch the ground at every instant!
      expect(grounded).toBeGreaterThanOrEqual(2);
    }

    // Order starting from BR (S-P): BR -> FR -> BL -> FL (wrapping mod 1)
    const afterBR = (val: number) => (val - peakCycle.br + 1) % 1;
    expect(afterBR(peakCycle.fr)).toBeCloseTo(0.25, 1);
    expect(afterBR(peakCycle.bl)).toBeCloseTo(0.5, 1);
    expect(afterBR(peakCycle.fl)).toBeCloseTo(0.75, 1);
  });

  it('turns calmly at <= 2.35 rad/s while idle with headYaw leading the turn direction', () => {
    const p = createInitialPhysics(100, 100);
    p.pointer.x = 120;
    p.pointer.y = 100;
    p.yaw = 2.8;
    p.sitBlend = 0;
    p.loafBlend = 0;
    p.idleRestTime = 0;
    const dt = 0.02;

    for (let i = 0; i < 15; i++) {
      const prevYaw = p.yaw;
      stepPhysics(p, 'idle', 'idle', cfg, dt);
      const yawRate = Math.abs(wrapAngle(p.yaw - prevYaw)) / dt;
      expect(yawRate).toBeLessThanOrEqual(2.35);
    }
    const remaining = wrapAngle(p.targetYaw - p.yaw);
    expect(Math.sign(p.headYaw)).toBe(Math.sign(remaining));
    expect(Math.abs(p.headYaw)).toBeGreaterThan(0.1);
  });

  it('slopes the tail cleanly down near the ground in Sphinx Loaf pose', () => {
    const p = createInitialPhysics(100, 100);
    p.sitBlend = 0;
    p.loafBlend = 1;
    p.idleRestTime = 8.0;
    for (let i = 0; i < 40; i++) {
      stepPhysics(p, 'idle', 'idle', cfg, 0.03);
    }
    expect(p.loafBlend).toBeGreaterThan(0.85);
    expect(p.tail3D[p.tail3D.length - 1].y).toBeLessThan(p.tail3D[0].y - 3.5);
  });

  it('keeps hind hipX + kneeX < 1.25 across normalized prowl/stalk IK cycle (no upward hook)', () => {
    const L1 = 5.2;
    const L2 = 4.6;
    const totalLen = L1 + L2;
    for (const [stance, strideZ, groundH, liftH] of [
      [0.74, totalLen * 0.44, totalLen * 0.84, totalLen * 0.14],
      [0.76, totalLen * 0.42, totalLen * 0.82, totalLen * 0.13],
    ] as const) {
      for (let i = 0; i < 100; i++) {
        const foot = sampleFelineFootPath(i / 100, stance, strideZ, groundH, liftH);
        const ik = solveLegIK(foot.z, foot.y, L1, L2, 1);
        expect(ik.hipX + ik.kneeX).toBeLessThan(1.25);
      }
    }
  });

  it('holds stretchBlend > 0.95 continuously through the ~1.12s full-stretch HOLD phase (2.15s total)', () => {
    const p = createInitialPhysics(100, 100);
    stepPhysics(p, 'stretch', 'idle', cfg, 0.016);
    // Advance to ~0.65s (entering hold plateau)
    for (let i = 0; i < 25; i++) {
      stepPhysics(p, 'stretch', 'stretch', cfg, 0.025);
    }
    expect(p.stretchBlend).toBeGreaterThan(0.95);
    // Advance through ~1.50s (still holding at full stretch!)
    for (let i = 0; i < 34; i++) {
      stepPhysics(p, 'stretch', 'stretch', cfg, 0.025);
      expect(p.stretchBlend).toBeGreaterThan(0.95);
    }
  });

  it('completes a full corkscrew barrel roll with head/shoulder lead and smooth pelvis catch-up', () => {
    const p = createInitialPhysics(100, 100);
    p.rollDirection = 1;
    p.rollAngle = 0;
    p.rollPelvisAngle = 0;
    p.rollTargetAngle = Math.PI * 2;
    const dt = 0.016;
    const steps = Math.floor(ACTION_DURATIONS.roll / dt);
    const midStep = Math.floor(0.3 / dt);
    stepPhysics(p, 'roll', 'idle', cfg, dt);
    for (let i = 1; i < steps; i++) {
      stepPhysics(p, 'roll', 'roll', cfg, dt);
      if (i === midStep) {
        const twist = p.rollAngle - p.rollPelvisAngle;
        expect(twist).toBeGreaterThanOrEqual(0.45);
        expect(twist).toBeLessThanOrEqual(1.15);
      }
    }
    expect(p.rollAngle).toBeGreaterThan(Math.PI * 1.85);
    expect(p.rollPelvisAngle).toBeGreaterThan(Math.PI * 1.65);

    // Returning to idle decays both angles back smoothly toward 0
    for (let i = 0; i < 40; i++) {
      stepPhysics(p, 'idle', i === 0 ? 'roll' : 'idle', cfg, 0.025);
    }
    expect(Math.abs(p.rollAngle)).toBeLessThan(0.08);
    expect(Math.abs(p.rollPelvisAngle)).toBeLessThan(0.08);
  });
});
