export type BgmScene = 'milktea' | 'bbq';
export type BgmIntensity = 'normal' | 'tense' | 'augment' | 'fever' | 'allin';

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): void;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): void;
  linearRampToValueAtTime(value: number, endTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
}

export interface AudioNodeLike {
  connect(dest: unknown): void;
}

export interface GainNodeLike extends AudioNodeLike {
  gain: AudioParamLike;
}

export interface FilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  frequency: AudioParamLike;
  Q: AudioParamLike;
}

export interface OscNodeLike extends AudioNodeLike {
  type: OscillatorType;
  frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioContextLike {
  readonly state: string;
  readonly currentTime: number;
  readonly destination: unknown;
  resume(): Promise<void>;
  suspend(): Promise<void>;
  createGain(): GainNodeLike;
  createBiquadFilter(): FilterNodeLike;
  createOscillator(): OscNodeLike;
}

function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// Milk Tea: Warm City-Pop / Lo-Fi Jazz (Dm7 -> G7 -> Cmaj7 -> A7)
const MILKTEA_CHORDS: number[][] = [
  [62, 65, 69, 72], // Dm7
  [59, 65, 67, 71], // G7
  [60, 64, 67, 71], // Cmaj7
  [57, 61, 64, 67], // A7
];
const MILKTEA_BASS = [50, 50, 53, 55, 43, 43, 47, 50, 48, 48, 52, 55, 45, 45, 49, 52];
const MILKTEA_LEAD = [
  74, 0, 76, 77, 0, 76, 74, 72,
  71, 0, 74, 76, 0, 74, 71, 67,
  72, 0, 76, 79, 0, 76, 74, 72,
  73, 0, 76, 79, 76, 0, 73, 69,
];

// BBQ: Lively Night-Market Funk Groove (Am7 -> Dm7 -> G7 -> Em7)
const BBQ_CHORDS: number[][] = [
  [57, 60, 64, 67], // Am7
  [62, 65, 69, 72], // Dm7
  [59, 62, 65, 67], // G7
  [55, 59, 62, 64], // Em7
];
const BBQ_BASS = [45, 0, 45, 48, 50, 0, 50, 53, 43, 0, 47, 50, 40, 43, 47, 45];
const BBQ_LEAD = [
  69, 72, 0, 76, 74, 0, 72, 69,
  74, 0, 77, 76, 74, 72, 0, 69,
  67, 71, 0, 74, 76, 0, 74, 71,
  76, 0, 74, 72, 69, 0, 67, 64,
];

const MASTER_VOLUME = 0.16;

function defaultAudioFactory(): AudioContextLike | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  return Ctor ? (new Ctor() as unknown as AudioContextLike) : null;
}

export class BgmEngine {
  private factory: () => AudioContextLike | null;
  private ctx: AudioContextLike | null = null;
  private masterGain: GainNodeLike | null = null;
  private filter: FilterNodeLike | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private playing = false;
  private muted = false;
  private paused = false;
  private scene: BgmScene = 'milktea';
  private intensity: BgmIntensity = 'normal';
  private stepIndex = 0;

  constructor(factory: () => AudioContextLike | null = defaultAudioFactory) {
    this.factory = factory;
  }

