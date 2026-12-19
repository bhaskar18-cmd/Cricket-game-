const MUTE_KEY = 'ws3d_sound_muted';

class WallSniper3DAudio {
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
      // Ignore storage failures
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
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, volume = 0.18, filterFreq = 1400, delay = 0) {
    const ctx = this.getContext();
    if (!ctx) return;

    const count = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, count, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < count; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (count * 0.28));
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    filter.Q.value = 0.9;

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

  public playUiTap(): void {
    this.tone(680, 0.055, 'triangle', 0.08, 0, 880);
  }

  public playZoomClick(zoomed: boolean): void {
    this.tone(zoomed ? 940 : 620, 0.045, 'sine', 0.07, 0);
  }

  public playPhaseTransition(): void {
    this.tone(520, 0.08, 'sine', 0.09, 0, 780);
    this.tone(780, 0.1, 'triangle', 0.08, 0.06, 980);
  }

  public playCountdownTick(): void {
    this.tone(880, 0.04, 'sine', 0.05, 0, 760);
  }

  public playGunshot(): void {
    // Punchy sniper crack + chest thump + supersonic whiz
    this.tone(165, 0.16, 'triangle', 0.24, 0, 42);
    this.noise(0.22, 0.3, 2200, 0);
    this.tone(1850, 0.11, 'sine', 0.07, 0.02, 420);
  }

  public playBrickShatter(): void {
    this.noise(0.28, 0.24, 1050, 0);
    this.noise(0.18, 0.16, 2800, 0.03);
    this.tone(130, 0.16, 'triangle', 0.15, 0, 52);
  }

  public playRicochet(): void {
    this.tone(1900, 0.16, 'sine', 0.1, 0, 760);
  }

  public playDirectHit(): void {
    this.tone(220, 0.2, 'sawtooth', 0.18, 0, 65);
    this.noise(0.2, 0.2, 900, 0);
    this.tone(980, 0.06, 'triangle', 0.14, 0.01, 1480);
  }

  public playElimination(): void {
    this.playBrickShatter();
    this.tone(220, 0.34, 'sawtooth', 0.18, 0.02, 52);
    this.tone(880, 0.12, 'triangle', 0.13, 0.08, 520);
    this.tone(520, 0.26, 'triangle', 0.13, 0.18, 220);
  }

  public playPartnerTakeover(): void {
    this.tone(660, 0.07, 'sine', 0.1, 0, 990);
    this.tone(880, 0.08, 'triangle', 0.09, 0.07);
  }

  public playVictory(): void {
    const notes = [
      { f: 523.25, t: 0, d: 0.14 },
      { f: 659.25, t: 0.11, d: 0.14 },
      { f: 783.99, t: 0.22, d: 0.16 },
      { f: 1046.5, t: 0.34, d: 0.42 },
    ];
    notes.forEach((n) => this.tone(n.f, n.d, 'triangle', 0.14, n.t));
  }

  public playDefeat(): void {
    this.tone(369.99, 0.18, 'sawtooth', 0.1, 0, 293.66);
    this.tone(293.66, 0.22, 'sawtooth', 0.1, 0.16, 220);
    this.tone(220, 0.36, 'sine', 0.11, 0.32, 146.83);
  }
}

export const wallSniper3DAudio = new WallSniper3DAudio();
