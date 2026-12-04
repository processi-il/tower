// Verifica la generazione procedurale delle piattaforme su 200 torri fino a 600 m.
// Esegui con: node scripts/verifica-piattaforme.mjs

const noop = () => {};
const dummyCtx = {
  fillStyle: '',
  strokeStyle: '',
  lineWidth: 1,
  fillRect: noop,
  strokeRect: noop,
  clearRect: noop,
  beginPath: noop,
  closePath: noop,
  moveTo: noop,
  lineTo: noop,
  arc: noop,
  fill: noop,
  stroke: noop,
  save: noop,
  restore: noop,
  translate: noop,
  rotate: noop,
  scale: noop,
  createLinearGradient: () => ({ addColorStop: noop }),
  createRadialGradient: () => ({ addColorStop: noop }),
  getImageData: () => ({ data: new Uint8ClampedArray(4) }),
  putImageData: noop,
};

globalThis.document = {
  createElement: () => ({
    width: 64,
    height: 64,
    getContext: () => dummyCtx,
  }),
};

const memStorage = new Map();
globalThis.localStorage = {
  getItem: (k) => (memStorage.has(k) ? memStorage.get(k) : null),
  setItem: (k, v) => memStorage.set(k, String(v)),
  removeItem: (k) => memStorage.delete(k),
};

const THREE = await import('three');
const { PlatformManager } = await import('../src/game/platforms.js');
const { getBiomeForHeight } = await import('../src/game/biomes.js');
const { FACE_WIDTH, shortestSDiff, wrapS } = await import('../src/game/towerMath.js');

const NUM_TORRI = 200;
const ALTEZZA_MAX = 600;

const scene = new THREE.Scene();
const pm = new PlatformManager(scene);

let totalPlats = 0;
let mobileAttraversa = 0;
let fuoriSpigolo = 0;
let fuoriSpigoloRest = 0;
let fermeSovrapposte = 0;
let impilateVicine = 0;
let nonOrdinate = 0;

for (let seed = 1; seed <= NUM_TORRI; seed++) {
  pm.reset(0, seed * 2654435761, false);
  pm.ensureGeneratedUpTo(ALTEZZA_MAX, getBiomeForHeight);

  const plats = pm.platforms;
  totalPlats += plats.length;

  for (let i = 0; i < plats.length; i++) {
    const p = plats[i];
    if (i > 0 && p.y < plats[i - 1].y) {
      nonOrdinate++;
    }

    // 1. Piattaforma ferma fuori dallo spigolo della faccia
    if (!p.isCorner && p.type !== 'moving') {
      const local = wrapS(p.s) % FACE_WIDTH;
      if (local - p.halfWidth < 0.1 - 1e-6 || local + p.halfWidth > FACE_WIDTH - 0.1 + 1e-6) {
        fuoriSpigolo++;
        if (p.isRest) fuoriSpigoloRest++;
      }
    }

    for (let j = i + 1; j < plats.length; j++) {
      const q = plats[j];
      const dy = Math.abs(p.y - q.y);
      if (dy >= 1.6) continue;

      const sA = p.type === 'moving' ? p.baseS : p.s;
      const sB = q.type === 'moving' ? q.baseS : q.s;
      const rA = p.type === 'moving' ? p.range : 0;
      const rB = q.type === 'moving' ? q.range : 0;
      const minSep = p.halfWidth + rA + q.halfWidth + rB + 0.4;
      const distS = Math.abs(shortestSDiff(sA, sB));

      if (distS < minSep - 1e-6) {
        if (p.type === 'moving' || q.type === 'moving') {
          if (dy < 0.5) mobileAttraversa++;
          else impilateVicine++;
        } else if (dy < 0.5) {
          fermeSovrapposte++;
        } else {
          impilateVicine++;
        }
      }
    }
  }
}

console.log(`Torri generate: ${NUM_TORRI} (fino a ${ALTEZZA_MAX} m), piattaforme totali: ${totalPlats}`);
console.log(`- Mobile che attraversa un'altra (|Δy| < 0.5): ${mobileAttraversa}`);
console.log(`- Ferma fuori spigolo: ${fuoriSpigolo} (di cui riposo/rifugio: ${fuoriSpigoloRest})`);
console.log(`- Due ferme sovrapposte (|Δy| < 0.5): ${fermeSovrapposte}`);
console.log(`- Impilate troppo vicine (0.5 <= |Δy| < 1.6): ${impilateVicine}`);
console.log(`- Elenco non ordinato per quota: ${nonOrdinate}`);