  public isPlaying(): boolean {
    return this.playing;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getScene(): BgmScene {
    return this.scene;
  }

  public getIntensity(): BgmIntensity {
    return this.intensity;
  }

  public getCurrentBpm(): number {
    const base = this.scene === 'bbq' ? 118 : 110;
    if (this.intensity === 'allin') return base + 44;
    if (this.intensity === 'fever') return base + 34;
    if (this.intensity === 'tense') return base + 18;
    if (this.intensity === 'augment') return base - 8;
    return base;
  }

  private ensureAudio(): boolean {
    if (!this.ctx) {
      this.ctx = this.factory();
      if (!this.ctx) return false;
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.Q.value = 0.9;
      this.masterGain = this.ctx.createGain();
      this.filter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.applyFilterAndGain();
    }
    if (this.ctx.state === 'suspended' && !this.paused) {
      void this.ctx.resume();
    }
    return true;
  }

  private applyFilterAndGain(): void {
    if (!this.ctx || !this.filter || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const cutoff =
      this.intensity === 'augment'
        ? 680
        : this.intensity === 'allin'
          ? 6400
          : this.intensity === 'fever'
            ? 5600
            : this.intensity === 'tense'
              ? 4200
              : 3200;
    this.filter.frequency.setTargetAtTime(cutoff, now, 0.08);
    this.filter.frequency.value = cutoff;

    const gain = this.muted ? 0 : MASTER_VOLUME;
    this.masterGain.gain.setTargetAtTime(gain, now, 0.04);
    this.masterGain.gain.value = gain;
  }

  public setScene(scene: BgmScene): void {
    if (this.scene === scene) return;
    this.scene = scene;
    if (this.playing) {
      this.restartScheduler();
    }
  }

  public setIntensity(intensity: BgmIntensity): void {
    if (this.intensity === intensity) return;
    this.intensity = intensity;
    this.applyFilterAndGain();
    if (this.playing) {
      this.restartScheduler();
    }
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    this.applyFilterAndGain();
    return this.muted;
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.ctx) return;
    if (paused) {
      void this.ctx.suspend();
    } else if (this.playing) {
      void this.ctx.resume();
    }
  }

  public start(): void {
    if (!this.ensureAudio()) return;
    this.applyFilterAndGain();
    if (this.playing) return;
    this.playing = true;
    this.stepIndex = 0;
    this.tick();
    this.restartScheduler();
  }

  public stop(): void {
    this.playing = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private restartScheduler(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (!this.playing) return;
    // 8th-note step duration in ms
    const stepMs = Math.round((60000 / this.getCurrentBpm()) / 2);
    this.timer = setInterval(() => this.tick(), stepMs);
  }

  private playVoice(
    midi: number,
    duration: number,
    type: OscillatorType,
    peakGain: number
  ): void {
    if (!this.ctx || !this.filter || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(midiToHz(midi), now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peakGain, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.filter);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playKick(): void {
    if (!this.ctx || !this.filter || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
    osc.connect(g);
    g.connect(this.filter);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  private playHiHat(accent: boolean): void {
    if (!this.ctx || !this.filter || this.muted || this.paused) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(accent ? 5400 : 3800, now);
    g.gain.setValueAtTime(accent ? 0.045 : 0.025, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(g);
    g.connect(this.filter);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  private tick(): void {
    if (!this.playing || this.muted || this.paused || !this.ctx) return;
    const step = this.stepIndex % 32;
    const bar = Math.floor(step / 8);
    const beatInBar = step % 8;
    const isBbq = this.scene === 'bbq';
    const isFever = this.intensity === 'fever';
    const isAllIn = this.intensity === 'allin';

    // 赌狗狂热/梭哈模式直接升调（+2 / +3 半音），瞬间拉高肾上腺素！
    const transpose = isAllIn ? 3 : isFever ? 2 : 0;

    const chords = isBbq ? BBQ_CHORDS : MILKTEA_CHORDS;
    const bassLine = isBbq ? BBQ_BASS : MILKTEA_BASS;
    const leadLine = isBbq ? BBQ_LEAD : MILKTEA_LEAD;

    // 1. 底鼓律动：常规轻松摇摆，狂热/梭哈四拍轰炸！
    const kickHit =
      isAllIn
        ? beatInBar % 2 === 0 || beatInBar === 7
        : isFever
          ? beatInBar % 2 === 0
          : beatInBar === 0 || beatInBar === 4 || (this.intensity === 'tense' && beatInBar === 6);
    if (kickHit) {
      this.playKick();
    }

    // 1.5 赌狗切分高频嗨帽（轮盘紧迫感）
    if (isFever || isAllIn) {
      this.playHiHat(beatInBar % 2 === 1);
    }

    // 2. Warm Rhodes / Funk chord stabs
    const chordSteps = isBbq ? [0, 3, 5] : [0, 3, 6];
    const chord = chords[bar % chords.length];
    if (chordSteps.includes(beatInBar)) {
      for (const note of chord) {
        this.playVoice(note + transpose, 0.28, 'triangle', isFever || isAllIn ? 0.075 : 0.06);
      }
    }

    // 3. Bouncy bassline (切分弹跳贝斯)
    if (step % 2 === 0 || this.intensity === 'tense' || isFever || isAllIn) {
      const bassNote = bassLine[Math.floor(step / 2) % bassLine.length];
      if (bassNote > 0) {
        const octShift = isAllIn && step % 2 === 1 ? 12 : 0;
        this.playVoice(
          bassNote + transpose + octShift,
          0.2,
          isFever || isAllIn ? 'sawtooth' : isBbq ? 'triangle' : 'sine',
          isFever || isAllIn ? 0.14 : 0.18
        );
      }
    }

    // 4. Playful street-shop melody pluck + 老虎机轮盘高八度跳音琶音
    const leadNote = leadLine[step];
    if (leadNote > 0 && this.intensity !== 'augment') {
      this.playVoice(
        leadNote + transpose,
        0.18,
        isFever || isAllIn ? 'triangle' : 'sine',
        isFever || isAllIn ? 0.11 : 0.085
      );
    }
    if ((isFever || isAllIn) && step % 2 === 1) {
      const arpNote = chord[step % chord.length] + 12 + transpose;
      this.playVoice(arpNote, 0.11, 'square', isAllIn ? 0.055 : 0.04);
    }

    this.stepIndex = (this.stepIndex + 1) % 32;
  }
}

export const bgm = new BgmEngine();
