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
  quadraticCurveTo: noop,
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
const { PlatformManager, distanzaMassimaSalto } = await import('../src/game/platforms.js');
const { getBiomeForHeight } = await import('../src/game/biomes.js');
const { FACE_WIDTH, shortestSDiff, wrapS } = await import('../src/game/towerMath.js');

const { saveManager } = await import('../src/game/save.js');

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
let saltiOltrePortata = 0;
let dentroVolumeRifugio = 0;
let rifugiTroppoVicini = 0;
let uscitaRifugioIrraggiungibile = 0;

function checkMainJumps(plats) {
  const main = plats
    .filter((p) => p.isMainPath && !p.broken)
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < main.length; i++) {
    const prev = main[i - 1];
    const curr = main[i];
    const ds = Math.abs(shortestSDiff(prev.s, curr.s));
    const maxD = distanzaMassimaSalto(prev.s, curr.s, prev.isCorner, curr.isCorner);
    if (ds > maxD + 1e-6) {
      saltiOltrePortata++;
    }
  }

  const rifugi = plats.filter((p) => p.isRest && !p.broken).sort((a, b) => a.y - b.y);
  for (let i = 1; i < rifugi.length; i++) {
    if (rifugi[i].y - rifugi[i - 1].y < 12 - 1e-6) {
      rifugiTroppoVicini++;
    }
  }
  for (const r of rifugi) {
    const nextMain = plats.find((p) => p.isMainPath && !p.broken && p.y > r.y + 0.1);
    if (!nextMain) continue;
    const biome = getBiomeForHeight(r.y);
    const gravBoost = biome.gravityScale < 1 ? 1 / Math.sqrt(biome.gravityScale) : 1;
    const dy = nextMain.y - r.y;
    const ds = Math.abs(shortestSDiff(r.s, nextMain.s));
    const maxD = distanzaMassimaSalto(r.s, nextMain.s, r.isCorner, nextMain.isCorner);
    if (dy > 2.95 * gravBoost || ds > maxD + 1e-6) {
      uscitaRifugioIrraggiungibile++;
    }
  }
}

