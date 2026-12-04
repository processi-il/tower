// Definizione e pre-rendering OfflineAudioContext di tutti gli effetti sonori (Parte D2)

import { synthTone, synthFM, synthNoise } from './sintesi.js';

const BIOME_SCALES = {
  balconies: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25],
  awnings: [293.66, 329.63, 349.23, 440.0, 493.88, 587.33],
  industrial: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0],
  neon: [246.94, 293.66, 369.99, 440.0, 493.88, 587.33],
  stratosphere: [261.63, 311.13, 392.0, 466.16, 523.25, 622.25],
  storm: [196.0, 233.08, 261.63, 293.66, 349.23, 392.0],
  volcano: [220.0, 233.08, 277.18, 329.63, 349.23, 440.0],
  garden: [329.63, 392.0, 440.0, 493.88, 587.33, 659.25],
};

function jitter(base = 1.0, pct = 0.03) {
  return base * (1 + (Math.random() * 2 - 1) * pct);
}

const SFX_SPECS = [
  ['jump', 0.16, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 240, endFreq: 490, type: 'triangle', attack: 0.004, decay: 0.07, sustain: 0.15, release: 0.06, peak: 0.28 });
    synthTone(ctx, d, 0, { freq: 480, endFreq: 720, type: 'sine', attack: 0.004, decay: 0.04, sustain: 0.1, release: 0.04, peak: 0.1 });
  }],
  ['jump_boost', 0.22, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 310, endFreq: 740, type: 'triangle', attack: 0.004, decay: 0.1, sustain: 0.2, release: 0.08, peak: 0.3 });
  }],
  ['land_stone', 0.12, (ctx, d, n) => {
    synthTone(ctx, d, 0, { freq: 135, endFreq: 68, type: 'sine', attack: 0.003, decay: 0.06, sustain: 0.05, release: 0.04, peak: 0.28 });
    synthNoise(ctx, d, n, 0, { filterType: 'lowpass', freq: 520, attack: 0.003, decay: 0.04, sustain: 0.05, release: 0.03, peak: 0.12 });
  }],
  ['land_cloth', 0.13, (ctx, d, n) => {
    synthTone(ctx, d, 0, { freq: 170, endFreq: 110, type: 'triangle', attack: 0.004, decay: 0.06, sustain: 0.05, release: 0.04, peak: 0.18 });
    synthNoise(ctx, d, n, 0, { filterType: 'bandpass', freq: 900, q: 1.5, attack: 0.004, decay: 0.05, sustain: 0.05, release: 0.04, peak: 0.12 });
  }],
  ['land_metal', 0.16, (ctx, d) => {
    synthFM(ctx, d, 0, { carrierFreq: 210, modRatio: 2.7, modIndex: 180, attack: 0.003, decay: 0.08, sustain: 0.08, release: 0.06, peak: 0.22 });
  }],
  ['land_glass', 0.18, (ctx, d) => {
    synthFM(ctx, d, 0, { carrierFreq: 1320, modRatio: 3.1, modIndex: 220, attack: 0.003, decay: 0.09, sustain: 0.08, release: 0.07, peak: 0.16 });
  }],
  ['perfect_base', 0.28, (ctx, d) => {
    synthFM(ctx, d, 0, { carrierFreq: 523.25, modRatio: 2.0, modIndex: 90, attack: 0.004, decay: 0.12, sustain: 0.15, release: 0.12, peak: 0.26 });
  }],
  ['combo_milestone', 0.45, (ctx, d) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      synthFM(ctx, d, i * 0.055, { carrierFreq: f, modRatio: 2.0, modIndex: 70, attack: 0.004, decay: 0.12, sustain: 0.18, release: 0.14, peak: 0.2 });
    });
  }],
  ['wall_kick', 0.18, (ctx, d, n) => {
    synthTone(ctx, d, 0, { freq: 180, endFreq: 420, type: 'triangle', attack: 0.003, decay: 0.07, sustain: 0.1, release: 0.05, peak: 0.24 });
    synthNoise(ctx, d, n, 0.01, { filterType: 'bandpass', freq: 1800, endFreq: 3200, q: 1.8, attack: 0.004, decay: 0.06, sustain: 0.1, release: 0.05, peak: 0.16 });
  }],
  ['bounce', 0.28, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 240, endFreq: 690, type: 'sine', attack: 0.004, decay: 0.12, sustain: 0.2, release: 0.1, peak: 0.28 });
    synthTone(ctx, d, 0.02, { freq: 480, endFreq: 960, type: 'triangle', attack: 0.004, decay: 0.1, sustain: 0.15, release: 0.08, peak: 0.12 });
  }],
  ['fan', 0.35, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'bandpass', freq: 650, endFreq: 2600, q: 2.2, attack: 0.015, decay: 0.18, sustain: 0.25, release: 0.12, peak: 0.26 });
    synthTone(ctx, d, 0, { freq: 340, endFreq: 880, type: 'sine', attack: 0.01, decay: 0.18, sustain: 0.2, release: 0.1, peak: 0.16 });
  }],
  ['crack', 0.24, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'highpass', freq: 1400, q: 1.0, attack: 0.003, decay: 0.1, sustain: 0.15, release: 0.09, peak: 0.26 });
    synthTone(ctx, d, 0, { freq: 320, endFreq: 120, type: 'sawtooth', attack: 0.003, decay: 0.09, sustain: 0.08, release: 0.08, peak: 0.16, filterFreq: 900 });
  }],
  ['blink_warn', 0.07, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 1100, endFreq: 950, type: 'sine', attack: 0.003, decay: 0.025, sustain: 0.05, release: 0.02, peak: 0.12 });
  }],
  ['blink_off', 0.16, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 720, endFreq: 160, type: 'sawtooth', attack: 0.003, decay: 0.08, sustain: 0.05, release: 0.05, peak: 0.16, filterFreq: 1600 });
  }],
  ['coin', 0.26, (ctx, d) => {
    synthFM(ctx, d, 0, { carrierFreq: 987.77, modRatio: 2.0, modIndex: 110, attack: 0.003, decay: 0.07, sustain: 0.15, release: 0.1, peak: 0.22 });
    synthFM(ctx, d, 0.045, { carrierFreq: 1318.5, modRatio: 2.0, modIndex: 80, attack: 0.003, decay: 0.08, sustain: 0.12, release: 0.1, peak: 0.2 });
  }],
  ['heart', 0.3, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 523.25, type: 'sine', attack: 0.006, decay: 0.08, sustain: 0.2, release: 0.08, peak: 0.22 });
    synthTone(ctx, d, 0.09, { freq: 659.25, type: 'sine', attack: 0.006, decay: 0.1, sustain: 0.2, release: 0.1, peak: 0.24 });
  }],
  ['magnet', 0.34, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 220, endFreq: 550, type: 'sawtooth', attack: 0.015, decay: 0.15, sustain: 0.25, release: 0.12, peak: 0.18, filterFreq: 1400 });
    synthTone(ctx, d, 0, { freq: 330, endFreq: 660, type: 'triangle', attack: 0.015, decay: 0.15, sustain: 0.2, release: 0.12, peak: 0.14 });
  }],
  ['powerup', 0.32, (ctx, d) => {
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      synthTone(ctx, d, i * 0.045, { freq: f, type: 'triangle', attack: 0.004, decay: 0.08, sustain: 0.15, release: 0.08, peak: 0.2 });
    });
  }],
  ['shield_pickup', 0.36, (ctx, d) => {
    synthFM(ctx, d, 0, { carrierFreq: 659.25, modRatio: 2.5, modIndex: 140, attack: 0.004, decay: 0.15, sustain: 0.18, release: 0.16, peak: 0.24 });
    synthFM(ctx, d, 0.06, { carrierFreq: 987.77, modRatio: 2.0, modIndex: 100, attack: 0.004, decay: 0.14, sustain: 0.15, release: 0.14, peak: 0.2 });
  }],
  ['shield_break', 0.3, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'highpass', freq: 2200, q: 1.5, attack: 0.003, decay: 0.12, sustain: 0.12, release: 0.12, peak: 0.28 });
    synthFM(ctx, d, 0, { carrierFreq: 880, modRatio: 3.4, modIndex: 350, attack: 0.003, decay: 0.12, sustain: 0.08, release: 0.1, peak: 0.22 });
  }],
  ['rocket_start', 0.45, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'bandpass', freq: 380, endFreq: 1400, q: 1.2, attack: 0.01, decay: 0.22, sustain: 0.3, release: 0.15, peak: 0.28 });
    synthTone(ctx, d, 0, { freq: 140, endFreq: 520, type: 'sawtooth', attack: 0.01, decay: 0.25, sustain: 0.2, release: 0.15, peak: 0.2, filterFreq: 1200 });
  }],
  ['rocket_end', 0.3, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'lowpass', freq: 1200, endFreq: 260, q: 1.0, attack: 0.005, decay: 0.16, sustain: 0.1, release: 0.1, peak: 0.22 });
    synthFM(ctx, d, 0.04, { carrierFreq: 783.99, modRatio: 2.0, modIndex: 70, attack: 0.004, decay: 0.1, sustain: 0.1, release: 0.1, peak: 0.18 });
  }],
  ['slowmo_start', 0.38, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 580, endFreq: 150, type: 'triangle', attack: 0.01, decay: 0.22, sustain: 0.18, release: 0.12, peak: 0.24 });
  }],
  ['slowmo_end', 0.35, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 170, endFreq: 620, type: 'triangle', attack: 0.01, decay: 0.2, sustain: 0.18, release: 0.1, peak: 0.22 });
  }],
  ['hazard_warn', 0.26, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 920, endFreq: 520, type: 'sine', attack: 0.005, decay: 0.14, sustain: 0.15, release: 0.08, peak: 0.2 });
  }],
  ['fall_pot', 0.22, (ctx, d, n) => {
    synthFM(ctx, d, 0, { carrierFreq: 420, modRatio: 2.4, modIndex: 200, attack: 0.003, decay: 0.09, sustain: 0.08, release: 0.08, peak: 0.22 });
    synthNoise(ctx, d, n, 0.01, { filterType: 'bandpass', freq: 1800, q: 1.5, attack: 0.003, decay: 0.08, sustain: 0.05, release: 0.07, peak: 0.18 });
  }],
  ['fall_wood', 0.22, (ctx, d, n) => {
    synthTone(ctx, d, 0, { freq: 180, endFreq: 95, type: 'square', attack: 0.003, decay: 0.08, sustain: 0.08, release: 0.07, peak: 0.2, filterFreq: 700 });
    synthNoise(ctx, d, n, 0, { filterType: 'bandpass', freq: 750, q: 1.8, attack: 0.003, decay: 0.08, sustain: 0.05, release: 0.06, peak: 0.18 });
  }],
  ['fall_metal', 0.26, (ctx, d) => {
    synthFM(ctx, d, 0, { carrierFreq: 310, modRatio: 3.7, modIndex: 320, attack: 0.003, decay: 0.12, sustain: 0.08, release: 0.1, peak: 0.24 });
  }],
  ['refuge_block', 0.22, (ctx, d) => {
    synthFM(ctx, d, 0, { carrierFreq: 1046.5, modRatio: 2.0, modIndex: 140, attack: 0.003, decay: 0.09, sustain: 0.12, release: 0.09, peak: 0.24 });
  }],
  ['refuge_enter', 0.34, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 392.0, type: 'sine', attack: 0.015, decay: 0.14, sustain: 0.2, release: 0.15, peak: 0.16 });
    synthTone(ctx, d, 0.02, { freq: 493.88, type: 'sine', attack: 0.015, decay: 0.14, sustain: 0.2, release: 0.15, peak: 0.14 });
    synthTone(ctx, d, 0.04, { freq: 587.33, type: 'sine', attack: 0.015, decay: 0.14, sustain: 0.2, release: 0.14, peak: 0.12 });
  }],
  ['refuge_exit', 0.22, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 392.0, endFreq: 293.66, type: 'sine', attack: 0.008, decay: 0.1, sustain: 0.15, release: 0.09, peak: 0.16 });
  }],
  ['barricade_warn', 0.28, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 660, type: 'square', attack: 0.004, decay: 0.06, sustain: 0.15, release: 0.04, peak: 0.14, filterFreq: 1600 });
    synthTone(ctx, d, 0.11, { freq: 880, type: 'square', attack: 0.004, decay: 0.06, sustain: 0.15, release: 0.05, peak: 0.14, filterFreq: 1800 });
  }],
  ['barricade_active', 0.24, (ctx, d) => {
    synthFM(ctx, d, 0, { carrierFreq: 260, modRatio: 3.1, modIndex: 280, attack: 0.003, decay: 0.1, sustain: 0.1, release: 0.1, peak: 0.24 });
  }],
  ['giant_warn', 0.42, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 420, endFreq: 680, type: 'sawtooth', attack: 0.01, decay: 0.16, sustain: 0.2, release: 0.18, peak: 0.18, filterFreq: 1400 });
  }],
  ['giant_whoosh', 0.36, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'bandpass', freq: 320, endFreq: 1600, q: 2.0, attack: 0.015, decay: 0.18, sustain: 0.2, release: 0.12, peak: 0.26 });
  }],
  ['wind_warn', 0.45, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'bandpass', freq: 420, endFreq: 1300, q: 3.0, attack: 0.03, decay: 0.2, sustain: 0.25, release: 0.18, peak: 0.18 });
  }],
  ['wind_gust', 0.85, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'bandpass', freq: 520, endFreq: 850, q: 1.4, attack: 0.08, decay: 0.4, sustain: 0.35, release: 0.3, peak: 0.22 });
  }],
  ['lava_tick', 0.32, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'lowpass', freq: 180, q: 1.2, attack: 0.02, decay: 0.15, sustain: 0.2, release: 0.12, peak: 0.2 });
    synthTone(ctx, d, 0.08, { freq: 110, endFreq: 210, type: 'sine', attack: 0.006, decay: 0.06, sustain: 0.1, release: 0.06, peak: 0.12 });
  }],
  ['hit', 0.36, (ctx, d, n) => {
    synthTone(ctx, d, 0, { freq: 220, endFreq: 68, type: 'sawtooth', attack: 0.003, decay: 0.16, sustain: 0.15, release: 0.14, peak: 0.3, filterFreq: 950 });
    synthNoise(ctx, d, n, 0, { filterType: 'lowpass', freq: 900, attack: 0.003, decay: 0.1, sustain: 0.1, release: 0.1, peak: 0.24 });
  }],
  ['heartbeat', 0.24, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 68, endFreq: 42, type: 'sine', attack: 0.006, decay: 0.07, sustain: 0.1, release: 0.06, peak: 0.24 });
    synthTone(ctx, d, 0.11, { freq: 62, endFreq: 40, type: 'sine', attack: 0.006, decay: 0.06, sustain: 0.08, release: 0.05, peak: 0.18 });
  }],
  ['zone_up', 0.55, (ctx, d) => {
    [392.0, 493.88, 587.33, 783.99].forEach((f, i) => {
      synthFM(ctx, d, i * 0.08, { carrierFreq: f, modRatio: 2.0, modIndex: 80, attack: 0.005, decay: 0.14, sustain: 0.2, release: 0.16, peak: 0.22 });
    });
  }],
  ['checkpoint', 0.45, (ctx, d, n) => {
    synthFM(ctx, d, 0, { carrierFreq: 880, modRatio: 2.0, modIndex: 90, attack: 0.004, decay: 0.14, sustain: 0.2, release: 0.16, peak: 0.24 });
    synthFM(ctx, d, 0.08, { carrierFreq: 1174.66, modRatio: 2.0, modIndex: 70, attack: 0.004, decay: 0.14, sustain: 0.2, release: 0.16, peak: 0.22 });
    synthNoise(ctx, d, n, 0.05, { filterType: 'bandpass', freq: 1400, q: 1.5, attack: 0.01, decay: 0.12, sustain: 0.1, release: 0.1, peak: 0.1 });
  }],
  ['checkpoint_continue', 0.4, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 240, endFreq: 760, type: 'triangle', attack: 0.01, decay: 0.22, sustain: 0.2, release: 0.12, peak: 0.22 });
  }],
  ['garden', 0.65, (ctx, d) => {
    [523.25, 659.25, 783.99, 987.77, 1318.5].forEach((f, i) => {
      synthTone(ctx, d, i * 0.06, { freq: f, type: 'sine', attack: 0.006, decay: 0.16, sustain: 0.2, release: 0.18, peak: 0.18 });
    });
    synthTone(ctx, d, 0.28, { freq: 1760, endFreq: 2200, type: 'sine', attack: 0.004, decay: 0.05, sustain: 0.1, release: 0.04, peak: 0.1 });
  }],
  ['chest_spotted', 0.35, (ctx, d) => {
    [1046.5, 1318.5, 1567.98].forEach((f, i) => {
      synthFM(ctx, d, i * 0.055, { carrierFreq: f, modRatio: 2.0, modIndex: 60, attack: 0.004, decay: 0.1, sustain: 0.1, release: 0.1, peak: 0.18 });
    });
  }],
  ['chest_collected', 0.42, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 260, endFreq: 140, type: 'triangle', attack: 0.004, decay: 0.08, sustain: 0.1, release: 0.06, peak: 0.2 });
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      synthFM(ctx, d, 0.06 + i * 0.05, { carrierFreq: f, modRatio: 2.0, modIndex: 90, attack: 0.004, decay: 0.1, sustain: 0.15, release: 0.1, peak: 0.2 });
    });
  }],
  ['new_record', 0.72, (ctx, d) => {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      synthFM(ctx, d, i * 0.085, { carrierFreq: f, modRatio: 2.0, modIndex: 90, attack: 0.005, decay: 0.15, sustain: 0.22, release: 0.2, peak: 0.22 });
    });
  }],
  ['countdown_beep', 0.15, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 587.33, type: 'sine', attack: 0.004, decay: 0.06, sustain: 0.2, release: 0.06, peak: 0.22 });
  }],
  ['countdown_go', 0.28, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 880, type: 'triangle', attack: 0.004, decay: 0.12, sustain: 0.25, release: 0.12, peak: 0.26 });
  }],
  ['pause_in', 0.2, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 440, type: 'sine', attack: 0.004, decay: 0.05, sustain: 0.1, release: 0.04, peak: 0.16 });
    synthTone(ctx, d, 0.06, { freq: 329.63, type: 'sine', attack: 0.004, decay: 0.06, sustain: 0.1, release: 0.05, peak: 0.16 });
  }],
  ['furia_inizio', 0.45, (ctx, d) => {
    [440, 554.37, 659.25, 880, 1108.73].forEach((f, i) => {
      synthFM(ctx, d, i * 0.045, { carrierFreq: f, modRatio: 2.0, modIndex: 130, attack: 0.004, decay: 0.12, sustain: 0.18, release: 0.12, peak: 0.24 });
    });
  }],
  ['furia_fine', 0.32, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 523.25, endFreq: 220, type: 'triangle', attack: 0.006, decay: 0.18, sustain: 0.12, release: 0.1, peak: 0.22 });
  }],
  ['pause_out', 0.2, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 329.63, type: 'sine', attack: 0.004, decay: 0.05, sustain: 0.1, release: 0.04, peak: 0.16 });
    synthTone(ctx, d, 0.06, { freq: 440, type: 'sine', attack: 0.004, decay: 0.06, sustain: 0.1, release: 0.05, peak: 0.16 });
  }],
  ['gameover', 0.72, (ctx, d) => {
    [392.0, 349.23, 311.13, 261.63].forEach((f, i) => {
      synthTone(ctx, d, i * 0.13, { freq: f, type: 'triangle', attack: 0.006, decay: 0.12, sustain: 0.2, release: 0.14, peak: 0.22 });
    });
  }],
  ['ui_click', 0.06, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 680, endFreq: 520, type: 'sine', attack: 0.003, decay: 0.02, sustain: 0.05, release: 0.02, peak: 0.14 });
  }],
  ['ui_toggle', 0.08, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 520, endFreq: 760, type: 'sine', attack: 0.003, decay: 0.03, sustain: 0.05, release: 0.03, peak: 0.14 });
  }],
  ['ui_tab', 0.07, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 580, endFreq: 720, type: 'triangle', attack: 0.003, decay: 0.025, sustain: 0.05, release: 0.025, peak: 0.12 });
  }],
  ['ui_panel', 0.12, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 320, endFreq: 480, type: 'sine', attack: 0.004, decay: 0.05, sustain: 0.1, release: 0.04, peak: 0.12 });
  }],
  ['shop_buy', 0.34, (ctx, d) => {
    synthFM(ctx, d, 0, { carrierFreq: 1174.66, modRatio: 2.0, modIndex: 80, attack: 0.003, decay: 0.08, sustain: 0.1, release: 0.08, peak: 0.22 });
    synthFM(ctx, d, 0.08, { carrierFreq: 1567.98, modRatio: 2.0, modIndex: 80, attack: 0.003, decay: 0.12, sustain: 0.15, release: 0.12, peak: 0.24 });
  }],
  ['shop_fail', 0.2, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 160, endFreq: 115, type: 'triangle', attack: 0.004, decay: 0.09, sustain: 0.1, release: 0.07, peak: 0.22 });
  }],
  ['equip_skin', 0.16, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'bandpass', freq: 1500, endFreq: 2400, q: 1.5, attack: 0.006, decay: 0.07, sustain: 0.1, release: 0.06, peak: 0.16 });
  }],
  ['mission_complete', 0.48, (ctx, d) => {
    [440, 554.37, 659.25, 880].forEach((f, i) => {
      synthFM(ctx, d, i * 0.07, { carrierFreq: f, modRatio: 2.0, modIndex: 70, attack: 0.004, decay: 0.1, sustain: 0.15, release: 0.12, peak: 0.2 });
    });
  }],
  ['achievement', 0.56, (ctx, d) => {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
      synthFM(ctx, d, i * 0.07, { carrierFreq: f, modRatio: 2.0, modIndex: 90, attack: 0.004, decay: 0.12, sustain: 0.18, release: 0.14, peak: 0.2 });
    });
  }],
  ['daily_reward', 0.62, (ctx, d) => {
    [392.0, 493.88, 587.33, 783.99, 987.77].forEach((f, i) => {
      synthTone(ctx, d, i * 0.07, { freq: f, type: 'triangle', attack: 0.005, decay: 0.11, sustain: 0.18, release: 0.14, peak: 0.2 });
    });
  }],
  ['chest_bounce', 0.16, (ctx, d) => {
    synthTone(ctx, d, 0, { freq: 170, endFreq: 95, type: 'sine', attack: 0.003, decay: 0.07, sustain: 0.1, release: 0.06, peak: 0.26 });
  }],
  ['chest_charge', 0.22, (ctx, d) => {
    synthFM(ctx, d, 0, { carrierFreq: 330, modRatio: 2.0, modIndex: 90, attack: 0.004, decay: 0.1, sustain: 0.15, release: 0.08, peak: 0.22 });
  }],
  ['chest_burst', 0.55, (ctx, d, n) => {
    synthNoise(ctx, d, n, 0, { filterType: 'bandpass', freq: 950, endFreq: 2800, q: 1.0, attack: 0.005, decay: 0.25, sustain: 0.2, release: 0.2, peak: 0.26 });
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      synthFM(ctx, d, 0.04 + i * 0.055, { carrierFreq: f, modRatio: 2.0, modIndex: 100, attack: 0.004, decay: 0.12, sustain: 0.18, release: 0.14, peak: 0.22 });
    });
  }],
  ['chest_reveal_comune', 0.45, (ctx, d) => {
    [440, 554.37, 659.25].forEach((f, i) => {
      synthFM(ctx, d, i * 0.07, { carrierFreq: f, modRatio: 2.0, modIndex: 70, attack: 0.004, decay: 0.12, sustain: 0.15, release: 0.14, peak: 0.2 });
    });
  }],
  ['chest_reveal_raro', 0.55, (ctx, d) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      synthFM(ctx, d, i * 0.07, { carrierFreq: f, modRatio: 2.0, modIndex: 90, attack: 0.004, decay: 0.14, sustain: 0.18, release: 0.16, peak: 0.22 });
    });
  }],
  ['chest_reveal_epico', 0.65, (ctx, d) => {
    [587.33, 739.99, 880, 1174.66, 1479.98].forEach((f, i) => {
      synthFM(ctx, d, i * 0.07, { carrierFreq: f, modRatio: 2.0, modIndex: 110, attack: 0.004, decay: 0.14, sustain: 0.2, release: 0.18, peak: 0.24 });
    });
  }],
  ['chest_reveal_leggendario', 0.8, (ctx, d) => {
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0].forEach((f, i) => {
      synthFM(ctx, d, i * 0.065, { carrierFreq: f, modRatio: 2.0, modIndex: 130, attack: 0.004, decay: 0.16, sustain: 0.22, release: 0.22, peak: 0.24 });
    });
  }],
];

