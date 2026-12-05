// Verifica la velocità 3D costante attorno allo spigolo (Parte B4).
// Esegui con: node scripts/verifica-spigolo.mjs

import {
  OFFSET_GIOCATORE,
  fattoreVelocitaSpigolo,
  getPerimeterTransformInto,
  wrapS,
} from '../src/game/towerMath.js';

console.log('Tabella d -> fattoreVelocitaSpigolo:');
for (const d of [0.0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.55, 0.6, 1.0]) {
  const f = fattoreVelocitaSpigolo(6.0 - d);
  console.log(`  d = ${d.toFixed(2)} m -> f = ${f.toFixed(4)}`);
}

const MOVE_SPEED = 7.2;
const DT = 1 / 120;
const WIN = 12; // 0.1 s

let s = 3.0;
const prevTr = {};
const currTr = {};
getPerimeterTransformInto(s, OFFSET_GIOCATORE, prevTr);

const stepSpeeds = [];
while (s < 9.0) {
  const f = fattoreVelocitaSpigolo(s);
  s = wrapS(s + MOVE_SPEED * f * DT);
  if (s < 3.0) break;
  getPerimeterTransformInto(s, OFFSET_GIOCATORE, currTr);
  const dist3d = Math.hypot(currTr.x - prevTr.x, currTr.z - prevTr.z);
  stepSpeeds.push(dist3d / DT);
  prevTr.x = currTr.x;
  prevTr.z = currTr.z;
}

let maxStep = 0;
let maxWin = 0;
for (let i = 0; i < stepSpeeds.length; i++) {
  if (stepSpeeds[i] > maxStep) maxStep = stepSpeeds[i];
  if (i >= WIN - 1) {
    let sum = 0;
    for (let k = i - WIN + 1; k <= i; k++) sum += stepSpeeds[k];
    const avg = sum / WIN;
    if (avg > maxWin) maxWin = avg;
  }
}

console.log(`\nSimulazione s = 3 -> 9 (dt = 1/120 s, ${stepSpeeds.length} passi):`);
console.log(`- Velocità 3D max singolo passo: ${maxStep.toFixed(2)} m/s`);
console.log(`- Velocità 3D media max su 0.1 s (12 passi): ${maxWin.toFixed(2)} m/s (limite <= 7.80 m/s)`);

if (maxWin > 7.8) {
  console.error('ERRORE: velocità media su 0.1 s oltre 7.8 m/s!');
  process.exitCode = 1;
}
