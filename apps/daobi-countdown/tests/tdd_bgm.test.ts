import { describe, expect, it } from 'vitest';
import { BgmEngine, type AudioContextLike } from '@dy/shared-audio';

function createFakeAudioContext() {
  let filterFreq = 4000;
  let masterGain = 0.2;
  let state: 'running' | 'suspended' = 'running';
  let oscillatorsCreated = 0;

  const makeParam = (setter: (v: number) => void, getter: () => number) => ({
    get value() {
      return getter();
    },
    set value(v: number) {
      setter(v);
    },
    setValueAtTime(v: number) {
      setter(v);
    },
    setTargetAtTime(v: number) {
      setter(v);
    },
    linearRampToValueAtTime(v: number) {
      setter(v);
    },
    exponentialRampToValueAtTime(v: number) {
      setter(v);
    },
  });

  const ctx: AudioContextLike = {
    get state() {
      return state;
    },
    currentTime: 0,
    destination: {},
    resume: async () => {
      state = 'running';
    },
    suspend: async () => {
      state = 'suspended';
    },
    createGain: () => ({
      gain: makeParam(
        (v) => {
          masterGain = v;
        },
        () => masterGain
      ),
      connect() {},
    }),
    createBiquadFilter: () => ({
      type: 'lowpass',
      frequency: makeParam(
        (v) => {
          filterFreq = v;
        },
        () => filterFreq
      ),
      Q: makeParam(
        () => {},
        () => 1
      ),
      connect() {},
    }),
    createOscillator: () => {
      oscillatorsCreated += 1;
      return {
        type: 'triangle',
        frequency: makeParam(
          () => {},
          () => 440
        ),
        connect() {},
        start() {},
        stop() {},
      };
    },
  };

  return {
    ctx,
    getFilterFreq: () => filterFreq,
    getMasterGain: () => masterGain,
    getState: () => state,
    getOscCount: () => oscillatorsCreated,
  };
}

describe('Seam 4: 动态变奏 Web Audio BGM 引擎', () => {
  it('支持奶茶/烧烤双曲风、normal/tense/augment 动态滤镜与提速、静音和切后台暂停', () => {
    const fake = createFakeAudioContext();
    const bgm = new BgmEngine(() => fake.ctx);

    bgm.setScene('milktea');
    bgm.start();
    expect(bgm.isPlaying()).toBe(true);
    const normalBpm = bgm.getCurrentBpm();

    // Switching to tense (Boss Day / low stat) increases BPM
    bgm.setIntensity('tense');
    const tenseBpm = bgm.getCurrentBpm();
    expect(tenseBpm).toBeGreaterThan(normalBpm);

    // Switching to gambler fever (3-streak / IPO sprint) boosts BPM & brightness further!
    bgm.setIntensity('fever');
    const feverBpm = bgm.getCurrentBpm();
    expect(feverBpm).toBeGreaterThan(tenseBpm);
    expect(fake.getFilterFreq()).toBeGreaterThan(4500);

    // Arming All-In (🎲 梭哈×3) surges into maximum roulette-heartbeat BPM!
    bgm.setIntensity('allin');
    expect(bgm.getCurrentBpm()).toBeGreaterThan(feverBpm);
    expect(fake.getFilterFreq()).toBeGreaterThan(5800);

    // Switching to augment (Hextech 3-pick) engages lowpass dreamy filter
    bgm.setIntensity('augment');
    expect(fake.getFilterFreq()).toBeLessThanOrEqual(800);

    // Switching back to normal restores bright filter
    bgm.setIntensity('normal');
    expect(fake.getFilterFreq()).toBeGreaterThanOrEqual(2400);

    // Switching scene to BBQ changes groove BPM
    bgm.setScene('bbq');
    expect(bgm.getScene()).toBe('bbq');

    // Mute sets gain to 0; unmute restores positive gain
    bgm.toggleMute();
    expect(bgm.isMuted()).toBe(true);
    expect(fake.getMasterGain()).toBe(0);
    bgm.toggleMute();
    expect(bgm.isMuted()).toBe(false);
    expect(fake.getMasterGain()).toBeGreaterThan(0);

    // Tab visibility pause & resume
    bgm.setPaused(true);
    expect(fake.getState()).toBe('suspended');
    bgm.setPaused(false);
    expect(fake.getState()).toBe('running');

    bgm.stop();
    expect(bgm.isPlaying()).toBe(false);
  });
});