export class EffettiAudio {
  constructor(motore) {
    this.motore = motore;
    this._coinStreak = 0;
    this._lastCoinTime = 0;
    this._prerenderStarted = false;
    this._readyPromise = null;
  }

  prerenderAll() {
    if (this._readyPromise) return this._readyPromise;
    this._prerenderStarted = true;
    const priorityKeys = new Set(['jump', 'land_stone', 'coin', 'hit', 'ui_click', 'gameover']);
    const firstBatch = SFX_SPECS.filter(([k]) => priorityKeys.has(k));
    const rest = SFX_SPECS.filter(([k]) => !priorityKeys.has(k));
    const ordered = [...firstBatch, ...rest];

    this._readyPromise = (async () => {
      const batchSize = 8;
      for (let i = 0; i < ordered.length; i += batchSize) {
        const chunk = ordered.slice(i, i + batchSize);
        await Promise.all(chunk.map(([key, dur, fn]) => this.motore.prerenderBuffer(key, dur, fn)));
        if (i + batchSize < ordered.length) {
          await new Promise((res) => {
            if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
              window.requestIdleCallback(res, { timeout: 60 });
            } else {
              setTimeout(res, 16);
            }
          });
        }
      }
    })();
    return this._readyPromise;
  }

  ready() {
    return this.prerenderAll();
  }

  _play(key, opts = {}) {
    this.prerenderAll();
    return this.motore.playBuffer(key, opts);
  }

  jump(isBoosted = false) {
    this._play(isBoosted ? 'jump_boost' : 'jump', {
      gain: jitter(0.85, 0.03),
      rate: jitter(1.0, 0.03),
      dedupMs: 40,
    });
  }

  land(platType = 'balcony', biomeId = 'balconies') {
    let key = 'land_stone';
    if (platType === 'awning' || platType === 'fragile_awning') key = 'land_cloth';
    else if (platType === 'ice_glass') key = 'land_glass';
    else if (biomeId === 'industrial' || platType === 'moving' || platType === 'fan') key = 'land_metal';
    this._play(key, { gain: jitter(0.8, 0.03), rate: jitter(1.0, 0.03), dedupMs: 45 });
  }

  perfectNote(combo = 1, biomeId = 'balconies') {
    const scale = BIOME_SCALES[biomeId] || BIOME_SCALES.balconies;
    const freq = scale[(Math.max(1, combo) - 1) % scale.length];
    this._play('perfect_base', {
      gain: 0.85,
      rate: freq / 523.25,
      reverb: 0.25,
      dedupMs: 40,
    });
  }

  comboMilestone() {
    this._play('combo_milestone', { gain: 0.9, reverb: 0.3, dedupMs: 120 });
  }

  furiaInizio() {
    this._play('furia_inizio', { gain: 0.95, reverb: 0.3, dedupMs: 150 });
  }

  furiaFine() {
    this._play('furia_fine', { gain: 0.85, reverb: 0.2, dedupMs: 150 });
  }

  wallKick() {
    this._play('wall_kick', { gain: 0.9, rate: jitter(1.0, 0.03), dedupMs: 50 });
  }

  bounce() {
    this._play('bounce', { gain: 0.9, rate: jitter(1.0, 0.03), dedupMs: 50 });
  }

  fan() {
    this._play('fan', { gain: 0.9, reverb: 0.15, dedupMs: 60 });
  }

  crack() {
    this._play('crack', { gain: 0.9, dedupMs: 60 });
  }

  blinkWarn() {
    this._play('blink_warn', { gain: 0.55, dedupMs: 160 });
  }

  blinkOff() {
    this._play('blink_off', { gain: 0.7, dedupMs: 100 });
  }

  coin(rateOverride = null) {
    const now = performance.now();
    if (rateOverride !== null) {
      this._play('coin', { gain: 0.85, rate: rateOverride, reverb: 0.15, dedupMs: 30 });
      return;
    }
    if (now - this._lastCoinTime < 400) {
      this._coinStreak = Math.min(8, this._coinStreak + 1);
    } else {
      this._coinStreak = 0;
    }
    this._lastCoinTime = now;
    const rate = Math.pow(2, this._coinStreak / 12) * jitter(1.0, 0.02);
    this._play('coin', { gain: jitter(0.8, 0.03), rate, reverb: 0.15, dedupMs: 30 });
  }

  heart() {
    this._play('heart', { gain: 0.9, reverb: 0.2, dedupMs: 80 });
  }

  magnet() {
    this._play('magnet', { gain: 0.85, reverb: 0.2, dedupMs: 80 });
  }

  powerup() {
    this._play('powerup', { gain: 0.85, reverb: 0.2, dedupMs: 80 });
  }

  shieldPickup() {
    this._play('shield_pickup', { gain: 0.9, reverb: 0.3, dedupMs: 80 });
  }

  shieldBreak() {
    this.motore.duckMusic(0.3, 0.6);
    this._play('shield_break', { gain: 0.95, reverb: 0.2, dedupMs: 100 });
  }

  rocketStart() {
    this._play('rocket_start', { gain: 0.95, reverb: 0.2, dedupMs: 100 });
  }

  rocketEnd() {
    this._play('rocket_end', { gain: 0.85, reverb: 0.2, dedupMs: 100 });
  }

  slowmoStart() {
    this._play('slowmo_start', { gain: 0.85, reverb: 0.25, dedupMs: 100 });
  }

  slowmoEnd() {
    this._play('slowmo_end', { gain: 0.85, reverb: 0.2, dedupMs: 100 });
  }

  hazardWarn(pan = 0) {
    this._play('hazard_warn', { gain: 0.8, pan, dedupMs: 120 });
  }

  fallingImpact(biomeId = 'balconies') {
    const key =
      biomeId === 'balconies'
        ? 'fall_pot'
        : biomeId === 'awnings'
          ? 'fall_wood'
          : 'fall_metal';
    this._play(key, { gain: 0.85, rate: jitter(1.0, 0.04), dedupMs: 70 });
  }

  refugeBlock() {
    this._play('refuge_block', { gain: 0.85, reverb: 0.35, dedupMs: 60 });
  }

  refugeEnter() {
    this._play('refuge_enter', { gain: 0.75, reverb: 0.3, dedupMs: 150 });
  }

  refugeExit() {
    this._play('refuge_exit', { gain: 0.65, dedupMs: 150 });
  }

  barricadeWarn() {
    this._play('barricade_warn', { gain: 0.8, dedupMs: 120 });
  }

  barricadeActivate() {
    this._play('barricade_active', { gain: 0.8, dedupMs: 120 });
  }

  giantWarn() {
    this._play('giant_warn', { gain: 0.85, dedupMs: 180 });
  }

  giantWhoosh(pan = 0) {
    this._play('giant_whoosh', { gain: 0.85, pan, dedupMs: 180 });
  }

  windWarn() {
    this._play('wind_warn', { gain: 0.85, reverb: 0.2, dedupMs: 250 });
  }

  windGust() {
    this._play('wind_gust', { gain: 0.85, reverb: 0.2, dedupMs: 300 });
  }

  lavaTick(proximity = 0.5) {
    this._play('lava_tick', { gain: 0.35 + proximity * 0.45, dedupMs: 550 });
  }

  hit() {
    this.motore.duckMusic(0.32, 0.55);
    this._play('hit', { gain: 0.95, dedupMs: 120, priority: 3 });
  }

  heartbeatTick() {
    this._play('heartbeat', { gain: 0.65, dedupMs: 800 });
  }

  zoneUp(biomeId = 'balconies') {
    const pitchMap = {
      balconies: 1.0,
      awnings: 1.12,
      industrial: 0.88,
      neon: 1.18,
      stratosphere: 1.25,
      storm: 0.94,
      volcano: 0.82,
      garden: 1.33,
    };
    this._play('zone_up', {
      gain: 0.9,
      rate: pitchMap[biomeId] || 1.0,
      reverb: 0.3,
      dedupMs: 150,
    });
  }

  checkpointReached() {
    this._play('checkpoint', { gain: 0.9, reverb: 0.25, dedupMs: 150 });
  }

  checkpointContinue() {
    this._play('checkpoint_continue', { gain: 0.9, reverb: 0.2, dedupMs: 150 });
  }

  gardenEnter() {
    this._play('garden', { gain: 0.9, reverb: 0.35, dedupMs: 200 });
  }

  chestSpotted() {
    this._play('chest_spotted', { gain: 0.8, reverb: 0.3, dedupMs: 200 });
  }

  chestCollected() {
    this._play('chest_collected', { gain: 0.9, reverb: 0.25, dedupMs: 150 });
  }

  newRecord() {
    this.motore.duckMusic(0.35, 0.55);
    this._play('new_record', { gain: 0.95, reverb: 0.35, dedupMs: 200, priority: 3 });
  }

  countdownBeep(isGo = false) {
    this._play(isGo ? 'countdown_go' : 'countdown_beep', { gain: 0.85, dedupMs: 100, priority: 2 });
  }

  pauseSound() {
    this._play('pause_in', { gain: 0.75, bus: 'ui', dedupMs: 80, priority: 2 });
  }

  resumeSound() {
    this._play('pause_out', { gain: 0.75, bus: 'ui', dedupMs: 80, priority: 2 });
  }

  gameOver() {
    this._play('gameover', { gain: 0.9, reverb: 0.25, dedupMs: 200, priority: 3 });
  }

  uiClick() {
    this._play('ui_click', { gain: 0.7, bus: 'ui', dedupMs: 40 });
  }

  uiToggle() {
    this._play('ui_toggle', { gain: 0.7, bus: 'ui', dedupMs: 40 });
  }

  uiTab() {
    this._play('ui_tab', { gain: 0.7, bus: 'ui', dedupMs: 40 });
  }

  uiPanel() {
    this._play('ui_panel', { gain: 0.65, bus: 'ui', dedupMs: 60 });
  }

  shopBuy() {
    this._play('shop_buy', { gain: 0.85, reverb: 0.2, dedupMs: 80 });
  }

  shopFail() {
    this._play('shop_fail', { gain: 0.8, dedupMs: 80 });
  }

  equipSkin() {
    this._play('equip_skin', { gain: 0.8, dedupMs: 60 });
  }

  missionComplete() {
    this._play('mission_complete', { gain: 0.9, reverb: 0.25, dedupMs: 120 });
  }

  achievementUnlock() {
    this._play('achievement', { gain: 0.9, reverb: 0.3, dedupMs: 120 });
  }

  dailyReward() {
    this._play('daily_reward', { gain: 0.9, reverb: 0.25, dedupMs: 120 });
  }

  chestBounce() {
    this._play('chest_bounce', { gain: 0.85, rate: jitter(1.0, 0.04), dedupMs: 45 });
  }

  chestCharge(step = 0) {
    this._play('chest_charge', {
      gain: 0.85,
      rate: Math.min(1.6, 0.9 + step * 0.14),
      reverb: 0.2,
      dedupMs: 45,
    });
  }

  chestBurst() {
    this._play('chest_burst', { gain: 0.95, reverb: 0.3, dedupMs: 100 });
  }

  chestReveal(rarity = 'comune') {
    const map = {
      comune: 'chest_reveal_comune',
      raro: 'chest_reveal_raro',
      epico: 'chest_reveal_epico',
      leggendario: 'chest_reveal_leggendario',
    };
    this._play(map[rarity] || 'chest_reveal_comune', { gain: 0.95, reverb: 0.35, dedupMs: 100 });
  }
}
