import { describe, expect, it } from 'vitest';
import { ACTION_DURATIONS, CatStateMachine } from '../state-machine.js';

describe('CatStateMachine', () => {
  it('starts in idle state', () => {
    const fsm = new CatStateMachine();
    expect(fsm.state).toBe('idle');
  });

  it('transitions across stalk (up to previous walk speed + hold), walk, run, and leap with 5-7s leap cooldown', () => {
    const fsm = new CatStateMachine({ random: () => 0.5 }); // cooldown = 6.0s
    // Sustained move below 300 px/s (distance < 180) for >= 0.22s enters stalk!
    fsm.update({ dt: 0.12, distanceToTarget: 90, pointerSpeed: 220, paused: false });
    fsm.update({ dt: 0.14, distanceToTarget: 90, pointerSpeed: 220, paused: false });
    expect(fsm.state).toBe('stalk');
    // Stopping right after stalking holds crouched pose for ~1.5s before rising to idle!
    fsm.update({ dt: 0.5, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    expect(fsm.state).toBe('stalk');
    fsm.update({ dt: 1.2, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    expect(fsm.state).toBe('idle');

    // 300..650 px/s enters walk
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 95, pointerSpeed: 450, paused: false })
    ).toBe('walk');
    // Keeps stepping until very close (<= 4.5px)
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 8, pointerSpeed: 0, paused: false })
    ).toBe('walk');
    // >= 650 px/s or distance >= 210 enters run
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 170, pointerSpeed: 760, paused: false })
    ).toBe('run');
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 230, pointerSpeed: 400, paused: false })
    ).toBe('run');
    // Already running -> does NOT interrupt into jerky leap!
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 340, pointerSpeed: 1600, paused: false })
    ).toBe('run');
    // Once back in calm idle, fast far move triggers leap cleanly with 5-7s cooldown!
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 0, pointerSpeed: 0, paused: false })
    ).toBe('idle');
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 340, pointerSpeed: 1600, paused: false })
    ).toBe('leap');
    expect(fsm.leapCooldown).toBeGreaterThanOrEqual(5);
    expect(fsm.leapCooldown).toBeLessThanOrEqual(7);

    // Finish leap (0.68s 3-phase) -> rapid move during cooldown falls back to 'run', NOT 'leap'!
    fsm.update({ dt: ACTION_DURATIONS.leap + 0.05, distanceToTarget: 340, pointerSpeed: 1600, paused: false });
    expect(fsm.state).toBe('run');

    // Even after cooldown expires, NEVER trigger jerky leap while already actively running!
    fsm.update({ dt: 6.2, distanceToTarget: 340, pointerSpeed: 1600, paused: false });
    expect(fsm.state).toBe('run');

    // Once calm/idle again, leap triggers cleanly!
    fsm.update({ dt: 0.016, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    expect(fsm.state).toBe('idle');
    fsm.update({ dt: 0.016, distanceToTarget: 340, pointerSpeed: 1600, paused: false });
    expect(fsm.state).toBe('leap');
  });

  it('never enters stalk when stopping after fast mouse movement', () => {
    const fsm = new CatStateMachine();
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 180, pointerSpeed: 900, paused: false })
    ).toBe('run');

    // Decelerate through slow speeds right after running -> must transition run -> walk -> idle, NEVER stalk!
    expect(
      fsm.update({ dt: 0.05, distanceToTarget: 30, pointerSpeed: 180, paused: false })
    ).toBe('walk');
    expect(
      fsm.update({ dt: 0.08, distanceToTarget: 12, pointerSpeed: 40, paused: false })
    ).toBe('walk');
    expect(
      fsm.update({ dt: 0.05, distanceToTarget: 0, pointerSpeed: 0, paused: false })
    ).toBe('idle');
  });

  it('handles left-click swat, right-click swat, double-click pounce, and scroll roll', () => {
    const fsm = new CatStateMachine();
    expect(fsm.onLeftClick()).toBe('swat');
    fsm.update({ dt: ACTION_DURATIONS.swat + 0.05, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    expect(fsm.state).toBe('idle');

    expect(fsm.onRightClick()).toBe('swat');
    fsm.update({ dt: ACTION_DURATIONS.swat + 0.05, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    expect(fsm.state).toBe('idle');

    expect(fsm.onDoubleClick()).toBe('pounce');
    fsm.update({ dt: ACTION_DURATIONS.pounce + 0.05, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    expect(fsm.state).toBe('idle');

    expect(fsm.onScroll()).toBe('roll');
    // Stationary pointer must let roll finish naturally
    expect(
      fsm.update({ dt: 0.1, distanceToTarget: 60, pointerSpeed: 0, paused: false })
    ).toBe('roll');
    fsm.update({ dt: ACTION_DURATIONS.roll + 0.05, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    expect(fsm.state).toBe('idle');
  });

  it('ignores tiny scroll-wheel jitter and interrupts roll on intentional pointer travel', () => {
    const fsm = new CatStateMachine();
    expect(fsm.onScroll()).toBe('roll');
    expect(
      fsm.update({ dt: 0.08, distanceToTarget: 60, pointerSpeed: 0, paused: false })
    ).toBe('roll');
    // Small hand jitter while turning scroll wheel must NOT cancel rolling
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 15, pointerSpeed: 90, paused: false })
    ).toBe('roll');
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 20, pointerSpeed: 150, paused: false })
    ).toBe('roll');
    // Intentional movement immediately interrupts roll
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 50, pointerSpeed: 400, paused: false })
    ).toBe('walk');

    expect(fsm.onScroll()).toBe('roll');
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 120, pointerSpeed: 800, paused: false })
    ).toBe('run');

    expect(fsm.onScroll()).toBe('roll');
    // Slow deliberate drag far from cat also interrupts roll
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 80, pointerSpeed: 60, paused: false })
    ).toBe('walk');
  });

  it('yawns before curling up to nap after prolonged inactivity, then stretches on wake', () => {
    const fsm = new CatStateMachine({
      napAfterSeconds: 5,
      groomIntervalSeconds: 99,
    });
    for (let i = 0; i < 60; i++) {
      fsm.update({ dt: 0.1, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    }
    expect(fsm.state).toBe('yawn');

    // After yawn completes, transitions automatically into nap
    fsm.update({ dt: ACTION_DURATIONS.yawn + 0.05, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    expect(fsm.state).toBe('nap');

    // Static cursor distance without movement must keep cat peacefully asleep
    expect(
      fsm.update({ dt: 0.2, distanceToTarget: 60, pointerSpeed: 0, paused: false })
    ).toBe('nap');

    // Actual cursor movement (pointerSpeed > 35) wakes smoothly with a stretch
    expect(
      fsm.update({ dt: 0.016, distanceToTarget: 60, pointerSpeed: 260, paused: false })
    ).toBe('stretch');

    expect(
      fsm.update({ dt: ACTION_DURATIONS.stretch + 0.02, distanceToTarget: 60, pointerSpeed: 260, paused: false })
    ).toBe('walk');
  });

  it('supports startle, kneading, and typing states', () => {
    const fsm = new CatStateMachine();
    expect(fsm.onStartle()).toBe('startle');
    fsm.update({ dt: ACTION_DURATIONS.startle + 0.05, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    expect(fsm.state).toBe('idle');

    expect(fsm.onTyping()).toBe('typing');
    fsm.update({ dt: ACTION_DURATIONS.typing + 0.05, distanceToTarget: 0, pointerSpeed: 0, paused: false });
    expect(fsm.state).toBe('idle');

    expect(fsm.triggerAction('knead')).toBe('knead');
  });

  it('triggers ambient idle behaviors (groom / meow / roll)', () => {
    const fsmGroom = new CatStateMachine({ groomIntervalSeconds: 1, random: () => 0.2 });
    expect(
      fsmGroom.update({ dt: 1.1, distanceToTarget: 0, pointerSpeed: 0, paused: false })
    ).toBe('groom');

    const fsmMeow = new CatStateMachine({ groomIntervalSeconds: 1, random: () => 0.65 });
    expect(
      fsmMeow.update({ dt: 1.1, distanceToTarget: 0, pointerSpeed: 0, paused: false })
    ).toBe('meow');

    const fsmRoll = new CatStateMachine({ groomIntervalSeconds: 1, random: () => 0.9 });
    expect(
      fsmRoll.update({ dt: 1.1, distanceToTarget: 0, pointerSpeed: 0, paused: false })
    ).toBe('roll');
  });

  it('freezes state progression when paused', () => {
    const fsm = new CatStateMachine({ napAfterSeconds: 2, groomIntervalSeconds: 99 });
    fsm.update({ dt: 10, distanceToTarget: 0, pointerSpeed: 0, paused: true });
    expect(fsm.state).toBe('idle');
    expect(fsm.idleElapsed).toBe(0);
  });
});
