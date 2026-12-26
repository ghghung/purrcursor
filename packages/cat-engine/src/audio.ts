export class CatAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private customBuffer: AudioBuffer | null = null;
  private purrNodes: {
    osc: OscillatorNode;
    lfo: OscillatorNode;
    gain: GainNode;
    lfoGain: GainNode;
  } | null = null;
  private enabled = false;
  private volume = 0.45;
  private lastMeowAt = 0;
  private lastSwatAt = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stopPurr();
    }
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  async loadCustomSoundFromDataUrl(dataUrl: string | null): Promise<boolean> {
    if (!dataUrl) {
      this.customBuffer = null;
      return true;
    }
    try {
      const response = await fetch(dataUrl);
      const buffer = await response.arrayBuffer();
      return await this.loadCustomSound(buffer);
    } catch {
      return false;
    }
  }

  async loadCustomSound(arrayBuffer: ArrayBuffer): Promise<boolean> {
    try {
      const prevEnabled = this.enabled;
      this.enabled = true;
      const ctx = this.ensureContext();
      this.enabled = prevEnabled;
      if (!ctx) return false;
      this.customBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
      return true;
    } catch {
      return false;
    }
  }

  clearCustomSound(): void {
    this.customBuffer = null;
  }

  playMeow(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    if (now - this.lastMeowAt < 0.25) return;
    this.lastMeowAt = now;

    if (this.customBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.customBuffer;
      const gain = ctx.createGain();
      gain.gain.value = 0.85;
      src.connect(gain);
      gain.connect(this.masterGain);
      src.start(now);
      return;
    }

    // Dual-oscillator formant-filtered synthetic meow
    const dur = 0.36;
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';

    // Subtle pitch variation so consecutive meows feel alive
    const pitchScale = 0.94 + Math.random() * 0.14;
    const base = 540 * pitchScale;
    const peak = 820 * pitchScale;
    const end = 430 * pitchScale;

    osc1.frequency.setValueAtTime(base, now);
    osc1.frequency.exponentialRampToValueAtTime(peak, now + 0.09);
    osc1.frequency.exponentialRampToValueAtTime(end, now + dur);

    osc2.frequency.setValueAtTime(base * 2, now);
    osc2.frequency.exponentialRampToValueAtTime(peak * 1.98, now + 0.09);
    osc2.frequency.exponentialRampToValueAtTime(end * 1.9, now + dur);

    const formant = ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.Q.value = 3.2;
    formant.frequency.setValueAtTime(1100, now);
    formant.frequency.exponentialRampToValueAtTime(2100, now + 0.1);
    formant.frequency.exponentialRampToValueAtTime(920, now + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.32, now + 0.045);
    env.gain.exponentialRampToValueAtTime(0.22, now + 0.18);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    const mix2 = ctx.createGain();
    mix2.gain.value = 0.28;

    osc1.connect(formant);
    osc2.connect(mix2);
    mix2.connect(formant);
    formant.connect(env);
    env.connect(this.masterGain);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.02);
    osc2.stop(now + dur + 0.02);
  }

  playChirp(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.11);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.18, now + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playSwat(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    if (now - this.lastSwatAt < 0.08) return;
    this.lastSwatAt = now;

    // Soft padded paw tap using short filtered noise burst
    const len = Math.floor(ctx.sampleRate * 0.055);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1400;
    filter.Q.value = 1.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.22, now);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    noise.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);
    noise.start(now);
  }

  startPurr(): void {
    if (this.purrNodes || !this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 26;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 145;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.8);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.value = 0.42; // Gentle breathing cadence

    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.05;

    lfo.connect(lfoGain);
    lfoGain.connect(gain.gain);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    lfo.start(now);
    this.purrNodes = { osc, lfo, gain, lfoGain };
  }

  stopPurr(): void {
    if (!this.purrNodes || !this.ctx) return;
    const { osc, lfo, gain } = this.purrNodes;
    const now = this.ctx.currentTime;
    try {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0.0001, now, 0.12);
      osc.stop(now + 0.35);
      lfo.stop(now + 0.35);
    } catch {
      // Ignore already-stopped nodes
    }
    this.purrNodes = null;
  }

  destroy(): void {
    this.stopPurr();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
