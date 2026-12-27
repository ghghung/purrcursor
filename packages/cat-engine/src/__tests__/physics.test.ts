import { describe, expect, it } from 'vitest';
import { createInitialPhysics, stepPhysics, wrapAngle } from '../physics.js';
import { createDefaultConfig } from '../presets.js';
import { sampleFelineFootPath, solveLegIK, WALK_PHASE_OFFSETS } from '../renderer.js';
import { ACTION_DURATIONS } from '../state-machine.js';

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

  it('coils on wind-up, stretches mid-air along a paced 1.05s parabola during leap, and squashes on landing', () => {
    const p = createInitialPhysics(100, 100);
    p.pointer.x = 500;
    p.pointer.y = 100;

    stepPhysics(p, 'leap', 'idle', cfg, 0.016);
    for (let i = 0; i < 8; i++) {
      stepPhysics(p, 'leap', 'leap', cfg, 0.02);
    }
    // Anticipation wind-up coil phase (0..0.22 of 1.05s)
    expect(p.leapProgress).toBeLessThan(0.22);
    expect(p.leapStretch).toBe(0);
    expect(p.pos.x).toBeLessThan(110);

    // First airborne frames (safeDt max is 0.05) advance smoothly rather than teleporting
    stepPhysics(p, 'leap', 'leap', cfg, 0.04);
    stepPhysics(p, 'leap', 'leap', cfg, 0.04);
    expect(p.leapProgress).toBeGreaterThan(0.22);
    expect(p.pos.x).toBeLessThan(200);

    // Airborne parabolic stretch apex (~0.53 of 1.05s)
    for (let i = 0; i < 14; i++) {
      stepPhysics(p, 'leap', 'leap', cfg, 0.022);
    }
    expect(p.leapStretch).toBeGreaterThan(0.8);
    expect(p.earFold).toBeGreaterThan(0.5);
    expect(p.pos.x).toBeGreaterThan(180);

    stepPhysics(p, 'idle', 'leap', cfg, 0.016);
    expect(p.landSquash).toBeGreaterThan(0.8);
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
