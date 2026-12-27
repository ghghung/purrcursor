import type { CatState, ManualAction } from './types.js';

export interface StateMachineInput {
  dt: number;
  distanceToTarget: number;
  pointerSpeed: number; // px/s
  paused: boolean;
}

export interface StateMachineOptions {
  napAfterSeconds?: number;
  walkDistance?: number;
  stalkMaxSpeed?: number;
  runSpeedThreshold?: number;
  leapSpeedThreshold?: number;
  leapDistanceThreshold?: number;
  groomIntervalSeconds?: number;
  random?: () => number;
}

const DEFAULT_NAP_AFTER = 16;
const DEFAULT_WALK_DISTANCE = 4.5;
const DEFAULT_STALK_MAX_SPEED = 300;
const DEFAULT_STALK_HOLD_SECONDS = 1.5;
const DEFAULT_STALK_ACTIVATION_SECONDS = 0.22;
const DEFAULT_RECENT_FAST_COOLDOWN = 0.45;
const DEFAULT_RUN_SPEED = 650;
const DEFAULT_LEAP_SPEED = 950;
const DEFAULT_LEAP_DISTANCE = 190;
const DEFAULT_LEAP_COOLDOWN_MIN = 2.4;
const DEFAULT_LEAP_COOLDOWN_MAX = 3.6;
const DEFAULT_GROOM_INTERVAL = 4.6;

export const ACTION_DURATIONS: Record<ManualAction, number> = {
  swat: 0.48,
  pounce: 0.64,
  leap: 0.78,
  roll: 0.92,
  groom: 1.9,
  yawn: 0.95,
  stretch: 2.15,
  meow: 0.72,
  stalk: 1.25,
  knead: 1.6,
  startle: 0.75,
  typing: 2.2,
  nap: Infinity,
};

export class CatStateMachine {
  private current: CatState = 'idle';
  private timeInState = 0;
  private idleSeconds = 0;
  private nextFlavorTimer: number;
  private lockedRemaining = 0;
  private leapCooldownRemaining = 0;
  private stalkHoldRemaining = 0;
  private slowMoveTimer = 0;
  private recentFastTimer = 0;
  private queuedAfterAction: CatState | null = null;
  private readonly napAfterSeconds: number;
  private readonly walkDistance: number;
  private readonly stalkMaxSpeed: number;
  private readonly runSpeedThreshold: number;
  private readonly leapSpeedThreshold: number;
  private readonly leapDistanceThreshold: number;
  private readonly groomIntervalSeconds: number;
  private readonly random: () => number;

  constructor(options: StateMachineOptions = {}) {
    this.napAfterSeconds = options.napAfterSeconds ?? DEFAULT_NAP_AFTER;
    this.walkDistance = options.walkDistance ?? DEFAULT_WALK_DISTANCE;
    this.stalkMaxSpeed = options.stalkMaxSpeed ?? DEFAULT_STALK_MAX_SPEED;
    this.runSpeedThreshold = options.runSpeedThreshold ?? DEFAULT_RUN_SPEED;
    this.leapSpeedThreshold = options.leapSpeedThreshold ?? DEFAULT_LEAP_SPEED;
    this.leapDistanceThreshold = options.leapDistanceThreshold ?? DEFAULT_LEAP_DISTANCE;
    this.groomIntervalSeconds = options.groomIntervalSeconds ?? DEFAULT_GROOM_INTERVAL;
    this.random = options.random ?? Math.random;
    this.nextFlavorTimer = this.groomIntervalSeconds;
  }

  get state(): CatState {
    return this.current;
  }

  get elapsedInState(): number {
    return this.timeInState;
  }

  get idleElapsed(): number {
    return this.idleSeconds;
  }

  reset(): void {
    this.current = 'idle';
    this.timeInState = 0;
    this.idleSeconds = 0;
    this.lockedRemaining = 0;
    this.leapCooldownRemaining = 0;
    this.stalkHoldRemaining = 0;
    this.slowMoveTimer = 0;
    this.recentFastTimer = 0;
    this.queuedAfterAction = null;
    this.nextFlavorTimer = this.groomIntervalSeconds;
  }

  get stalkHold(): number {
    return this.stalkHoldRemaining;
  }

  get leapCooldown(): number {
    return this.leapCooldownRemaining;
  }

  private transition(next: CatState): CatState {
    if (this.current !== next) {
      this.current = next;
      this.timeInState = 0;
    }
    return this.current;
  }

