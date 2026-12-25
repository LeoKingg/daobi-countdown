class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(val: boolean): void {
    this.muted = val;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.muted) {
      this.playClick();
    }
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.14,
    startOffset = 0,
    endFreq?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noiseBurst(duration: number, gainPeak = 0.12, startOffset = 0, highpass = 600): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + startOffset;
    const sampleCount = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < sampleCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleCount * 0.45));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpass;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  public playClick(): void {
    this.tone(540, 0.06, 'triangle', 0.1, 0, 720);
  }

  public playSwipe(): void {
    this.noiseBurst(0.09, 0.08, 0, 1100);
    this.tone(360, 0.08, 'sine', 0.08, 0, 520);
  }

  public playCash(): void {
    this.tone(987.77, 0.09, 'triangle', 0.12, 0);
    this.tone(1318.51, 0.18, 'triangle', 0.14, 0.07);
  }

  public playDanger(): void {
    this.tone(240, 0.14, 'sawtooth', 0.09, 0, 170);
    this.tone(180, 0.16, 'sawtooth', 0.08, 0.1, 130);
  }

  public playBossAlert(): void {
    this.tone(520, 0.12, 'square', 0.08, 0, 660);
    this.tone(520, 0.14, 'square', 0.08, 0.15, 780);
  }

  public playTableFlip(): void {
    // Heavy desk slam + comedic crash + rising hype chime
    this.tone(135, 0.24, 'sawtooth', 0.22, 0, 38);
    this.noiseBurst(0.28, 0.22, 0.01, 280);
    this.tone(523.25, 0.12, 'triangle', 0.12, 0.16);
    this.tone(659.25, 0.12, 'triangle', 0.12, 0.24);
    this.tone(1046.5, 0.22, 'triangle', 0.14, 0.32);
  }

  public playReceiptPrint(): void {
    for (let i = 0; i < 6; i += 1) {
      this.noiseBurst(0.04, 0.05, i * 0.07, 1600);
      this.tone(420 + (i % 2) * 80, 0.03, 'square', 0.03, i * 0.07);
    }
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.tone(n, 0.22, 'triangle', 0.13, idx * 0.09);
    });
  }

  public playBankrupt(): void {
    const notes = [392.0, 369.99, 349.23, 311.13];
    notes.forEach((n, idx) => {
      const dur = idx === notes.length - 1 ? 0.42 : 0.16;
      this.tone(n, dur, 'sawtooth', 0.09, idx * 0.16, idx === 3 ? 275 : undefined);
    });
  }

  public playAugmentOpen(): void {
    // Mystical prismatic Hextech chord swell
    [523.25, 659.25, 783.99, 1174.66].forEach((n, i) => {
      this.tone(n, 0.34, 'sine', 0.09, i * 0.055);
    });
  }

  public playAugmentPick(): void {
    this.tone(587.33, 0.1, 'triangle', 0.13, 0);
    this.tone(880.0, 0.14, 'triangle', 0.14, 0.07);
    this.tone(1174.66, 0.26, 'triangle', 0.15, 0.14);
  }

  public playCrit(): void {
    this.tone(783.99, 0.08, 'triangle', 0.14, 0);
    this.tone(1046.5, 0.1, 'triangle', 0.15, 0.06);
    this.tone(1567.98, 0.22, 'sine', 0.15, 0.12);
  }

  public playAllInArm(): void {
    // 老虎机拉杆咔嚓 + 上扬蓄力音
    this.noiseBurst(0.05, 0.12, 0, 1400);
    this.tone(440, 0.12, 'sawtooth', 0.11, 0.02, 880);
  }

  public playJackpot(): void {
    // 老虎机爆大奖连串金币音阶
    const notes = [659.25, 783.99, 987.77, 1318.51, 1567.98, 2093.0];
    notes.forEach((n, i) => {
      this.tone(n, 0.16, 'triangle', 0.15, i * 0.055);
    });
  }

  public playStreakUp(streak: number): void {
    // 连胜音阶递增（Do-Re-Mi-Fa-Sol-La-Si！）
    const scale = [523.25, 587.33, 659.25, 698.46, 783.99, 880.0, 987.77, 1046.5];
    const freq = scale[Math.min(scale.length - 1, Math.max(0, streak - 1))];
    this.tone(freq, 0.12, 'triangle', 0.13, 0);
  }
}

export const sfx = new SoundEngine();
