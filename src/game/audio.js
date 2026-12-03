// Motore audio WebAudio: effetti sonori + musica procedurale adattiva

const BIOME_SCALES = {
  balconies: [261.63, 293.66, 329.63, 392.0, 440.0, 523.25], // Do maggiore pentatonica (solare)
  awnings: [293.66, 329.63, 349.23, 440.0, 493.88, 587.33], // Re dorico (vivace)
  industrial: [220.0, 261.63, 293.66, 329.63, 392.0, 440.0], // La minore (ritmato)
  neon: [246.94, 293.66, 369.99, 440.0, 493.88, 587.33], // Si minore synth
  stratosphere: [261.63, 311.13, 392.0, 466.16, 523.25, 622.25], // Do minore cosmico
  storm: [196.0, 233.08, 261.63, 293.66, 349.23, 392.0], // Sol minore teso
  volcano: [220.0, 233.08, 277.18, 329.63, 349.23, 440.0], // La frigio dominante
  garden: [329.63, 392.0, 440.0, 493.88, 587.33, 659.25], // Mi minore/solare leggero
};

const BIOME_PATTERNS = {
  balconies: [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 5, 4, 2, 1, 0],
  awnings: [0, 3, 2, 4, 1, 4, 3, 5, 0, 2, 4, 3, 5, 4, 2, 1],
  industrial: [0, 0, 3, 2, 0, 4, 3, 1, 0, 0, 5, 4, 2, 3, 1, 0],
  neon: [0, 2, 5, 3, 1, 4, 5, 2, 0, 3, 5, 4, 2, 5, 3, 1],
  stratosphere: [0, 4, 2, 5, 1, 4, 3, 5, 0, 3, 5, 2, 4, 5, 3, 1],
  storm: [0, 1, 3, 0, 2, 4, 3, 1, 0, 3, 5, 2, 4, 3, 1, 0],
  volcano: [0, 1, 2, 4, 0, 2, 3, 1, 0, 1, 4, 5, 3, 2, 1, 0],
  garden: [0, 2, 3, 5, 4, 2, 3, 1, 0, 2, 4, 5, 4, 3, 2, 1],
};

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.sfxVolume = 0.8;
    this.musicVolume = 0.5;

    this.sfxGain = null;
    this.musicGain = null;
    this.musicFilter = null;

    this.musicPlaying = false;
    this.musicBiome = 'balconies';
    this.musicHeight = 0;
    this.musicStep = 0;
    this.nextStepTime = 0;
    this.musicTimerId = null;

    this.activeVoices = 0;
    this._lastToneMap = {};
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended' && !this.muted) {
      this.ctx.resume().catch(() => {});
    }
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.ctx.destination);

      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 1100;
      this.musicFilter.Q.value = 1.2;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicVolume * 0.24;
      this.musicFilter.connect(this.musicGain);
      this.musicGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setVolumes(sfxVol, musicVol) {
    this.sfxVolume = Math.max(0, Math.min(1, sfxVol));
    this.musicVolume = Math.max(0, Math.min(1, musicVol));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume, this.ctx.currentTime, 0.03);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(
        this.muted ? 0 : this.musicVolume * 0.24,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  setMuted(m) {
    this.muted = Boolean(m);
    if (this.muted) {
      this.stopMusic();
    }
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume, this.ctx.currentTime, 0.02);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(
        this.muted ? 0 : this.musicVolume * 0.24,
        this.ctx.currentTime,
        0.03
      );
    }
  }

  playTone({ freq = 440, endFreq = null, duration = 0.12, type = 'sine', gain = 0.12 }) {
    if (this.muted || this.sfxVolume <= 0.01) return;
    if (this.activeVoices >= 8) return;
    const nowPerf = performance.now();
    const key = `${type}_${Math.round(freq)}`;
    if (this._lastToneMap[key] && nowPerf - this._lastToneMap[key] < 40) return;
    this._lastToneMap[key] = nowPerf;

    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return;

    this.activeVoices += 1;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    amp.gain.setValueAtTime(gain, now);
    amp.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };

    osc.connect(amp);
    amp.connect(this.sfxGain);

    osc.start(now);
    osc.stop(now + duration);
  }

  // --- Effetti sonori ---
  jump(isDouble = false) {
    this.playTone({
      freq: isDouble ? 420 : 300,
      endFreq: isDouble ? 760 : 540,
      duration: 0.13,
      type: 'triangle',
      gain: 0.12,
    });
  }

  wallKick() {
    this.playTone({ freq: 460, endFreq: 880, duration: 0.14, type: 'triangle', gain: 0.14 });
  }

  bounce() {
    this.playTone({ freq: 240, endFreq: 780, duration: 0.2, type: 'sine', gain: 0.16 });
  }

  fan() {
    this.playTone({ freq: 360, endFreq: 980, duration: 0.24, type: 'sawtooth', gain: 0.08 });
  }

  crack() {
    this.playTone({ freq: 180, endFreq: 90, duration: 0.12, type: 'square', gain: 0.08 });
  }

  land() {
    this.playTone({ freq: 140, endFreq: 55, duration: 0.08, type: 'sine', gain: 0.08 });
  }

  perfectNote(combo = 1) {
    const semitone = Math.min(15, Math.max(0, combo - 1));
    const freq = 440 * Math.pow(2, semitone / 12);
    this.playTone({ freq, endFreq: freq * 1.03, duration: 0.16, type: 'triangle', gain: 0.13 });
  }

  comboMilestone() {
    this.playTone({ freq: 587.33, endFreq: 880, duration: 0.14, type: 'triangle', gain: 0.13 });
    setTimeout(() => {
      this.playTone({ freq: 880, endFreq: 1174.66, duration: 0.22, type: 'triangle', gain: 0.13 });
    }, 80);
  }

  coin() {
    this.playTone({ freq: 987.77, endFreq: 1318.51, duration: 0.11, type: 'sine', gain: 0.11 });
  }

  powerup() {
    this.playTone({ freq: 440, endFreq: 659.25, duration: 0.1, type: 'triangle', gain: 0.13 });
    setTimeout(() => {
      this.playTone({ freq: 659.25, endFreq: 1046.5, duration: 0.18, type: 'triangle', gain: 0.13 });
    }, 75);
  }

  shieldBreak() {
    this.playTone({ freq: 520, endFreq: 180, duration: 0.22, type: 'sawtooth', gain: 0.12 });
  }

  hit() {
    this.playTone({ freq: 220, endFreq: 75, duration: 0.18, type: 'square', gain: 0.14 });
  }

  windWarn() {
    this.playTone({ freq: 380, endFreq: 520, duration: 0.14, type: 'sine', gain: 0.08 });
  }

  windGust() {
    this.playTone({ freq: 140, endFreq: 280, duration: 0.35, type: 'triangle', gain: 0.09 });
  }

  hazardWarn() {
    this.playTone({ freq: 740, endFreq: 520, duration: 0.12, type: 'triangle', gain: 0.09 });
  }

  zoneUp() {
    this.playTone({ freq: 523.25, endFreq: 659.25, duration: 0.14, type: 'triangle', gain: 0.12 });
    setTimeout(() => {
      this.playTone({ freq: 783.99, endFreq: 1046.5, duration: 0.22, type: 'triangle', gain: 0.12 });
    }, 90);
  }

  newRecord() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      setTimeout(() => {
        this.playTone({ freq: f, endFreq: f * 1.02, duration: 0.16, type: 'triangle', gain: 0.13 });
      }, idx * 75);
    });
  }

  gameOver() {
    this.playTone({ freq: 260, endFreq: 85, duration: 0.35, type: 'sawtooth', gain: 0.12 });
  }

  chestBounce() {
    this.playTone({ freq: 150, endFreq: 65, duration: 0.1, type: 'triangle', gain: 0.12 });
  }

  chestCharge(step = 1) {
    const base = 360 + step * 110;
    this.playTone({ freq: base, endFreq: base * 1.25, duration: 0.13, type: 'triangle', gain: 0.12 });
  }

  chestBurst() {
    this.playTone({ freq: 240, endFreq: 780, duration: 0.24, type: 'triangle', gain: 0.15 });
    setTimeout(() => {
      this.playTone({ freq: 523.25, endFreq: 1046.5, duration: 0.26, type: 'sine', gain: 0.14 });
    }, 65);
  }

  chestReveal(rarity = 'comune') {
    const map = {
      comune: [523.25],
      raro: [587.33, 783.99],
      epico: [659.25, 880, 1174.66],
      leggendario: [523.25, 659.25, 783.99, 1046.5, 1318.51],
    };
    const notes = map[rarity] || map.comune;
    notes.forEach((f, idx) => {
      setTimeout(() => {
        this.playTone({
          freq: f,
          endFreq: f * 1.02,
          duration: rarity === 'leggendario' ? 0.28 : 0.18,
          type: 'triangle',
          gain: 0.13,
        });
      }, idx * 70);
    });
  }

  // --- Musica procedurale adattiva (16 battute / step) ---
  setMusicState({ playing, biomeId, heightMeters }) {
    if (biomeId) this.musicBiome = biomeId;
    if (typeof heightMeters === 'number') this.musicHeight = Math.max(0, heightMeters);

    if (this.musicFilter && this.ctx) {
      // Il filtro si apre salendo da 900 Hz fino a 4200 Hz
      const cutoff = Math.min(4200, 900 + this.musicHeight * 12);
      this.musicFilter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.2);
    }

    if (playing && !this.muted && this.musicVolume > 0.01) {
      if (!this.musicPlaying) this.startMusic();
    } else if (!playing && this.musicPlaying) {
      this.stopMusic();
    }
  }

  startMusic() {
    if (this.musicPlaying || this.muted || this.musicVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.musicPlaying = true;
    this.musicStep = 0;
    this.nextStepTime = ctx.currentTime + 0.05;
    this.musicTimerId = setInterval(() => this._scheduleMusicSteps(), 45);
  }

  stopMusic() {
    this.musicPlaying = false;
    if (this.musicTimerId !== null) {
      clearInterval(this.musicTimerId);
      this.musicTimerId = null;
    }
  }

  _scheduleMusicSteps() {
    if (!this.musicPlaying || !this.ctx || this.muted || this.musicVolume <= 0.01) return;
    const lookAhead = 0.15;
    while (this.nextStepTime < this.ctx.currentTime + lookAhead) {
      this._playMusicStep(this.musicStep, this.nextStepTime);
      // Accelera di ~6% ogni 50 m (cap a +36%)
      const speedBoost = Math.min(0.36, Math.floor(this.musicHeight / 50) * 0.06);
      const bpm = 114 * (1 + speedBoost);
      const stepDur = 60 / bpm / 2; // ottavi
      this.nextStepTime += stepDur;
      this.musicStep = (this.musicStep + 1) % 16;
    }
  }

  _playMusicStep(step, time) {
    if (!this.ctx || !this.musicFilter) return;
    const scale = BIOME_SCALES[this.musicBiome] || BIOME_SCALES.balconies;
    const pattern = BIOME_PATTERNS[this.musicBiome] || BIOME_PATTERNS.balconies;
    const noteFreq = scale[pattern[step] % scale.length];

    // Arpeggio principale
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = this.musicBiome === 'neon' || this.musicBiome === 'stratosphere' ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(noteFreq, time);
    amp.gain.setValueAtTime(0.16, time);
    amp.gain.exponentialRampToValueAtTime(0.001, time + 0.16);
    osc.connect(amp);
    amp.connect(this.musicFilter);
    osc.start(time);
    osc.stop(time + 0.17);

    // Basso ogni 4 step
    if (step % 4 === 0) {
      const bassOsc = this.ctx.createOscillator();
      const bassAmp = this.ctx.createGain();
      bassOsc.type = 'sine';
      bassOsc.frequency.setValueAtTime(scale[0] * 0.5, time);
      bassAmp.gain.setValueAtTime(0.28, time);
      bassAmp.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
      bassOsc.connect(bassAmp);
      bassAmp.connect(this.musicFilter);
      bassOsc.start(time);
      bassOsc.stop(time + 0.3);
    }

    // Percussione leggera sui battiti dispari / pari
    if (step % 2 === 1) {
      const hatOsc = this.ctx.createOscillator();
      const hatAmp = this.ctx.createGain();
      hatOsc.type = 'square';
      hatOsc.frequency.setValueAtTime(step % 4 === 3 ? 1800 : 1200, time);
      hatAmp.gain.setValueAtTime(0.025, time);
      hatAmp.gain.exponentialRampToValueAtTime(0.001, time + 0.035);
      hatOsc.connect(hatAmp);
      hatAmp.connect(this.musicFilter);
      hatOsc.start(time);
      hatOsc.stop(time + 0.04);
    }
  }
}

export const sound = new SoundEngine();