  triggerAction(action: ManualAction): CatState {
    if (action === 'nap') {
      this.lockedRemaining = 0;
      this.idleSeconds = this.napAfterSeconds;
      this.queuedAfterAction = null;
      return this.transition('nap');
    }
    if (action === 'yawn') {
      this.idleSeconds = 0;
      this.queuedAfterAction = 'nap';
      this.lockedRemaining = ACTION_DURATIONS.yawn;
      return this.transition('yawn');
    }
    this.idleSeconds = 0;
    this.queuedAfterAction = null;
    this.lockedRemaining = ACTION_DURATIONS[action];
    if (this.current === action) {
      this.timeInState = 0;
      return this.current;
    }
    return this.transition(action);
  }

  onLeftClick(): CatState {
    return this.triggerAction('swat');
  }

  onRightClick(): CatState {
    return this.triggerAction('swat');
  }

  onDoubleClick(): CatState {
    return this.triggerAction('pounce');
  }

  onScroll(): CatState {
    // Refresh lock even when already rolling so continuous scrolling keeps spinning!
    this.idleSeconds = 0;
    this.queuedAfterAction = null;
    this.lockedRemaining = ACTION_DURATIONS.roll;
    return this.transition('roll');
  }

  onStartle(): CatState {
    return this.triggerAction('startle');
  }

  onTyping(): CatState {
    // Only react politely when sitting/resting — never interrupt active chase/clicks/startle
    if (
      this.current === 'idle' ||
      this.current === 'typing' ||
      this.current === 'groom' ||
      this.current === 'nap' ||
      this.current === 'yawn'
    ) {
      this.idleSeconds = 0;
      this.queuedAfterAction = null;
      this.lockedRemaining = ACTION_DURATIONS.typing;
      return this.transition('typing');
    }
    return this.current;
  }

  private startLeapCooldown(): void {
    this.leapCooldownRemaining =
      DEFAULT_LEAP_COOLDOWN_MIN +
      this.random() * (DEFAULT_LEAP_COOLDOWN_MAX - DEFAULT_LEAP_COOLDOWN_MIN);
  }

  private pickMovementState(distance: number, speed: number): CatState {
    // Allow launching into leap from calm states OR the first 0.25s of a brisk run swipe
    const canLaunchFromRun = this.current === 'run' && this.timeInState <= 0.25;
    const calmForLeap =
      this.current === 'idle' ||
      this.current === 'stalk' ||
      this.current === 'walk' ||
      this.current === 'typing' ||
      this.current === 'groom' ||
      this.current === 'meow' ||
      this.current === 'knead' ||
      canLaunchFromRun;
    const canLeap = this.leapCooldownRemaining <= 0 && calmForLeap;
    if (
      canLeap &&
      ((speed >= this.leapSpeedThreshold && distance >= this.leapDistanceThreshold) ||
        distance >= 340)
    ) {
      return 'leap';
    }
    if (speed >= this.runSpeedThreshold || distance >= 210) {
      return 'run';
    }
    const canStalk =
      this.current === 'stalk' ||
      (this.recentFastTimer <= 0 &&
        this.slowMoveTimer >= DEFAULT_STALK_ACTIVATION_SECONDS &&
        this.current !== 'run');
    if (canStalk && speed > 10 && speed < this.stalkMaxSpeed && distance < 180) {
      return 'stalk';
    }
    return 'walk';
  }

