// Musica procedurale originale a 3 strati adattivi, forma A-A-B-A e scheduler lookahead (Parte D3)

import { synthTone, synthNoise } from './sintesi.js';

const TRACKS = {
  home: {
    bpm: 102,
    wave: 'sine',
    padWave: 'triangle',
    chords: [
      [261.63, 329.63, 392.0],
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
    ],
    melA: [523.25, 0, 659.25, 587.33, 523.25, 0, 392.0, 440.0, 523.25, 587.33, 659.25, 0, 587.33, 523.25, 392.0, 0],
    melB: [659.25, 0, 783.99, 659.25, 587.33, 523.25, 440.0, 0, 523.25, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33, 0],
  },
  balconies: {
    bpm: 118,
    wave: 'triangle',
    padWave: 'sine',
    chords: [
      [261.63, 329.63, 392.0],
      [196.0, 246.94, 293.66],
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
    ],
    melA: [523.25, 587.33, 659.25, 0, 783.99, 659.25, 587.33, 523.25, 440.0, 523.25, 587.33, 659.25, 587.33, 0, 523.25, 0],
    melB: [783.99, 659.25, 587.33, 659.25, 880.0, 783.99, 659.25, 0, 587.33, 659.25, 783.99, 880.0, 1046.5, 880.0, 783.99, 0],
  },
  awnings: {
    bpm: 126,
    wave: 'triangle',
    padWave: 'triangle',
    chords: [
      [293.66, 349.23, 440.0],
      [261.63, 329.63, 392.0],
      [220.0, 261.63, 329.63],
      [246.94, 293.66, 392.0],
    ],
    melA: [587.33, 659.25, 698.46, 880.0, 698.46, 659.25, 587.33, 0, 523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 440.0, 0],
    melB: [880.0, 0, 987.77, 880.0, 783.99, 698.46, 659.25, 587.33, 698.46, 783.99, 880.0, 987.77, 1174.66, 987.77, 880.0, 0],
  },
  industrial: {
    bpm: 132,
    wave: 'sawtooth',
    padWave: 'triangle',
    chords: [
      [220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66],
      [174.61, 220.0, 261.63],
      [164.81, 196.0, 246.94],
    ],
    melA: [440.0, 0, 523.25, 440.0, 587.33, 0, 523.25, 493.88, 440.0, 392.0, 440.0, 523.25, 659.25, 587.33, 523.25, 0],
    melB: [659.25, 587.33, 523.25, 659.25, 783.99, 0, 659.25, 587.33, 523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 0],
  },
  neon: {
    bpm: 136,
    wave: 'sawtooth',
    padWave: 'sawtooth',
    chords: [
      [246.94, 293.66, 369.99],
      [196.0, 246.94, 293.66],
      [220.0, 277.18, 329.63],
      [185.0, 220.0, 277.18],
    ],
    melA: [493.88, 587.33, 739.99, 0, 880.0, 739.99, 587.33, 493.88, 440.0, 493.88, 587.33, 739.99, 987.77, 880.0, 739.99, 0],
    melB: [987.77, 880.0, 739.99, 880.0, 1174.66, 987.77, 880.0, 739.99, 587.33, 739.99, 880.0, 987.77, 1174.66, 987.77, 880.0, 0],
  },
  stratosphere: {
    bpm: 116,
    wave: 'sine',
    padWave: 'sine',
    chords: [
      [261.63, 311.13, 392.0],
      [233.08, 293.66, 349.23],
      [207.65, 261.63, 311.13],
      [196.0, 233.08, 293.66],
    ],
    melA: [523.25, 0, 622.25, 783.99, 0, 932.33, 783.99, 622.25, 523.25, 622.25, 783.99, 0, 1046.5, 932.33, 783.99, 0],
    melB: [1046.5, 932.33, 783.99, 0, 622.25, 783.99, 932.33, 1046.5, 1244.5, 1046.5, 932.33, 783.99, 622.25, 783.99, 932.33, 0],
  },
  storm: {
    bpm: 140,
    wave: 'sawtooth',
    padWave: 'triangle',
    chords: [
      [196.0, 233.08, 293.66],
      [174.61, 207.65, 261.63],
      [155.56, 196.0, 233.08],
      [146.83, 174.61, 220.0],
    ],
    melA: [392.0, 466.16, 523.25, 587.33, 523.25, 466.16, 392.0, 0, 349.23, 392.0, 466.16, 587.33, 698.46, 587.33, 523.25, 0],
    melB: [783.99, 698.46, 587.33, 698.46, 783.99, 932.33, 783.99, 698.46, 587.33, 698.46, 783.99, 932.33, 1046.5, 932.33, 783.99, 0],
  },
  volcano: {
    bpm: 134,
    wave: 'sawtooth',
    padWave: 'sawtooth',
    chords: [
      [220.0, 277.18, 329.63],
      [233.08, 293.66, 349.23],
      [196.0, 233.08, 293.66],
      [174.61, 220.0, 277.18],
    ],
    melA: [440.0, 466.16, 554.37, 0, 659.25, 554.37, 466.16, 440.0, 349.23, 440.0, 466.16, 554.37, 698.46, 659.25, 554.37, 0],
    melB: [659.25, 698.46, 880.0, 698.46, 659.25, 554.37, 466.16, 440.0, 554.37, 659.25, 698.46, 880.0, 932.33, 880.0, 659.25, 0],
  },
  garden: {
    bpm: 112,
    wave: 'sine',
    padWave: 'sine',
    chords: [
      [329.63, 392.0, 493.88],
      [261.63, 329.63, 392.0],
      [293.66, 369.99, 440.0],
      [246.94, 293.66, 369.99],
    ],
    melA: [659.25, 783.99, 880.0, 987.77, 880.0, 783.99, 659.25, 0, 587.33, 659.25, 783.99, 987.77, 1174.66, 987.77, 880.0, 0],
    melB: [987.77, 1174.66, 1318.5, 0, 1174.66, 987.77, 880.0, 783.99, 880.0, 987.77, 1174.66, 1318.5, 1567.98, 1318.5, 1174.66, 0],
  },
  chest_opening: {
    bpm: 124,
    wave: 'triangle',
    padWave: 'sine',
    chords: [
      [261.63, 329.63, 392.0],
      [293.66, 369.99, 440.0],
      [329.63, 415.3, 493.88],
      [392.0, 493.88, 587.33],
    ],
    melA: [523.25, 0, 659.25, 0, 587.33, 0, 739.99, 0, 659.25, 0, 830.61, 0, 783.99, 987.77, 1174.66, 0],
    melB: [523.25, 659.25, 783.99, 1046.5, 587.33, 739.99, 880.0, 1174.66, 659.25, 830.61, 987.77, 1318.5, 783.99, 987.77, 1174.66, 1567.98],
  },
};

