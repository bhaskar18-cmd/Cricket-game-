const MUTE_KEY = 'hcp_sound_muted';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private lastClackAt = 0;
  private lastPostAt = 0;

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

  // Flick Soccer Procedural Audio FX
  public playSoccerKick() {
    this.tone(185, 0.11, 'triangle', 0.18, 0, 58);
    this.tone(420, 0.05, 'sine', 0.08, 0, 140);
  }

  public playPuckClack() {
    const nowMs = Date.now();
    if (nowMs - this.lastClackAt < 55) return;
    this.lastClackAt = nowMs;
    this.tone(860, 0.045, 'triangle', 0.1, 0, 320);
  }

  public playGoalpost() {
    const nowMs = Date.now();
    if (nowMs - this.lastPostAt < 80) return;
    this.lastPostAt = nowMs;
    this.tone(1140, 0.19, 'sine', 0.14, 0, 820);
    this.tone(1710, 0.16, 'triangle', 0.08, 0.01, 1280);
  }

  public playWhistle() {
    this.tone(2580, 0.14, 'sine', 0.09, 0, 2720);
    this.tone(2640, 0.18, 'sine', 0.09, 0.16, 2480);
  }

  public playGoalCheer() {
    const notes = [
      { f: 440, t: 0, d: 0.12 },
      { f: 554.37, t: 0.09, d: 0.12 },
      { f: 659.25, t: 0.18, d: 0.14 },
      { f: 880, t: 0.28, d: 0.38 },
      { f: 1108.73, t: 0.34, d: 0.34 },
    ];
    notes.forEach((n) => this.tone(n.f, n.d, 'triangle', 0.14, n.t));
  }

  // Dots & Boxes Procedural Audio FX
  public playDotsLine() {
    this.tone(620, 0.055, 'triangle', 0.11, 0, 880);
  }

  public playDotsCapture(boxesClaimed = 1, streak = 1) {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 987.77, 1046.5, 1174.66];
    const baseIdx = Math.min(scale.length - 2, Math.max(0, streak - 1));
    const firstFreq = scale[baseIdx];
    const secondFreq = scale[Math.min(scale.length - 1, baseIdx + 1)];

    this.tone(firstFreq, 0.13, 'triangle', 0.14, 0);
    this.tone(secondFreq, 0.17, 'sine', 0.13, 0.065);
    if (boxesClaimed >= 2) {
      const thirdFreq = scale[Math.min(scale.length - 1, baseIdx + 2)];
      this.tone(thirdFreq, 0.22, 'triangle', 0.14, 0.13);
    }
  }

  // Word Bricks Procedural Audio FX
  public playBrickSmash() {
    this.tone(190, 0.08, 'square', 0.09, 0, 75);
    this.tone(310, 0.055, 'triangle', 0.08, 0.015, 110);
  }

  public playLetterFound() {
    this.tone(587.33, 0.11, 'triangle', 0.13, 0);
    this.tone(880, 0.16, 'sine', 0.13, 0.06);
    this.tone(1174.66, 0.22, 'sine', 0.11, 0.12);
  }

  public playWrongGuess() {
    this.tone(240, 0.16, 'sawtooth', 0.11, 0, 155);
    this.tone(175, 0.24, 'sawtooth', 0.12, 0.12, 115);
  }

  // Ludo Procedural Audio FX
  public playDiceRattle() {
    const clicks = [420, 680, 510, 760, 620];
    clicks.forEach((f, i) => {
      this.tone(f, 0.04, 'triangle', 0.08, i * 0.055, f * 0.72);
    });
  }

  public playLudoHop() {
    this.tone(480, 0.06, 'sine', 0.1, 0, 740);
  }

  public playLudoSafeStar() {
    this.tone(783.99, 0.11, 'sine', 0.11, 0);
    this.tone(1046.5, 0.18, 'triangle', 0.11, 0.07);
  }

  public playLudoCapture() {
    this.tone(360, 0.12, 'sawtooth', 0.14, 0, 120);
    this.tone(540, 0.14, 'triangle', 0.12, 0.08, 880);
  }

  public playLudoHome() {
    this.tone(587.33, 0.12, 'triangle', 0.13, 0);
    this.tone(783.99, 0.14, 'triangle', 0.13, 0.08);
    this.tone(1174.66, 0.26, 'sine', 0.14, 0.16);
  }
}

export const soundEngine = new SoundEngine();
