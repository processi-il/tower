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
  fillText: noop,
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
const { FACE_WIDTH, shortestSDiff, wrapS, JUMP_VEL, GRAVITY } = await import('../src/game/towerMath.js');

// Costanti di Game.js (non esportate): servono solo al controllo del margine di volo
const MOVE_SPEED = 7.2;
const AWNING_BOUNCE_VEL = 17.8;
const FAN_BOOST_VEL = 20.5;
const PLAYER_RADIUS = 0.36;
const MARGINE_VOLO_MIN = 1.5;

const { saveManager } = await import('../src/game/save.js');
const { CollectibleManager } = await import('../src/game/collectibles.js');

const NUM_TORRI = 200;
const ALTEZZA_MAX = 720; // oltre i 700 m le larghezze hanno finito di stringersi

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
let saltiTotali = 0;
let saltiMargineBasso = 0;
let saltiOltreApice = 0;
let margineMinimo = Infinity;
let margineMinimoDove = '';
let moneteTotali = 0;
let moneteDentro = 0;
let potenziamentiTotali = 0;
let potenziamentiDentro = 0;
const primaTendaY = [];
let tendaPrimiMetri = 0;
let senzaSpecialiPrimi40 = 0;
let torriStatistiche = 0;
let principianteFuoriFase = 0;
const larghezzaP4060 = [];
const primoPotenziamento = [];
const baulePrimo = [];
const bauleSecondo = [];

// Margine di volo di un salto sul percorso principale: tempo di discesa fino alla quota
// della piattaforma successiva con la gravità del bioma, distanza orizzontale percorribile a
// MOVE_SPEED, meno la distanza bordo-bordo (halfWidth di entrambe + raggio del giocatore).
function margineDiVolo(prev, curr) {
  const gs = getBiomeForHeight(Math.max(0, Math.floor(prev.y))).gravityScale;
  const g = Math.abs(GRAVITY) * gs;
  const sq = Math.sqrt(gs);
  let v = JUMP_VEL;
  if (prev.type === 'awning') v = AWNING_BOUNCE_VEL * sq;
  else if (prev.type === 'fan') v = FAN_BOOST_VEL * sq;
  const dy = curr.y + curr.topOffset - (prev.y + prev.topOffset);
  const apice = (v * v) / (2 * g);
  const disc = v * v - 2 * g * dy;
  if (disc < 0) return { margine: -Infinity, oltreApice: true, dy, apice };
  const t = (v + Math.sqrt(disc)) / g;
  const raggio = MOVE_SPEED * t;
  const sP = prev.type === 'moving' ? prev.baseS : prev.s;
  const sC = curr.type === 'moving' ? curr.baseS : curr.s;
  const ds = Math.abs(shortestSDiff(sP, sC));
  const necessario = Math.max(0, ds - prev.halfWidth - curr.halfWidth - 2 * PLAYER_RADIUS);
  return { margine: raggio - necessario, oltreApice: dy > 0.9 * apice, dy, apice };
}

function checkMargineVolo(plats) {
  const main = plats.filter((p) => p.isMainPath && !p.broken).sort((a, b) => a.y - b.y);
  for (let i = 1; i < main.length; i++) {
    const r = margineDiVolo(main[i - 1], main[i]);
    saltiTotali++;
    if (r.margine < margineMinimo) {
      margineMinimo = r.margine;
      margineMinimoDove = `${main[i - 1].type}->${main[i].type} a ${main[i].y.toFixed(1)} m`;
    }
    if (r.margine < MARGINE_VOLO_MIN) saltiMargineBasso++;
    if (r.oltreApice) { saltiOltreApice++; if (process.env.DBG) console.log("APICE", main[i-1].type, main[i-1].isRest, main[i].type, main[i].y.toFixed(1), r.dy.toFixed(2), r.apice.toFixed(2)); }
  }
}

