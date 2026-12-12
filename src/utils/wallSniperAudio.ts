const MUTE_KEY = 'ws_sound_muted';

class WallSniperAudio {
  private ctx: AudioContext | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === 'true';
    } catch {
      this.muted = false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_KEY, String(muted));
    } catch {
      // Ignore storage errors
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(duration: number, volume = 0.12, filterFreq = 1400, delay = 0) {
    const ctx = this.getContext();
    if (!ctx) return;

    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.35));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.1;

    const gain = ctx.createGain();
    const now = ctx.currentTime + delay;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playSelect(): void {
    this.tone(640, 0.06, 'triangle', 0.08, 0, 820);
  }

  public playLock(): void {
    this.tone(520, 0.08, 'sine', 0.11, 0, 780);
    this.tone(1040, 0.11, 'triangle', 0.11, 0.055, 1180);
  }

  public playSniperShot(): void {
    // Laser whine + crisp sniper crack
    this.tone(1450, 0.075, 'sawtooth', 0.09, 0, 260);
    this.noiseBurst(0.14, 0.16, 1800, 0.01);
  }

  public playMissShatter(): void {
    // Concrete/cyber-brick shatter + muted ricochet
    this.noiseBurst(0.16, 0.13, 950, 0.04);
    this.tone(240, 0.12, 'triangle', 0.1, 0.04, 115);
  }

  public playDirectHit(): void {
    // Heavy impact thump + alarm sting
    this.tone(160, 0.22, 'sawtooth', 0.16, 0.03, 55);
    this.noiseBurst(0.22, 0.18, 720, 0.03);
    this.tone(880, 0.14, 'square', 0.08, 0.06, 520);
  }

  public playElimination(): void {
    this.tone(190, 0.24, 'sawtooth', 0.15, 0.02, 48);
    this.noiseBurst(0.26, 0.2, 650, 0.02);
    this.tone(740, 0.12, 'triangle', 0.12, 0.08, 490);
    this.tone(490, 0.24, 'triangle', 0.12, 0.18, 220);
  }

  public playRelocate(): void {
    this.tone(360, 0.12, 'sine', 0.1, 0, 920);
    this.tone(720, 0.09, 'triangle', 0.08, 0.07, 1080);
  }

  public playPartnerReady(): void {
    this.tone(660, 0.07, 'sine', 0.08, 0, 880);
  }

  public playVictory(): void {
    const notes = [
      { f: 523.25, t: 0, d: 0.13 },
      { f: 659.25, t: 0.1, d: 0.13 },
      { f: 783.99, t: 0.2, d: 0.14 },
      { f: 1046.5, t: 0.31, d: 0.38 },
    ];
    notes.forEach((n) => this.tone(n.f, n.d, 'triangle', 0.14, n.t));
  }

  public playDefeat(): void {
    this.tone(349.23, 0.18, 'sawtooth', 0.09, 0, 293.66);
    this.tone(293.66, 0.22, 'sawtooth', 0.09, 0.16, 220);
    this.tone(220, 0.34, 'sine', 0.11, 0.32, 155);
  }
}

export const wallSniperAudio = new WallSniperAudio();
