// Mattoni di sintesi Web Audio API (inviluppi con attacco >= 3 ms per evitare clic)

export function createNoiseBuffer(ctx, duration = 1.0) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    // Leggero filtro per un rumore più naturale
    last = (last + 0.08 * white) / 1.08;
    data[i] = white * 0.7 + last * 0.6;
  }
  return buf;
}

export function createImpulseResponse(ctx, duration = 0.85, decay = 3.2) {
  const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
  const buf = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const t = i / length;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay);
    }
  }
  return buf;
}

export function applyADSR(gainParam, t0, { attack = 0.005, decay = 0.08, sustain = 0.3, release = 0.08, peak = 0.25, hold = 0 }) {
  const att = Math.max(0.003, attack);
  const dec = Math.max(0.005, decay);
  const rel = Math.max(0.005, release);
  gainParam.setValueAtTime(0.0001, t0);
  gainParam.linearRampToValueAtTime(Math.max(0.0002, peak), t0 + att);
  gainParam.exponentialRampToValueAtTime(Math.max(0.0002, peak * Math.max(0.01, sustain)), t0 + att + dec);
  const relStart = t0 + att + dec + hold;
  gainParam.setValueAtTime(Math.max(0.0002, peak * Math.max(0.01, sustain)), relStart);
  gainParam.exponentialRampToValueAtTime(0.0001, relStart + rel);
  return relStart + rel;
}

export function synthTone(ctx, dest, t0, {
  freq = 440,
  endFreq = null,
  type = 'sine',
  attack = 0.004,
  decay = 0.08,
  sustain = 0.2,
  release = 0.08,
  hold = 0,
  peak = 0.22,
  filterFreq = 0,
  filterType = 'lowpass',
  filterQ = 1.0,
} = {}) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(20, freq), t0);
  const totalDur = Math.max(0.003, attack) + Math.max(0.005, decay) + hold + Math.max(0.005, release);
  if (endFreq && endFreq > 0) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + totalDur * 0.85);
  }

  const endTime = applyADSR(gain.gain, t0, { attack, decay, sustain, release, hold, peak });
  if (filterFreq > 0) {
    const flt = ctx.createBiquadFilter();
    flt.type = filterType;
    flt.frequency.setValueAtTime(filterFreq, t0);
    flt.Q.setValueAtTime(filterQ, t0);
    osc.connect(flt);
    flt.connect(gain);
  } else {
    osc.connect(gain);
  }
  gain.connect(dest);
  osc.start(t0);
  osc.stop(endTime + 0.02);
  return endTime;
}

export function synthFM(ctx, dest, t0, {
  carrierFreq = 440,
  modRatio = 2.0,
  modIndex = 120,
  carrierType = 'sine',
  modType = 'sine',
  attack = 0.004,
  decay = 0.14,
  sustain = 0.15,
  release = 0.16,
  hold = 0,
  peak = 0.22,
} = {}) {
  const car = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const modGain = ctx.createGain();
  const outGain = ctx.createGain();

  car.type = carrierType;
  mod.type = modType;
  car.frequency.setValueAtTime(Math.max(20, carrierFreq), t0);
  mod.frequency.setValueAtTime(Math.max(10, carrierFreq * modRatio), t0);

  modGain.gain.setValueAtTime(modIndex, t0);
  modGain.gain.exponentialRampToValueAtTime(Math.max(1, modIndex * 0.12), t0 + decay + release);

  const endTime = applyADSR(outGain.gain, t0, { attack, decay, sustain, release, hold, peak });
  mod.connect(modGain);
  modGain.connect(car.frequency);
  car.connect(outGain);
  outGain.connect(dest);

  mod.start(t0);
  car.start(t0);
  mod.stop(endTime + 0.02);
  car.stop(endTime + 0.02);
  return endTime;
}

export function synthNoise(ctx, dest, noiseBuf, t0, {
  filterType = 'bandpass',
  freq = 1200,
  endFreq = null,
  q = 1.2,
  attack = 0.004,
  decay = 0.08,
  sustain = 0.2,
  release = 0.08,
  hold = 0,
  peak = 0.2,
} = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;

  const flt = ctx.createBiquadFilter();
  flt.type = filterType;
  flt.frequency.setValueAtTime(Math.max(40, freq), t0);
  flt.Q.setValueAtTime(q, t0);

  const gain = ctx.createGain();
  const endTime = applyADSR(gain.gain, t0, { attack, decay, sustain, release, hold, peak });
  if (endFreq && endFreq > 0) {
    flt.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), endTime);
  }

  src.connect(flt);
  flt.connect(gain);
  gain.connect(dest);
  src.start(t0);
  src.stop(endTime + 0.02);
  return endTime;
}