  update(input: StateMachineInput): CatState {
    const dt = Math.max(0, input.dt);
    if (input.paused) {
      return this.current;
    }

    this.timeInState += dt;
    if (this.leapCooldownRemaining > 0) {
      this.leapCooldownRemaining = Math.max(0, this.leapCooldownRemaining - dt);
    }
    if (this.recentFastTimer > 0) {
      this.recentFastTimer = Math.max(0, this.recentFastTimer - dt);
    }
    if (
      input.pointerSpeed >= this.runSpeedThreshold ||
      this.current === 'run' ||
      this.current === 'leap'
    ) {
      this.recentFastTimer = DEFAULT_RECENT_FAST_COOLDOWN;
      this.slowMoveTimer = 0;
    } else if (input.pointerSpeed > 10 && input.pointerSpeed < this.stalkMaxSpeed) {
      this.slowMoveTimer += dt;
    } else {
      this.slowMoveTimer = 0;
    }

    const wasMoving =
      this.current === 'walk' ||
      this.current === 'run' ||
      this.current === 'stalk';
    const stopThreshold = wasMoving ? this.walkDistance : this.walkDistance * 1.7;
    const isMoving =
      input.distanceToTarget > stopThreshold || input.pointerSpeed > 45;
    const isSlowStalking =
      input.pointerSpeed > 10 &&
      input.pointerSpeed < this.stalkMaxSpeed &&
      input.distanceToTarget < 180 &&
      input.distanceToTarget > this.walkDistance * 0.45 &&
      (this.current === 'stalk' ||
        (this.recentFastTimer <= 0 &&
          this.slowMoveTimer >= DEFAULT_STALK_ACTIVATION_SECONDS &&
          this.current !== 'run'));
    const moveState = this.pickMovementState(input.distanceToTarget, input.pointerSpeed);

    // Locked one-shot action animation
    if (this.lockedRemaining > 0) {
      this.lockedRemaining -= dt;

      // Allow urgent cursor movement to interrupt passive states and active roll cleanly
      const isPassiveInterrupt =
        isMoving &&
        (this.current === 'groom' ||
          this.current === 'meow' ||
          this.current === 'knead' ||
          this.current === 'yawn' ||
          this.current === 'typing') &&
        input.distanceToTarget > this.walkDistance * 1.8;
      const isRollInterrupt =
        this.current === 'roll' &&
        ((input.pointerSpeed > 120 && input.distanceToTarget > 28) ||
          (input.pointerSpeed > 35 && input.distanceToTarget > 65));

      if (isPassiveInterrupt || isRollInterrupt) {
        this.lockedRemaining = 0;
        this.queuedAfterAction = null;
        this.idleSeconds = 0;
        if (moveState === 'leap') {
          this.lockedRemaining = ACTION_DURATIONS.leap;
          this.startLeapCooldown();
        }
        return this.transition(moveState);
      }

      if (this.lockedRemaining <= 0) {
        this.lockedRemaining = 0;
        if (this.queuedAfterAction) {
          const next = this.queuedAfterAction;
          this.queuedAfterAction = null;
          if (next === 'nap') {
            this.idleSeconds = this.napAfterSeconds;
          } else if (next === 'leap') {
            this.lockedRemaining = ACTION_DURATIONS.leap;
            this.startLeapCooldown();
          }
          return this.transition(next);
        }
        if (isMoving) {
          this.idleSeconds = 0;
          if (moveState === 'leap') {
            this.lockedRemaining = ACTION_DURATIONS.leap;
            this.startLeapCooldown();
          }
          return this.transition(moveState);
        }
        this.nextFlavorTimer = this.groomIntervalSeconds + this.random() * 2.5;
        return this.transition('idle');
      }
      return this.current;
    }

    // Wake up gracefully from nap with a brief stretch!
    if (this.current === 'nap') {
      if (input.pointerSpeed > 35) {
        this.idleSeconds = 0;
        this.queuedAfterAction = moveState;
        this.lockedRemaining = ACTION_DURATIONS.stretch;
        return this.transition('stretch');
      }
      return this.current;
    }

    if (isMoving || isSlowStalking) {
      this.idleSeconds = 0;
      this.nextFlavorTimer = this.groomIntervalSeconds;
      if (moveState === 'stalk') {
        this.stalkHoldRemaining = DEFAULT_STALK_HOLD_SECONDS;
      } else {
        this.stalkHoldRemaining = 0;
      }
      if (moveState === 'leap') {
        this.lockedRemaining = ACTION_DURATIONS.leap;
        this.startLeapCooldown();
      }
      return this.transition(moveState);
    }

    // Hold tense crouched stalking stare for 1.5s after pointer stops before rising into sit/idle!
    if (this.current === 'stalk' && this.stalkHoldRemaining > 0) {
      this.stalkHoldRemaining = Math.max(0, this.stalkHoldRemaining - dt);
      if (this.stalkHoldRemaining > 0) {
        return 'stalk';
      }
    }

    // Stationary progression: big yawn right before curling up to nap!
    this.idleSeconds += dt;
    if (this.idleSeconds >= this.napAfterSeconds) {
      this.queuedAfterAction = 'nap';
      this.lockedRemaining = ACTION_DURATIONS.yawn;
      return this.transition('yawn');
    }

    this.nextFlavorTimer -= dt;
    if (this.nextFlavorTimer <= 0 && this.current === 'idle' && this.idleSeconds < 5.5) {
      this.nextFlavorTimer = this.groomIntervalSeconds + this.random() * 3.0;
      const roll = this.random();
      if (roll < 0.55) {
        this.lockedRemaining = ACTION_DURATIONS.groom;
        return this.transition('groom');
      } else if (roll < 0.82) {
        this.lockedRemaining = ACTION_DURATIONS.meow;
        return this.transition('meow');
      } else {
        this.lockedRemaining = ACTION_DURATIONS.roll;
        return this.transition('roll');
      }
    }

    return this.transition('idle');
  }
}
