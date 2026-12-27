import { CatAudioEngine } from './audio.js';
import { createInitialPhysics, spawnSwatParticles, stepPhysics } from './physics.js';
import { createDefaultConfig } from './presets.js';
import { CatRenderer3D } from './renderer.js';
import { CatStateMachine } from './state-machine.js';
import type {
  CatConfig,
  CatPhysicsState,
  CatState,
  ControllerCallbacks,
  ManualAction,
} from './types.js';

export class CatController {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: CatRenderer3D;
  private readonly fsm = new CatStateMachine();
  private readonly audio = new CatAudioEngine();
  private readonly physics: CatPhysicsState;
  private config: CatConfig;
  private callbacks: ControllerCallbacks;

  private rafId: number | null = null;
  private lastFrameTime = 0;
  private lastPointerMoveTime = 0;
  private lastPointerPos = { x: 200, y: 200 };
  private rollStartPointer = { x: 200, y: 200 };
  private lastPhysicsState: CatState = 'idle';
  private pointerSpeed = 0;
  private lastClickTime = 0;
  private cornerClickTimes: number[] = [];
  private width = 0;
  private height = 0;
  private destroyed = false;
  private resizeObserver: ResizeObserver | null = null;

  private lastRenderTime = 0;
  private fpsFrameCount = 0;
  private fpsLastReport = 0;
  private currentFps = 0;

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig?: Partial<CatConfig>,
    callbacks: ControllerCallbacks = {}
  ) {
    this.canvas = canvas;
    this.config = createDefaultConfig(initialConfig);
    this.callbacks = callbacks;
    this.renderer = new CatRenderer3D(canvas, this.config);

    this.resize();
    const startX = Math.max(80, this.width * 0.5);
    const startY = Math.max(80, this.height * 0.5);
    this.physics = createInitialPhysics(startX, startY);
    this.lastPointerPos = { x: startX, y: startY };

    this.audio.setEnabled(this.config.soundEnabled);
    this.audio.setVolume(this.config.volume);
    if (this.config.customSoundDataUrl) {
      void this.audio.loadCustomSoundFromDataUrl(this.config.customSoundDataUrl);
    }

    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(canvas.parentElement);
    }

    this.startLoop();
  }

  get state(): CatState {
    return this.fsm.state;
  }

  get fps(): number {
    return this.currentFps;
  }

  getConfig(): CatConfig {
    return { ...this.config };
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, rect.width || window.innerWidth || 300);
    this.height = Math.max(1, rect.height || window.innerHeight || 200);
    this.renderer.resize(this.width, this.height);
  }

  updateConfig(partial: Partial<CatConfig>): void {
    const prevPaused = this.config.paused;
    const prevSoundUrl = this.config.customSoundDataUrl;
    this.config = { ...this.config, ...partial };

    this.audio.setEnabled(this.config.soundEnabled && !this.config.paused);
    this.audio.setVolume(this.config.volume);

    if (this.config.customSoundDataUrl !== prevSoundUrl) {
      void this.audio.loadCustomSoundFromDataUrl(this.config.customSoundDataUrl);
    }

    if (this.config.paused && !prevPaused) {
      this.audio.stopPurr();
      this.stopLoop();
      this.renderer.clear();
      this.currentFps = 0;
      this.callbacks.onFpsUpdate?.(0);
    } else if (!this.config.paused && prevPaused) {
      this.startLoop();
    } else if (!this.config.paused) {
      this.renderOnce();
    }
  }

  async loadCustomSoundBuffer(buffer: ArrayBuffer): Promise<boolean> {
    return this.audio.loadCustomSound(buffer);
  }

  clearCustomSound(): void {
    this.audio.clearCustomSound();
    this.config.customSoundDataUrl = null;
  }

  private isNearCorner(x: number, y: number): boolean {
    const m = 110;
    const nearX = x <= m || x >= this.width - m;
    const nearY = y <= m || y >= this.height - m;
    return nearX && nearY;
  }

  private movePointerTo(x: number, y: number, syntheticSpeed?: number): void {
    const now = performance.now();
    const dt = Math.max(0.008, (now - this.lastPointerMoveTime) / 1000);
    const dx = x - this.lastPointerPos.x;
    const dy = y - this.lastPointerPos.y;
    const dist = Math.hypot(dx, dy);
    this.pointerSpeed = syntheticSpeed ?? dist / dt;

    if (
      this.physics.rollAnchorActive &&
      ((syntheticSpeed !== undefined && syntheticSpeed > 0) ||
        Math.hypot(x - this.rollStartPointer.x, y - this.rollStartPointer.y) > 22)
    ) {
      this.physics.rollAnchorActive = false;
    }

    this.lastPointerPos = { x, y };
    this.lastPointerMoveTime = now;
    this.physics.pointer.x = x;
    this.physics.pointer.y = y;
    // Roll cursor toy ball smoothly proportional to movement distance
    if (dist > 0.5 && dist < 120) {
      this.physics.toyAngle += (dx >= 0 ? -1 : 1) * (dist * 0.065);
    }
  }

  private handleClickToMove(
    x: number | undefined,
    y: number | undefined,
    isDouble: boolean
  ): boolean {
    if (!this.config.clickToMove || typeof x !== 'number' || typeof y !== 'number') {
      return false;
    }
    const dist = Math.hypot(x - this.physics.pos.x, y - this.physics.pos.y);
    const summonThreshold = 55 * this.config.size;
    if (dist > summonThreshold) {
      const speed = isDouble
        ? Math.min(1600, Math.max(480, dist * 3.0))
        : Math.min(1500, Math.max(240, dist * 2.2));
      this.movePointerTo(x, y, speed);
      if (isDouble && dist <= 180 * this.config.size) {
        return false; // allow pounce onto clicked spot
      }
      return true;
    }
    this.movePointerTo(x, y, 0);
    return false;
  }

  setPointer(x: number, y: number): void {
    if (this.config.clickToMove) return;
    this.movePointerTo(x, y);
  }

  onLeftClick(x?: number, y?: number): void {
    if (this.config.paused) return;
    this.physics.rollAnchorActive = false;
    const now = performance.now();
    const isDouble = now - this.lastClickTime < 340;
    if (this.config.clickToMove) {
      this.lastClickTime = now;
      if (this.handleClickToMove(x, y, isDouble)) {
        return;
      }
    } else if (typeof x === 'number' && typeof y === 'number') {
      this.movePointerTo(x, y);
    }

    // Rapid clicks in a screen corner startle the cat!
    if (this.isNearCorner(this.physics.pointer.x, this.physics.pointer.y)) {
      this.cornerClickTimes = this.cornerClickTimes.filter((t) => now - t < 550);
      this.cornerClickTimes.push(now);
      if (this.cornerClickTimes.length >= 2) {
        this.cornerClickTimes = [];
        const prev = this.fsm.state;
        const next = this.fsm.onStartle();
        this.handleStateTransition(prev, next);
        return;
      }
    }

    const prev = this.fsm.state;
    this.physics.swatSide = -1; // Left click -> LEFT paw
    const next = isDouble ? this.fsm.onDoubleClick() : this.fsm.onLeftClick();
    if (!this.config.clickToMove) {
      this.lastClickTime = now;
    }
    this.handleStateTransition(prev, next);
    this.restartSwatOrPounce(prev, next);
  }

  onDoubleClick(x?: number, y?: number): void {
    if (this.config.paused) return;
    this.physics.rollAnchorActive = false;
    if (this.config.clickToMove) {
      if (this.handleClickToMove(x, y, true)) {
        return;
      }
    } else if (typeof x === 'number' && typeof y === 'number') {
      this.movePointerTo(x, y);
    }
    const prev = this.fsm.state;
    const next = this.fsm.onDoubleClick();
    this.handleStateTransition(prev, next);
    this.restartSwatOrPounce(prev, next);
  }

  onRightClick(x?: number, y?: number): void {
    if (this.config.paused) return;
    this.physics.rollAnchorActive = false;
    if (this.config.clickToMove) {
      if (this.handleClickToMove(x, y, false)) {
        return;
      }
    } else if (typeof x === 'number' && typeof y === 'number') {
      this.movePointerTo(x, y);
    }
    const prev = this.fsm.state;
    this.physics.swatSide = 1; // Right click -> RIGHT paw
    const next = this.fsm.onRightClick();
    this.handleStateTransition(prev, next);
    this.restartSwatOrPounce(prev, next);
  }

  private queueRollSpin(prev: CatState, dir: 1 | -1): void {
    const twoPi = Math.PI * 2;
    const prevDir: 1 | -1 = this.physics.rollDirection >= 0 ? 1 : -1;
    this.physics.rollDirection = dir;

    if (prev === 'roll') {
      if (dir !== prevDir) {
        const baseTurn =
          dir > 0
            ? Math.floor(this.physics.rollAngle / twoPi)
            : Math.ceil(this.physics.rollAngle / twoPi);
        let candidate = (baseTurn + dir) * twoPi;
        if ((candidate - this.physics.rollAngle) * dir < Math.PI) {
          candidate += dir * twoPi;
        }
        this.physics.rollTargetAngle = candidate;
      } else {
        const remaining = (this.physics.rollTargetAngle - this.physics.rollAngle) * dir;
        if (remaining < Math.PI) {
          this.physics.rollTargetAngle =
            (Math.round(this.physics.rollTargetAngle / twoPi) + dir) * twoPi;
        }
      }
      return;
    }

    if (Math.abs(this.physics.rollAngle) < 0.15) {
      this.physics.rollAngle = 0;
      this.physics.rollPelvisAngle = 0;
      this.physics.rollTargetAngle = dir * twoPi;
    } else {
      const baseTurn =
        dir > 0
          ? Math.floor(this.physics.rollAngle / twoPi)
          : Math.ceil(this.physics.rollAngle / twoPi);
      let candidate = (baseTurn + dir) * twoPi;
      if ((candidate - this.physics.rollAngle) * dir < Math.PI) {
        candidate += dir * twoPi;
      }
      this.physics.rollTargetAngle = candidate;
    }
  }

  private ensureRollAnchor(): void {
    if (!this.physics.rollAnchorActive) {
      this.rollStartPointer = { x: this.physics.pointer.x, y: this.physics.pointer.y };
      this.physics.rollAnchorX = this.physics.pos.x;
      this.physics.rollAnchorY = this.physics.pos.y;
      this.physics.rollAnchorYaw = this.physics.yaw;
      this.physics.rollOrbitAngle = 0;
      this.physics.rollAnchorActive = true;
    }
  }

  onScroll(deltaY: number): void {
    if (this.config.paused) return;
    if (Math.abs(deltaY) < 0.5) return;
    const prev = this.fsm.state;
    this.ensureRollAnchor();
    const dir: 1 | -1 = deltaY >= 0 ? 1 : -1;
    this.queueRollSpin(prev, dir);

    const next = this.fsm.onScroll();
    this.handleStateTransition(prev, next);
  }

  onTyping(): void {
    if (this.config.paused) return;
    const prev = this.fsm.state;
    const next = this.fsm.onTyping();
    this.handleStateTransition(prev, next);
  }

  triggerAction(action: ManualAction): void {
    if (this.config.paused) return;
    const prev = this.fsm.state;
    if (action === 'swat') {
      this.physics.swatSide = -this.physics.swatSide;
    } else if (action === 'roll') {
      this.ensureRollAnchor();
      const dir: 1 | -1 = this.physics.rollDirection >= 0 ? 1 : -1;
      this.queueRollSpin(prev, dir);
    }
    const next = this.fsm.triggerAction(action);
    this.handleStateTransition(prev, next);
    this.restartSwatOrPounce(prev, next);
  }

  private restartSwatOrPounce(prev: CatState, next: CatState): void {
    if (next !== 'swat' && next !== 'pounce') return;
    this.physics.stateTime = 0;
    this.physics.swatProgress = 0;
    if (next === 'swat') {
      // Impact burst fires at swatProgress >= 0.40 (exact diagonal slap moment!)
      this.physics.swatImpactSpawned = false;
      if (prev === next) {
        this.physics.squashX = 1.06;
        this.physics.squashY = 0.94;
      }
      return;
    }
    if (prev === next) {
      this.physics.squashX = 1.18;
      this.physics.squashY = 0.84;
      spawnSwatParticles(this.physics, this.config.size, true);
    }
  }

  private handleStateTransition(prev: CatState, next: CatState): void {
    // Immediately purge stale sleeping Zzz particles whenever leaving nap (even via forced UI trigger!)
    if (prev === 'nap' && next !== 'nap') {
      this.physics.particles = this.physics.particles.filter((p) => p.kind !== 'z');
    }
    if (next === 'roll') {
      this.ensureRollAnchor();
    }

    if (next === 'meow') {
      this.audio.playMeow();
    } else if (next === 'swat') {
      this.audio.playSwat();
    } else if (next === 'pounce') {
      this.audio.playChirp();
      this.audio.playSwat();
    } else if (next === 'startle' && prev !== 'startle') {
      this.audio.playChirp();
    } else if (next === 'leap' && prev !== next) {
      this.audio.playChirp();
    } else if (next === 'stretch' && prev === 'nap') {
      this.audio.stopPurr();
      this.audio.playChirp();
    }

    const shouldPurr = next === 'nap' || next === 'knead';
    const wasPurring = prev === 'nap' || prev === 'knead';
    if (shouldPurr && !wasPurring) {
      this.audio.startPurr();
    } else if (!shouldPurr && wasPurring) {
      this.audio.stopPurr();
    }

    if (prev !== next) {
      this.callbacks.onStateChange?.(next, prev);
    }
  }

  private startLoop(): void {
    if (this.rafId !== null || this.destroyed || this.config.paused) return;
    this.lastFrameTime = performance.now();
    this.lastRenderTime = this.lastFrameTime;
    this.fpsLastReport = this.lastFrameTime;
    this.fpsFrameCount = 0;
    this.rafId = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private renderOnce(dt = 0.016): void {
    this.renderer.render(this.physics, this.fsm.state, this.config, dt);
  }

  private tick = (now: number): void => {
    if (this.destroyed || this.config.paused) {
      this.rafId = null;
      return;
    }

    const isNap = this.fsm.state === 'nap';
    const minFrameMs = this.config.powerSaveEnabled && isNap ? 66 : 0;
    if (minFrameMs > 0 && now - this.lastRenderTime < minFrameMs) {
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.lastRenderTime = now;

    if (now - this.lastPointerMoveTime > 90) {
      this.pointerSpeed *= Math.pow(0.02, dt);
    }

    const prevState = this.fsm.state;
    let distToTarget = 0;
    if (!this.physics.rollAnchorActive) {
      const offsetDist = 24 * this.config.size;
      const dxPtr = this.physics.pointer.x - this.physics.pos.x;
      const dyPtr = this.physics.pointer.y - this.physics.pos.y;
      const rawDist = Math.hypot(dxPtr, dyPtr);
      if (rawDist > 6) {
        const tx = this.physics.pointer.x - (dxPtr / rawDist) * offsetDist;
        const ty = this.physics.pointer.y - (dyPtr / rawDist) * offsetDist;
        distToTarget = Math.hypot(tx - this.physics.pos.x, ty - this.physics.pos.y);
      } else {
        distToTarget = Math.hypot(
          this.physics.pointer.x - this.physics.facing * offsetDist - this.physics.pos.x,
          this.physics.pointer.y - this.physics.pos.y
        );
      }
    }

    const nextState = this.fsm.update({
      dt,
      distanceToTarget: distToTarget,
      pointerSpeed: this.pointerSpeed,
      paused: this.config.paused,
    });

    this.handleStateTransition(prevState, nextState);
    stepPhysics(this.physics, nextState, this.lastPhysicsState, this.config, dt);
    this.lastPhysicsState = nextState;
    if (this.width > 80 && this.height > 80) {
      this.physics.pos.x = Math.max(24, Math.min(this.width - 24, this.physics.pos.x));
      this.physics.pos.y = Math.max(36, Math.min(this.height - 20, this.physics.pos.y));
    }
    this.renderOnce(dt);

    this.fpsFrameCount++;
    if (now - this.fpsLastReport >= 500) {
      this.currentFps = Math.round((this.fpsFrameCount * 1000) / (now - this.fpsLastReport));
      this.fpsFrameCount = 0;
      this.fpsLastReport = now;
      this.callbacks.onFpsUpdate?.(this.currentFps);
    }

    this.rafId = requestAnimationFrame(this.tick);
  };

  destroy(): void {
    this.destroyed = true;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    this.audio.destroy();
    this.renderer.dispose();
  }
}