export class MusicaProcedurale {
  constructor(motore) {
    this.motore = motore;
    this.playing = false;
    this.mode = 'home'; // 'home' | 'playing' | 'paused' | 'chest' | 'off'
    this.biomeId = 'balconies';
    this.pendingBiomeId = null;
    this.heightMeters = 0;
    this.tempoScale = 1.0;
    this.layer = 1; // 1..3
    this.tension = false;
    this.alRiparo = false;
    this.slowmo = false;

    this.step = 0;
    this.bar = 0;
    this.activeLayer = 1;
    this.biomeFadeBars = 0;
    this.nextStepTime = 0;
    this.timerId = null;
  }

  setState({
    mode = null,
    playing = null,
    biomeId = null,
    heightMeters = null,
    layer = null,
    tension = null,
    alRiparo = null,
    slowmo = null,
  } = {}) {
    if (mode !== null) {
      this.mode = mode;
    } else if (playing !== null) {
      this.mode = playing ? 'playing' : 'paused';
    }

    if (biomeId && TRACKS[biomeId] && biomeId !== this.biomeId) {
      if (!this.playing) {
        this.biomeId = biomeId;
      } else if (this.pendingBiomeId !== biomeId) {
        this.pendingBiomeId = biomeId;
        this.biomeFadeBars = 2; // dissolvenza su 2 battute
      }
    }
    if (heightMeters !== null) this.heightMeters = heightMeters;
    if (layer !== null) this.layer = Math.max(1, Math.min(3, layer));
    if (tension !== null) this.tension = Boolean(tension);
    if (alRiparo !== null) this.alRiparo = Boolean(alRiparo);
    if (slowmo !== null) this.slowmo = Boolean(slowmo);

    // Muffling & volume per pausa / rifugio / rallentatore / home
    const muffled = this.mode === 'paused' || this.alRiparo || this.slowmo;
    const baseScale = this.mode === 'paused' ? 0.3 : this.mode === 'home' ? 0.55 : 1.0;
    const fadeScale = this.biomeFadeBars === 2 ? 0.55 : this.biomeFadeBars === 1 ? 0.78 : 1.0;
    this.motore.setMusicMuffled(muffled, baseScale * fadeScale);

    const shouldPlay =
      !this.motore.muted &&
      this.motore.musicVolume > 0.01 &&
      (this.mode === 'playing' || this.mode === 'paused' || this.mode === 'home' || this.mode === 'chest');

    if (shouldPlay && !this.playing) {
      if (this.motore.ctx || this.mode === 'playing') {
        this.start();
      }
    } else if (!shouldPlay && this.playing) {
      this.stop();
    }
  }

