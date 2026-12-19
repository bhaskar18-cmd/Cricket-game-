const STADIUM_MUTE_KEY = 'hcp_stadium_test_muted';

class StadiumSoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private noiseBuffer: AudioBuffer | null = null;

  constructor() {
    try {
      this.muted = localStorage.getItem(STADIUM_MUTE_KEY) === 'true';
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
      localStorage.setItem(STADIUM_MUTE_KEY, String(muted));
    } catch {
      // Ignore storage failures
    }
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = ctx.sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
    return buffer;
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
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(24, endFreq),
        now + duration
      );
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(
    duration: number,
    filterFreq: number,
    q: number,
    volume: number,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
    endFilterFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(ctx);

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    if (endFilterFreq !== undefined) {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(60, endFilterFreq),
        now + duration
      );
    }
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + Math.min(0.04, duration * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playTap() {
    this.tone(540, 0.05, 'triangle', 0.08, 0, 340);
  }

  public playLock() {
    this.tone(640, 0.075, 'sine', 0.11, 0, 920);
  }

  public playCoinFlip() {
    const notes = [880, 1174, 1396, 1568, 1760];
    notes.forEach((f, idx) => {
      this.tone(f, 0.085, 'triangle', 0.08, idx * 0.08);
    });
  }

  public playBowlRelease() {
    this.noiseBurst(0.18, 900, 1.8, 0.07, 0, 'bandpass', 320);
    this.tone(240, 0.14, 'sine', 0.05, 0, 150);
  }

  public playBatCrack(power: 'soft' | 'medium' | 'hard' = 'medium') {
    const vol = power === 'hard' ? 0.24 : power === 'medium' ? 0.18 : 0.12;
    // Sweet-spot willow crack (short transient noise + wood knock)
    this.noiseBurst(0.065, 2200, 1.1, vol, 0, 'bandpass', 780);
    this.tone(
      power === 'hard' ? 320 : 250,
      0.075,
      'triangle',
      vol * 0.9,
      0,
      95
    );
  }

  public playCrowdRoar(level: 'warm' | 'four' | 'six' | 'wicket') {
    if (level === 'warm') {
      this.noiseBurst(0.45, 720, 0.9, 0.045, 0.04, 'bandpass', 950);
      return;
    }
    if (level === 'four') {
      this.noiseBurst(0.75, 850, 0.85, 0.095, 0.06, 'bandpass', 1280);
      return;
    }
    if (level === 'six') {
      this.noiseBurst(1.05, 920, 0.75, 0.135, 0.05, 'bandpass', 1650);
      // Fireworks pops
      this.noiseBurst(0.09, 3400, 1.4, 0.11, 0.36, 'highpass');
      this.noiseBurst(0.09, 3900, 1.4, 0.1, 0.54, 'highpass');
      return;
    }
    // Wicket crowd gasp + roar
    this.noiseBurst(0.85, 650, 0.9, 0.11, 0.05, 'bandpass', 1100);
  }

  public playDot() {
    // Leather into keeper gloves + soft pitch thud
    this.noiseBurst(0.06, 950, 1.4, 0.09, 0, 'lowpass');
    this.tone(185, 0.1, 'sine', 0.1, 0, 110);
  }

  public playRunOutcome(runs: number) {
    if (runs === 0) {
      this.playDot();
      return;
    }
    if (runs === 4) {
      this.playBatCrack('hard');
      this.tone(523.25, 0.11, 'triangle', 0.12, 0.04);
      this.tone(659.25, 0.12, 'triangle', 0.12, 0.12);
      this.tone(783.99, 0.24, 'sine', 0.14, 0.2);
      this.playCrowdRoar('four');
      return;
    }
    if (runs === 6) {
      this.playBatCrack('hard');
      const chord = [523.25, 659.25, 783.99, 1046.5];
      chord.forEach((f, idx) => {
        this.tone(f, 0.24, 'triangle', 0.13, 0.04 + idx * 0.065);
      });
      this.playCrowdRoar('six');
      return;
    }
    this.playBatCrack(runs >= 3 ? 'medium' : 'soft');
    const base = 420 + runs * 65;
    this.tone(base, 0.1, 'triangle', 0.11, 0.04);
    this.tone(base * 1.25, 0.14, 'sine', 0.09, 0.1);
    if (runs >= 3) {
      this.playCrowdRoar('warm');
    }
  }

  public playWicket() {
    // Wooden stump rattle + bails clack + crowd roar
    this.noiseBurst(0.08, 2800, 1.5, 0.18, 0, 'bandpass', 1200);
    this.tone(310, 0.16, 'sawtooth', 0.12, 0, 120);
    this.tone(195, 0.3, 'sawtooth', 0.12, 0.1, 78);
    this.tone(920, 0.06, 'triangle', 0.09, 0.09, 640);
    this.playCrowdRoar('wicket');
  }

  public playVictory() {
    const notes = [
      { f: 523.25, t: 0, d: 0.14 },
      { f: 659.25, t: 0.11, d: 0.14 },
      { f: 783.99, t: 0.22, d: 0.14 },
      { f: 1046.5, t: 0.34, d: 0.45 },
    ];
    notes.forEach((n) => this.tone(n.f, n.d, 'triangle', 0.15, n.t));
    this.playCrowdRoar('six');
  }

  public playDefeat() {
    this.tone(392, 0.18, 'sine', 0.12, 0);
    this.tone(349.23, 0.2, 'sine', 0.12, 0.16);
    this.tone(293.66, 0.35, 'sine', 0.12, 0.34);
  }
}

export const stadiumSound = new StadiumSoundEngine();