function checkMainJumps(plats) {
  checkMargineVolo(plats);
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

// Monete e potenziamenti non devono stare dentro il volume di una piattaforma
// (entro halfWidth + 0,15 in s, tra il fondo e top + 0,35 in y).
function dentroUnaPiattaforma(plats, s, y) {
  for (let i = 0; i < plats.length; i++) {
    const p = plats[i];
    if (p.broken) continue;
    if (y < p.y - 0.15 || y > p.y + p.topOffset + 0.35) continue;
    const pS = p.type === 'moving' ? p.baseS : p.s;
    const pR = p.type === 'moving' ? p.range : 0;
    if (Math.abs(shortestSDiff(s, pS)) <= p.halfWidth + pR + 0.15) return true;
  }
  return false;
}

// Genera piattaforme e collezionabili passo passo (come in partita: 36 m davanti al giocatore)
function simulaCollezionabili(seed, principiante) {
  const sceneC = new THREE.Scene();
  const cm = new CollectibleManager(sceneC);
  const monete = [];
  const potenz = [];
  const spawnCoinOrig = cm.spawnCoin.bind(cm);
  cm.spawnCoin = (s, y) => {
    monete.push({ s: wrapS(s), y });
    spawnCoinOrig(s, y);
  };
  const spawnPowerOrig = cm.spawnPowerup.bind(cm);
  cm.spawnPowerup = (s, y, t, m) => {
    potenz.push({ s: wrapS(s), y, tipo: t });
    spawnPowerOrig(s, y, t, m);
  };
  saveManager.data.settings.jumpAssist = false;
  pm.reset(0, seed * 2654435761, principiante);
  cm.reset(0, seed * 2654435761, null);
  for (let py = 0; py <= ALTEZZA_MAX; py += 1.5) {
    pm.ensureGeneratedUpTo(py + 36, getBiomeForHeight);
    cm.ensureGeneratedUpTo(py + 36, pm.platforms, 'standard', false, 3);
    for (const c of cm.coins) c.active = false; // il pool non si riempie: qui non si raccoglie nulla
  }
  for (const m of monete) {
    moneteTotali++;
    if (dentroUnaPiattaforma(pm.platforms, m.s, m.y)) moneteDentro++;
  }
  if (!principiante) {
    if (potenz.length) primoPotenziamento.push(potenz[0]);
    for (const b of cm.bauliTorre) {
      if (b.fatto) (b.y < 120 ? baulePrimo : bauleSecondo).push(b.y);
    }
  }
  for (const m of potenz) {
    potenziamentiTotali++;
    if (dentroUnaPiattaforma(pm.platforms, m.s, m.y)) potenziamentiDentro++;
  }
  if (principiante) {
    for (const p of pm.platforms) {
      if (p.isStarter || p.isRest || !p.isMainPath) continue;
      if (p.y < 40 && p.type !== 'balcony' && !p.tendaIniziale) principianteFuoriFase++;
      if (p.y >= 40 && p.y < 60) {
        if (p.type !== 'balcony' && p.type !== 'awning') principianteFuoriFase++;
        larghezzaP4060.push(p.width);
      }
    }
  }
  // Statistiche dei primi metri (solo torri normali)
  if (!principiante) {
    torriStatistiche++;
    const tenda = pm.platforms.find((p) => p.type === 'awning' && p.isMainPath);
    if (tenda) primaTendaY.push(tenda.y);
    const special = pm.platforms.some((p) => p.y < 40 && !p.isStarter && !p.isRest && p.type !== 'balcony');
    if (!special) senzaSpecialiPrimi40++;
    if (tenda && tenda.y < 40) tendaPrimiMetri++;
    else if (process.env.DBG) console.log("NOTENDA", seed, tenda ? tenda.y.toFixed(1) : "-", pm.platforms.filter((p) => p.y > 11 && p.y < 24).map((p) => p.type + "@" + p.y.toFixed(1) + (p.tendaIniziale ? "*" : "")).join(" "));
  }
}

for (let seed = 1; seed <= NUM_TORRI; seed++) simulaCollezionabili(seed, false);
for (let seed = 1; seed <= 50; seed++) simulaCollezionabili(seed + 3000, true);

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
console.log(`- Salti con margine di volo < ${MARGINE_VOLO_MIN} m: ${saltiMargineBasso} su ${saltiTotali} (minimo ${margineMinimo.toFixed(2)} m: ${margineMinimoDove})`);
console.log(`- Salti con dy oltre il 90% dell'apice: ${saltiOltreApice}`);
console.log(`- Monete dentro una piattaforma: ${moneteDentro} su ${moneteTotali}`);
console.log(`- Potenziamenti dentro una piattaforma: ${potenziamentiDentro} su ${potenziamentiTotali}`);
const mediana = (a) => (a.length ? [...a].sort((x, y) => x - y)[a.length >> 1] : NaN);
console.log(`  (info, ${torriStatistiche} torri normali) prima tenda sul percorso: mediana ${mediana(primaTendaY).toFixed(1)} m, minima ${Math.min(...primaTendaY).toFixed(1)} m; torri con una tenda sotto i 40 m: ${tendaPrimiMetri}; torri senza piattaforme speciali sotto i 40 m: ${senzaSpecialiPrimi40}`);
console.log(`  (info) primo potenziamento: tra ${Math.min(...primoPotenziamento.map((m) => m.y)).toFixed(1)} e ${Math.max(...primoPotenziamento.map((m) => m.y)).toFixed(1)} m, scudi forzati: ${primoPotenziamento.filter((m) => m.tipo === 'shield').length}/${primoPotenziamento.length}; bauli rari sulla torre: ${baulePrimo.length} (44-109 m) + ${bauleSecondo.length} (150-300 m) su ${torriStatistiche} torri`);
console.log(`  (info, 50 torri principiante) piattaforme fuori fase (non balconi sotto i 40 m, non balconi/tende tra 40 e 60 m): ${principianteFuoriFase}; larghezze 40-60 m: da ${Math.min(...larghezzaP4060).toFixed(2)} a ${Math.max(...larghezzaP4060).toFixed(2)} m`);

const fallimenti = [
  mobileAttraversa, fuoriSpigolo, fermeSovrapposte, impilateVicine, nonOrdinate,
  primoSaltoIrraggiungibile, saltiOltrePortata, dentroVolumeRifugio, rifugiTroppoVicini,
  uscitaRifugioIrraggiungibile, principianteFuoriFase, saltiMargineBasso, saltiOltreApice, moneteDentro, potenziamentiDentro,
];
if (fallimenti.some((n) => n > 0)) {
  console.log('ESITO: FALLITA (almeno un contatore è diverso da 0)');
  process.exitCode = 1;
} else {
  console.log('ESITO: OK');
}