  start() {
    const ctx = this.motore.ensureContext();
    if (!ctx || this.playing) return;
    this.playing = true;
    this.nextStepTime = ctx.currentTime + 0.06;
    if (this.timerId) clearInterval(this.timerId);
    this.timerId = setInterval(() => this._tick(), 25);
  }

  stop() {
    this.playing = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  _tick() {
    if (!this.playing || !this.motore.ctx || this.motore.muted) return;
    if (this.motore.ctx.state !== 'running') return;
    const now = this.motore.ctx.currentTime;
    if (this.nextStepTime < now - 0.05) {
      this.nextStepTime = now + 0.02;
    }
    const lookahead = 0.12;
    while (this.nextStepTime < now + lookahead) {
      this._scheduleStep(this.nextStepTime);
      const trackId =
        this.mode === 'home' ? 'home' : this.mode === 'chest' ? 'chest_opening' : this.biomeId;
      const track = TRACKS[trackId] || TRACKS.balconies;
      const slowMult = this.slowmo ? 0.78 : 1.0;
      const bpm = track.bpm * this.tempoScale * slowMult;
      const stepDur = 60 / bpm / 4; // sedicesimi
      this.nextStepTime += stepDur;
      this.step = (this.step + 1) % 16;
      if (this.step === 0) {
        this.bar = (this.bar + 1) % 8;
        this.activeLayer = this.layer; // cambio strato a tempo di battuta
        if (this.pendingBiomeId) {
          this.biomeId = this.pendingBiomeId;
          this.pendingBiomeId = null;
        }
        if (this.biomeFadeBars > 0) {
          this.biomeFadeBars -= 1;
        }
        if (this.bar === 0) {
          // Aggiorna accelerazione con la quota solo al cambio frase (max +15%)
          this.tempoScale = 1.0 + Math.min(0.15, (this.heightMeters / 300) * 0.15);
        }
      }
    }
  }

  _scheduleStep(t) {
    const ctx = this.motore.ctx;
    const dest = this.motore.musicFilter;
    if (!ctx || !dest) return;

    const trackId =
      this.mode === 'home' ? 'home' : this.mode === 'chest' ? 'chest_opening' : this.biomeId;
    const track = TRACKS[trackId] || TRACKS.balconies;
    const chordIdx = this.bar % track.chords.length;
    const chord = track.chords[chordIdx];

    // Forma A-A-B-A su 8 battute (battute 4-5 = B)
    const isSectionB = this.bar === 4 || this.bar === 5;
    const melody = isSectionB ? track.melB : track.melA;

    // Strato 1: Pad accordi all'inizio di ogni battuta + Basso ritmico
    if (this.step === 0) {
      const padVol = this.mode === 'home' ? 0.05 : 0.065;
      for (let i = 0; i < chord.length; i++) {
        synthTone(ctx, dest, t, {
          freq: chord[i],
          type: track.padWave,
          attack: 0.04,
          decay: 0.35,
          sustain: 0.5,
          hold: 0.6,
          release: 0.35,
          peak: padVol,
          filterFreq: 1400,
        });
      }
    }

    if (this.step % 4 === 0 || (this.activeLayer >= 2 && this.step % 4 === 2)) {
      const bassFreq = chord[0] * 0.5;
      synthTone(ctx, dest, t, {
        freq: bassFreq,
        type: 'triangle',
        attack: 0.005,
        decay: 0.1,
        sustain: 0.25,
        release: 0.08,
        peak: this.step % 4 === 0 ? 0.18 : 0.11,
        filterFreq: 650,
      });
    }

    // Strato 2: Batteria (cassa, rullante, charleston filtrato), disattivata in Home e al riparo nel Rifugio
    const playDrums = this.mode === 'playing' && this.activeLayer >= 2 && !this.alRiparo;
    if (playDrums && this.motore.noiseBuffer) {
      if (this.step === 0 || this.step === 8 || (this.activeLayer >= 3 && this.step === 10)) {
        // Cassa
        synthTone(ctx, dest, t, {
          freq: 115,
          endFreq: 44,
          type: 'sine',
          attack: 0.003,
          decay: 0.09,
          sustain: 0.05,
          release: 0.04,
          peak: 0.24,
        });
      }
      if (this.step === 4 || this.step === 12) {
        // Rullante da rumore filtrato
        synthNoise(ctx, dest, this.motore.noiseBuffer, t, {
          filterType: 'bandpass',
          freq: 1800,
          q: 1.1,
          attack: 0.003,
          decay: 0.08,
          sustain: 0.05,
          release: 0.05,
          peak: 0.15,
        });
      }
      if (this.step % 2 === 1 || this.activeLayer >= 3) {
        // Charleston morbido da rumore passa-alto
        synthNoise(ctx, dest, this.motore.noiseBuffer, t, {
          filterType: 'highpass',
          freq: 6200,
          q: 1.0,
          attack: 0.003,
          decay: 0.025,
          sustain: 0.02,
          release: 0.02,
          peak: this.step % 2 === 1 ? 0.07 : 0.04,
        });
      }
    }

    // Strato 3: Melodia principale (in Home a volume basso, in partita a strato 3 o metà battute a strato 2)
    const playMel =
      this.mode === 'home' ||
      this.mode === 'chest' ||
      (this.mode === 'playing' && (this.activeLayer >= 3 || (this.activeLayer === 2 && this.bar % 2 === 0)));
    const note = melody[this.step];
    if (playMel && note > 0) {
      // Piccola variazione deterministica sulla battuta B o passo 14
      const freq = this.bar === 7 && this.step === 14 ? note * 1.122 : note;
      synthTone(ctx, dest, t, {
        freq,
        type: track.wave,
        attack: 0.006,
        decay: 0.1,
        sustain: 0.25,
        release: 0.1,
        peak: this.mode === 'home' ? 0.07 : 0.12,
        filterFreq: track.wave === 'sawtooth' ? 2200 : 0,
      });
    }

    // Linea tesa quando ci sono pericoli attivi
    if (this.mode === 'playing' && this.tension && (this.step === 2 || this.step === 6 || this.step === 10 || this.step === 14)) {
      synthTone(ctx, dest, t, {
        freq: chord[2] * 1.5,
        type: 'sine',
        attack: 0.005,
        decay: 0.06,
        sustain: 0.05,
        release: 0.04,
        peak: 0.07,
      });
    }
  }
}
