// Motore Web Audio API: compressore master, bus separati, riverbero, ducking e cache OfflineAudioContext

import { createImpulseResponse, createNoiseBuffer } from './sintesi.js';

export class AudioMotore {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.sfxVolume = 0.8;
    this.musicVolume = 0.4;
    this.uiEnabled = true;

    this.compressor = null;
    this.sfxBus = null;
    this.uiBus = null;
    this.musicFilter = null;
    this.musicDuckGain = null;
    this.musicBus = null;
    this.reverbNode = null;
    this.reverbGain = null;
    this.noiseBuffer = null;

    this.bufferCache = new Map();
    this.renderingKeys = new Set();
    this._activeVoiceList = [];
    this._lastPlayMap = {};
    this._unlockBound = false;
    this._musicVolScale = 1.0;
    this._lastMuffled = null;
    this._lastTargetMusicVol = null;
    this._sharedNoiseData = null;
    this._pendingKeyQueue = [];
  }

  _getSharedNoiseData(sr = 44100) {
    if (!this._sharedNoiseData || this._sharedNoiseData.length !== sr) {
      const data = new Float32Array(sr);
      for (let i = 0; i < sr; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this._sharedNoiseData = data;
    }
    return this._sharedNoiseData;
  }

  _createNoiseFromShared(targetCtx, durationSec) {
    const sr = targetCtx.sampleRate || 44100;
    const len = Math.max(1, Math.floor(sr * durationSec));
    const buf = targetCtx.createBuffer(1, len, sr);
    const ch = buf.getChannelData(0);
    const shared = this._getSharedNoiseData(sr);
    for (let i = 0; i < len; i++) {
      ch[i] = shared[i % shared.length];
    }
    return buf;
  }

  bindFirstTouchUnlock(onUnlock) {
    if (this._unlockBound || typeof window === 'undefined') return;
    this._unlockBound = true;
    const cleanup = () => {
      window.removeEventListener('pointerup', unlock);
      window.removeEventListener('touchend', unlock);
      window.removeEventListener('click', unlock);
      window.removeEventListener('keydown', unlock);
    };
    const unlock = () => {
      const ctx = this.ensureContext();
      if (!ctx) return;
      const finish = () => {
        if (this.ctx && this.ctx.state === 'running') {
          cleanup();
          if (typeof onUnlock === 'function') onUnlock();
        }
      };
      if (ctx.state === 'running') {
        finish();
      } else if (ctx.state !== 'closed') {
        ctx.resume().then(finish).catch(() => {});
      }
    };
    window.addEventListener('pointerup', unlock, { passive: true });
    window.addEventListener('touchend', unlock, { passive: true });
    window.addEventListener('click', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-16, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(18, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(6, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.003, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.18, this.ctx.currentTime);
      this.compressor.connect(this.ctx.destination);

      // Bus Effetti
      this.sfxBus = this.ctx.createGain();
      this.sfxBus.gain.value = this.muted ? 0 : this.sfxVolume;
      this.sfxBus.connect(this.compressor);

      // Bus Interfaccia
      this.uiBus = this.ctx.createGain();
      this.uiBus.gain.value = this.muted || !this.uiEnabled ? 0 : this.sfxVolume * 0.45;
      this.uiBus.connect(this.compressor);

      // Bus Musica (filtro -> ducking -> volume -> compressore)
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 18000;
      this.musicFilter.Q.value = 0.8;

      this.musicDuckGain = this.ctx.createGain();
      this.musicDuckGain.gain.value = 1.0;

      this.musicBus = this.ctx.createGain();
      this.musicBus.gain.value = this.muted ? 0 : this.musicVolume * 0.35;

      this.musicFilter.connect(this.musicDuckGain);
      this.musicDuckGain.connect(this.musicBus);
      this.musicBus.connect(this.compressor);

      // Riverbero leggero condiviso (collegato al bus Effetti così segue volume/mute)
      this.reverbNode = this.ctx.createConvolver();
      this.reverbNode.buffer = createImpulseResponse(this.ctx, 0.85, 3.2);
      this.reverbGain = this.ctx.createGain();
      this.reverbGain.gain.value = 0.18;
      this.reverbNode.connect(this.reverbGain);
      this.reverbGain.connect(this.sfxBus);

      this.noiseBuffer = createNoiseBuffer(this.ctx, 1.5);
    }

    if (this.ctx.state !== 'running' && this.ctx.state !== 'closed' && !this.muted) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') {
      this.ctx.suspend().catch(() => {});
    }
  }

  resume() {
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed' && !this.muted) {
      this.ctx.resume().catch(() => {});
    }
  }

  setVolumes(sfxVol, musicVol) {
    this.sfxVolume = Math.max(0, Math.min(1, sfxVol));
    this.musicVolume = Math.max(0, Math.min(1, musicVol));
    const t = this.ctx?.currentTime || 0;
    if (this.sfxBus && this.ctx) {
      this.sfxBus.gain.setTargetAtTime(this.muted ? 0 : this.sfxVolume, t, 0.03);
    }
    if (this.uiBus && this.ctx) {
      this.uiBus.gain.setTargetAtTime(
        this.muted || !this.uiEnabled ? 0 : this.sfxVolume * 0.45,
        t,
        0.03
      );
    }
    if (this.musicBus && this.ctx) {
      const targetVol = this.muted ? 0 : this.musicVolume * 0.35 * this._musicVolScale;
      this._lastTargetMusicVol = targetVol;
      this.musicBus.gain.setTargetAtTime(targetVol, t, 0.05);
    }
  }

  setUiEnabled(enabled) {
    this.uiEnabled = Boolean(enabled);
    if (this.uiBus && this.ctx) {
      this.uiBus.gain.setTargetAtTime(
        this.muted || !this.uiEnabled ? 0 : this.sfxVolume * 0.45,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  setMuted(m) {
    this.muted = Boolean(m);
    this.setVolumes(this.sfxVolume, this.musicVolume);
  }

  duckMusic(duration = 0.3, ratio = 0.6) {
    if (!this.ctx || !this.musicDuckGain) return;
    const t = this.ctx.currentTime;
    this.musicDuckGain.gain.cancelScheduledValues(t);
    this.musicDuckGain.gain.setValueAtTime(this.musicDuckGain.gain.value, t);
    this.musicDuckGain.gain.linearRampToValueAtTime(ratio, t + 0.02);
    this.musicDuckGain.gain.linearRampToValueAtTime(1.0, t + duration);
  }

  setMusicMuffled(muffled, volScale = 1.0) {
    this._musicVolScale = volScale;
    if (!this.ctx || !this.musicFilter || !this.musicBus) return;
    const t = this.ctx.currentTime;
    if (this._lastMuffled !== muffled) {
      this._lastMuffled = muffled;
      this.musicFilter.frequency.setTargetAtTime(muffled ? 520 : 18000, t, 0.12);
    }
    const targetVol = this.muted ? 0 : this.musicVolume * 0.35 * volScale;
    if (this._lastTargetMusicVol === null || Math.abs(this._lastTargetMusicVol - targetVol) > 0.002) {
      this._lastTargetMusicVol = targetVol;
      this.musicBus.gain.setTargetAtTime(targetVol, t, 0.1);
    }
  }

  canPlayKey(key, minIntervalMs = 35, priority = 1) {
    if (this.muted) return false;
    const now = performance.now();
    if (now - (this._lastPlayMap[key] || 0) < minIntervalMs) return false;
    if (this._activeVoiceList.length >= 8) {
      // Cerca la voce più vecchia con priorità <= priority da sostituire
      let victimIdx = -1;
      for (let i = 0; i < this._activeVoiceList.length; i++) {
        if (this._activeVoiceList[i].priority <= priority) {
          victimIdx = i;
          break;
        }
      }
      if (victimIdx === -1) return false;
      const victim = this._activeVoiceList.splice(victimIdx, 1)[0];
      try {
        victim.src.onended = null;
        victim.src.stop();
      } catch {
        // già terminata
      }
      victim.cleanup();
    }
    this._lastPlayMap[key] = now;
    return true;
  }

  async prerenderBuffer(key, durationSec, renderFn) {
    if (this.bufferCache.has(key) || this.renderingKeys.has(key)) return;
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!OfflineCtx) return;
    this.renderingKeys.add(key);
    try {
      const sr = this.ctx?.sampleRate || 44100;
      const off = new OfflineCtx(1, Math.max(1, Math.ceil(sr * durationSec)), sr);
      const noiseBuf = this._createNoiseFromShared(off, Math.max(1.0, durationSec));
      renderFn(off, off.destination, noiseBuf);
      const rendered = await new Promise((resolve, reject) => {
        off.oncomplete = (ev) => resolve(ev.renderedBuffer);
        const maybePromise = off.startRendering();
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.then(resolve, reject);
        }
      });
      if (rendered) {
        this.bufferCache.set(key, rendered);
        // Riproduce eventuale suono accodato in attesa di pre-rendering
        for (let i = this._pendingKeyQueue.length - 1; i >= 0; i--) {
          if (this._pendingKeyQueue[i].key === key) {
            const item = this._pendingKeyQueue.splice(i, 1)[0];
            this.playBuffer(item.key, item.opts);
          }
        }
      }
    } catch {
      // Ignora errori OfflineAudioContext su browser limitati
    } finally {
      this.renderingKeys.delete(key);
    }
  }

  playBuffer(key, opts = {}) {
    const { gain = 0.8, rate = 1.0, pan = 0, bus = 'sfx', reverb = 0, dedupMs = 35, priority = 1 } = opts;
    if (bus === 'ui' && !this.uiEnabled) return false;
    if (bus !== 'ui' && this.sfxVolume <= 0.01) return false;
    if (!this.canPlayKey(key, dedupMs, priority)) return false;

    const ctx = this.ensureContext();
    if (!ctx) return false;
    const buf = this.bufferCache.get(key);
    if (!buf) {
      if (this._pendingKeyQueue.length < 4) {
        this._pendingKeyQueue.push({ key, opts });
      }
      return false;
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = Math.max(0.4, Math.min(2.5, rate));

    const g = ctx.createGain();
    g.gain.value = gain;

    let panner = null;
    let rg = null;
    const targetBus = bus === 'ui' ? this.uiBus : this.sfxBus;
    if (Math.abs(pan) > 0.02 && ctx.createStereoPanner) {
      panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      src.connect(g);
      g.connect(panner);
      panner.connect(targetBus);
      if (reverb > 0 && this.reverbNode) {
        rg = ctx.createGain();
        rg.gain.value = reverb * gain;
        panner.connect(rg);
        rg.connect(this.reverbNode);
      }
    } else {
      src.connect(g);
      g.connect(targetBus);
      if (reverb > 0 && this.reverbNode) {
        rg = ctx.createGain();
        rg.gain.value = reverb * gain;
        g.connect(rg);
        rg.connect(this.reverbNode);
      }
    }

    const cleanup = () => {
      try {
        src.disconnect();
        g.disconnect();
        if (panner) panner.disconnect();
        if (rg) rg.disconnect();
      } catch {
        // già scollegati
      }
    };
    const voice = { src, priority, cleanup };
    this._activeVoiceList.push(voice);
    src.onended = () => {
      const idx = this._activeVoiceList.indexOf(voice);
      if (idx !== -1) this._activeVoiceList.splice(idx, 1);
      cleanup();
    };
    src.start(ctx.currentTime);
    return true;
  }
}
