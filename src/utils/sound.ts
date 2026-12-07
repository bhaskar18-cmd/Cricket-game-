const MUTE_KEY = 'hcp_sound_muted';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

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
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playTap() {
    this.tone(520, 0.055, 'triangle', 0.09, 0, 320);
  }

  public playLock() {
    this.tone(660, 0.08, 'sine', 0.12, 0, 880);
  }

  public playCoinFlip() {
    const notes = [880, 1174, 1396, 1568, 1760];
    notes.forEach((freq, i) => {
      this.tone(freq, 0.09, 'triangle', 0.08, i * 0.075);
    });
  }

  public playDot() {
    this.tone(210, 0.12, 'sine', 0.11, 0, 140);
  }

  public playRun(runs: number) {
    if (runs === 4) {
      this.playFour();
      return;
    }
    if (runs === 6) {
      this.playSix();
      return;
    }
    const base = 440 + runs * 65;
    this.tone(base, 0.11, 'triangle', 0.13);
    this.tone(base * 1.25, 0.14, 'sine', 0.1, 0.06);
  }

  public playFour() {
    this.tone(523.25, 0.12, 'triangle', 0.14, 0);
    this.tone(659.25, 0.12, 'triangle', 0.14, 0.07);
    this.tone(783.99, 0.22, 'sine', 0.15, 0.14);
  }

  public playSix() {
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, idx) => {
      this.tone(f, 0.24, 'triangle', 0.13, idx * 0.065);
    });
  }

  public playWicket() {
    this.tone(280, 0.18, 'sawtooth', 0.12, 0, 140);
    this.tone(190, 0.34, 'sawtooth', 0.13, 0.12, 82);
  }

  public playChatPop() {
    this.tone(680, 0.07, 'sine', 0.08, 0, 960);
  }

  public playVictory() {
    const fanfare = [
      { f: 523.25, t: 0, d: 0.14 },
      { f: 659.25, t: 0.11, d: 0.14 },
      { f: 783.99, t: 0.22, d: 0.14 },
      { f: 1046.5, t: 0.34, d: 0.42 },
    ];
    fanfare.forEach((n) => this.tone(n.f, n.d, 'triangle', 0.15, n.t));
  }

  public playDefeat() {
    this.tone(392, 0.18, 'sine', 0.12, 0);
    this.tone(349.23, 0.2, 'sine', 0.12, 0.16);
    this.tone(293.66, 0.35, 'sine', 0.12, 0.34);
  }
}

export const soundEngine = new SoundEngine();