function checkPlats(plats) {
  totalPlats += plats.length;
  for (let i = 0; i < plats.length; i++) {
    const p = plats[i];
    if (i > 0 && p.y < plats[i - 1].y) {
      nonOrdinate++;
    }

    const pS = p.type === 'moving' ? p.baseS : p.s;
    const pR = p.type === 'moving' ? p.range : 0;
    if (!p.isRest && !p.broken && pm.volumeRifugioOccupato(pS, p.y, p.halfWidth, pR)) {
      dentroVolumeRifugio++;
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

function simulateRockets(seed) {
  for (let r = 0; r < 50; r++) {
    const apice = 15 + ((r * 11.3 + seed * 0.7) % (ALTEZZA_MAX - 30));
    const pS = wrapS((r * 4.7 + seed * 1.3) % 24);
    let best = null;
    let bestDist = Infinity;
    for (const pl of pm.platforms) {
      if (!pl.isMainPath || pl.broken) continue;
      const top = pl.y + pl.topOffset;
      if (top >= apice - 3.5 && top <= apice - 0.8) {
        const d = Math.abs(shortestSDiff(pS, pl.s));
        if (d < bestDist) {
          bestDist = d;
          best = pl;
        }
      }
    }
    if (!best) {
      const padW = 3.5;
      const padHalf = padW * 0.5;
      const padS = pm.clampInsideFace(pS, padHalf);
      let padY = apice - 1.8;
      let ok = false;
      for (let t = 0; t < 4; t++) {
        if (pm.spazioLibero(padS, padY, padHalf)) {
          ok = true;
          break;
        }
        padY -= 0.4;
      }
      if (ok) {
        best = pm.spawnPlatform({ s: padS, y: padY, width: padW, type: 'balcony', isMainPath: true });
        const nextMain = pm.platforms.find((pl) => pl !== best && pl.isMainPath && !pl.broken && pl.y > best.y + 0.2);
        if (nextMain) {
          const ds = shortestSDiff(best.s, nextMain.s);
          const dy = nextMain.y - best.y;
          const maxDs = distanzaMassimaSalto(best.s, nextMain.s, best.isCorner, nextMain.isCorner);
          if (Math.abs(ds) > maxDs || dy > 2.9) {
            const bridgeS = pm.clampInsideFace(wrapS(best.s + ds * 0.5), 1.2);
            const bridgeY = best.y + dy * 0.5;
            if (pm.spazioLibero(bridgeS, bridgeY, 1.2)) {
              pm.spawnPlatform({ s: bridgeS, y: bridgeY, width: 2.4, type: 'balcony', isMainPath: true });
            }
          }
        }
      }
    }
    if (best) pm.convertToLandingPad(best);
  }
}

for (let seed = 1; seed <= NUM_TORRI; seed++) {
  saveManager.data.settings.jumpAssist = false;
  pm.reset(0, seed * 2654435761, false);
  pm.ensureGeneratedUpTo(ALTEZZA_MAX, getBiomeForHeight);
  checkMainJumps(pm.platforms);
  simulateRockets(seed);
  checkPlats(pm.platforms);

  if (seed <= 50) {
    saveManager.data.settings.jumpAssist = true;
    pm.reset(0, (seed + 1000) * 2654435761, false);
    pm.ensureGeneratedUpTo(ALTEZZA_MAX, getBiomeForHeight);
    checkMainJumps(pm.platforms);
    checkPlats(pm.platforms);

    saveManager.data.settings.jumpAssist = false;
    pm.reset(0, (seed + 2000) * 2654435761, true);
    pm.ensureGeneratedUpTo(ALTEZZA_MAX, getBiomeForHeight);
    checkMainJumps(pm.platforms);
    checkPlats(pm.platforms);
  }
}

let primoSaltoIrraggiungibile = 0;
let cpTorri = 0;
for (let cpY = 50; cpY <= 550; cpY += 50) {
  for (let k = 0; k < 5; k++) {
    cpTorri++;
    const cpS = wrapS(k * 5.1 + cpY * 0.13);
    pm.reset(cpY, (cpY * 97 + k * 31) * 2654435761, false, { s: cpS, isRest: true });
    pm.ensureGeneratedUpTo(cpY + 50, getBiomeForHeight);
    checkMainJumps(pm.platforms);
    checkPlats(pm.platforms);
    const biome = getBiomeForHeight(cpY);
    const gravBoost = biome.gravityScale < 1 ? 1 / Math.sqrt(biome.gravityScale) : 1;
    const nextP = pm.platforms.find((p) => !p.broken && p.y > cpY + 0.5);
    if (!nextP || nextP.y - cpY > 2.95 * gravBoost) {
      primoSaltoIrraggiungibile++;
    }
  }
}

console.log(`Torri verificate: ${NUM_TORRI} normali (+50 jumpAssist, +50 principiante, +${cpTorri} da checkpoint 50..550m, +${NUM_TORRI * 50} razzi), piattaforme totali: ${totalPlats}`);
console.log(`- Mobile che attraversa un'altra (|Δy| < 0.5): ${mobileAttraversa}`);
console.log(`- Ferma fuori spigolo: ${fuoriSpigolo} (di cui riposo/rifugio: ${fuoriSpigoloRest})`);
console.log(`- Due ferme sovrapposte (|Δy| < 0.5): ${fermeSovrapposte}`);
console.log(`- Impilate troppo vicine (0.5 <= |Δy| < 1.6): ${impilateVicine}`);
console.log(`- Elenco non ordinato per quota: ${nonOrdinate}`);
console.log(`- Primo salto da checkpoint irraggiungibile: ${primoSaltoIrraggiungibile}`);
console.log(`- Salti oltre la portata: ${saltiOltrePortata}`);
console.log(`- Piattaforme dentro il volume di un Rifugio: ${dentroVolumeRifugio}`);
console.log(`- Coppie di Rifugi a meno di 12 m: ${rifugiTroppoVicini}`);
console.log(`- Uscita dal Rifugio irraggiungibile: ${uscitaRifugioIrraggiungibile}`);
