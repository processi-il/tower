import { saveManager } from './save.js';
import { addCoins, spendCoins } from './economy.js';
import { SKINS, TRAILS, LANDINGS } from './skins.js';

// Bauli: si sbloccano coi metri saliti nelle partite (i metri in eccesso passano al baule successivo).
// Obiettivi di bilanciamento (B8):
// - Un giocatore che fa 3–5 partite al giorno (150–300 m totali) apre ~1 baule Legno/Argento al giorno
//   e ~1 baule Oro a settimana.
// - Il Cristallo arriva dal traguardo dei 300 m (una tantum) e, in modo regolare, ogni 4° baule Oro aperto.
// - Garanzia leggendaria: ogni baule Oro o Cristallo aperto senza leggendario incrementa `sinceLegendary`;
//   al 6° baule consecutivo senza leggendario ne esce uno non posseduto (se ne restano).
// - Garanzia anti-sfortuna: dopo 5 bauli senza oggetti nuovi, il successivo ne dà uno almeno Raro.
// - Le skin esclusive dei bauli restano ottenibili solo da qui (non si comprano con le monete).

export const RARITIES = ['comune', 'raro', 'epico', 'leggendario'];

export const RARITY_META = {
  comune: { label: 'Comune', color: '#6ee7b7', dupCoins: 40 },
  raro: { label: 'Raro', color: '#38bdf8', dupCoins: 100 },
  epico: { label: 'Epico', color: '#c084fc', dupCoins: 250 },
  leggendario: { label: 'Leggendario', color: '#facc15', dupCoins: 600 },
};

export const CHEST_TYPES = {
  legno: {
    id: 'legno',
    name: 'Baule di Legno',
    shortName: 'Legno',
    rarity: 'comune',
    meters: 60,
    taps: 1,
    totalRewards: 2,
    coinsRange: [30, 50],
    overflowCoins: 60,
    itemChance: 0.25,
    guaranteedMinRarity: null,
    rarityWeights: { comune: 0.85, raro: 0.15, epico: 0, leggendario: 0 },
    colorHex: 0xa16207,
    trimHex: 0x64748b,
    glowCss: '#f59e0b',
    probSummary: [
      { rarity: 'comune', pct: 21 },
      { rarity: 'raro', pct: 4 },
    ],
    desc: '2 premi: monete e 25% di probabilità di un oggetto.',
  },
  argento: {
    id: 'argento',
    name: 'Baule d’Argento',
    shortName: 'Argento',
    rarity: 'raro',
    meters: 150,
    taps: 2,
    totalRewards: 3,
    coinsRange: [80, 120],
    overflowCoins: 100,
    itemChance: 1.0,
    guaranteedMinRarity: 'comune',
    rarityWeights: { comune: 0.52, raro: 0.43, epico: 0.05, leggendario: 0 },
    colorHex: 0xcbd5e1,
    trimHex: 0x38bdf8,
    glowCss: '#38bdf8',
    probSummary: [
      { rarity: 'comune', pct: 52 },
      { rarity: 'raro', pct: 43 },
      { rarity: 'epico', pct: 5 },
    ],
    desc: '3 premi: monete e almeno 1 oggetto Comune o Raro.',
  },
  oro: {
    id: 'oro',
    name: 'Baule d’Oro',
    shortName: 'Oro',
    rarity: 'epico',
    meters: 350,
    taps: 3,
    totalRewards: 4,
    coinsRange: [200, 260],
    overflowCoins: 180,
    itemChance: 1.0,
    guaranteedMinRarity: 'raro',
    extraItemChance: 0.35,
    rarityWeights: { comune: 0, raro: 0.55, epico: 0.42, leggendario: 0.03 },
    colorHex: 0xfacc15,
    trimHex: 0xc084fc,
    glowCss: '#c084fc',
    probSummary: [
      { rarity: 'raro', pct: 55 },
      { rarity: 'epico', pct: 42 },
      { rarity: 'leggendario', pct: 3 },
    ],
    desc: '4 premi: monete e 1 oggetto Raro o Epico garantito.',
  },
  cristallo: {
    id: 'cristallo',
    name: 'Baule di Cristallo',
    shortName: 'Cristallo',
    rarity: 'leggendario',
    meters: 700,
    taps: 3,
    totalRewards: 5,
    coinsRange: [400, 500],
    overflowCoins: 300,
    itemChance: 1.0,
    guaranteedMinRarity: 'epico',
    extraItemChance: 0.65,
    rarityWeights: { comune: 0, raro: 0.25, epico: 0.6, leggendario: 0.15 },
    colorHex: 0x67e8f9,
    trimHex: 0xfacc15,
    glowCss: '#facc15',
    probSummary: [
      { rarity: 'raro', pct: 25 },
      { rarity: 'epico', pct: 60 },
      { rarity: 'leggendario', pct: 15 },
    ],
    desc: '5 premi: monete, 1 oggetto Epico garantito e 15% Leggendario.',
  },
};

export const HEIGHT_MILESTONES = [
  { meters: 50, type: 'legno' },
  { meters: 100, type: 'argento' },
  { meters: 150, type: 'oro' },
  { meters: 220, type: 'oro' },
  { meters: 300, type: 'cristallo' },
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getAllCollectibleItems() {
  const list = [];
  for (const s of SKINS) {
    if (s.id === 'default') continue;
    list.push({ category: 'skin', id: s.id, name: s.name, rarity: s.rarity || 'comune', source: s.source || 'entrambi' });
  }
  for (const t of TRAILS) {
    if (t.id === 'none') continue;
    list.push({ category: 'trail', id: t.id, name: t.name, rarity: t.rarity || 'comune', source: t.source || 'entrambi' });
  }
  for (const l of LANDINGS) {
    if (l.id === 'dust') continue;
    list.push({ category: 'landing', id: l.id, name: l.name, rarity: l.rarity || 'comune', source: l.source || 'entrambi' });
  }
  return list;
}

function pickRarity(weights, rng, minRarity = null) {
  const minIdx = minRarity ? RARITIES.indexOf(minRarity) : 0;
  let total = 0;
  for (let i = minIdx; i < RARITIES.length; i++) {
    total += weights[RARITIES[i]] || 0;
  }
  if (total <= 0) return RARITIES[Math.max(0, minIdx)];
  let roll = rng() * total;
  for (let i = minIdx; i < RARITIES.length; i++) {
    const r = RARITIES[i];
    roll -= weights[r] || 0;
    if (roll <= 0) return r;
  }
  return RARITIES[Math.max(0, minIdx)];
}

function haOggetto(item, ownedSets) {
  if (item.category === 'skin') return ownedSets.skins.has(item.id);
  if (item.category === 'trail') return ownedSets.trails.has(item.id);
  return ownedSets.landings.has(item.id);
}

// Cerca un oggetto non posseduto della rarità estratta; se è esaurita scende fino alla rarità minima,
// poi sale verso l'alto e solo alla fine scende sotto il minimo. Null = collezione davvero completa.
function pickUnownedItem(targetRarity, ownedSets, rng, allItems, minRarity = null) {
  const startIdx = RARITIES.indexOf(targetRarity);
  const minIdx = minRarity ? Math.max(0, RARITIES.indexOf(minRarity)) : 0;
  const ordine = [];
  for (let i = startIdx; i >= minIdx; i--) ordine.push(i);
  for (let i = startIdx + 1; i < RARITIES.length; i++) ordine.push(i);
  for (let i = minIdx - 1; i >= 0; i--) ordine.push(i);
  for (const idx of ordine) {
    const r = RARITIES[idx];
    const pool = allItems.filter((item) => item.rarity === r && !haOggetto(item, ownedSets));
    if (pool.length > 0) {
      const chosen = pool[Math.floor(rng() * pool.length)];
      if (chosen.category === 'skin') ownedSets.skins.add(chosen.id);
      else if (chosen.category === 'trail') ownedSets.trails.add(chosen.id);
      else ownedSets.landings.add(chosen.id);
      return chosen;
    }
  }
  return null;
}

/**
 * Generatore puro e deterministico (con seed) per il contenuto di un baule.
 * Utilizzato sia dal gioco che dallo script di simulazione.
 */
export function generateChestLoot({
  chestType,
  seed,
  ownedSkins = ['default'],
  ownedTrails = ['none'],
  ownedLandings = ['dust'],
  chestsSinceNewItem = 0,
  sinceLegendary = 0,
}) {
  const cfg = CHEST_TYPES[chestType] || CHEST_TYPES.legno;
  const rng = mulberry32(seed >>> 0);
  const allItems = getAllCollectibleItems();
  const ownedSets = {
    skins: new Set(ownedSkins),
    trails: new Set(ownedTrails),
    landings: new Set(ownedLandings),
  };

  const rewards = [];
  let newItemsCount = 0;
  let totalCoins = 0;
  let pityTriggered = false;
  let legendaryObtained = false;
  const haGaranziaLegg = chestType === 'oro' || chestType === 'cristallo';
  const leggRimasti = allItems.some((it) => it.rarity === 'leggendario' && !haOggetto(it, ownedSets));
  const forzaLegg = haGaranziaLegg && sinceLegendary >= 5 && leggRimasti;

  // 1. Mucchio di monete garantito
  const [minC, maxC] = cfg.coinsRange;
  const baseCoins = minC + Math.floor(rng() * (maxC - minC + 1));
  totalCoins += baseCoins;
  rewards.push({
    kind: 'coins',
    amount: baseCoins,
    label: `${baseCoins} monete`,
    rarity: cfg.rarity,
  });

  // 2. Garanzia anti-sfortuna: dopo 5 bauli consecutivi senza oggetti nuovi, il successivo ne dà uno almeno Raro
  const pityActive = chestsSinceNewItem >= 5;

  const tryAddItem = (minRar = null, forzaLeggendario = false) => {
    const targetRarity = forzaLeggendario ? 'leggendario' : pickRarity(cfg.rarityWeights, rng, minRar);
    const item = pickUnownedItem(targetRarity, ownedSets, rng, allItems, forzaLeggendario ? 'leggendario' : minRar);
    if (item) {
      newItemsCount += 1;
      if (item.rarity === 'leggendario') legendaryObtained = true;
      rewards.push({
        kind: 'item',
        category: item.category,
        id: item.id,
        name: item.name,
        rarity: item.rarity,
        isNew: true,
      });
      return true;
    }
    const dupCoins = RARITY_META[targetRarity]?.dupCoins || 40;
    totalCoins += dupCoins;
    const completa = allItems.every((it) => haOggetto(it, ownedSets));
    rewards.push({
      kind: 'coins',
      amount: dupCoins,
      label: `${dupCoins} monete (${completa ? 'collezione completa' : 'doppione convertito'})`,
      rarity: targetRarity,
      isDuplicateFallback: true,
    });
    return false;
  };

  // Primo tiro oggetto
  if (forzaLegg) {
    tryAddItem(null, true);
  } else if (pityActive) {
    pityTriggered = true;
    const minPity = cfg.guaranteedMinRarity === 'epico' ? 'epico' : 'raro';
    tryAddItem(minPity);
  } else if (rng() < cfg.itemChance) {
    tryAddItem(cfg.guaranteedMinRarity);
  }

  // Secondo tiro oggetto opzionale (Oro / Cristallo)
  if (cfg.extraItemChance && rewards.length < cfg.totalRewards && rng() < cfg.extraItemChance) {
    tryAddItem(null);
  }

  // Riempi gli slot premio rimanenti con potenziamenti temporanei o monete extra
  while (rewards.length < cfg.totalRewards) {
    if (rng() < 0.55) {
      const boostType = rng() < 0.5 ? 'shield' : 'magnet';
      rewards.push({
        kind: 'boost',
        boostType,
        name: boostType === 'shield' ? 'Scudo iniziale' : 'Magnete 18 s',
        rarity: 'comune',
      });
    } else {
      const extra = 15 + Math.floor(rng() * 21);
      totalCoins += extra;
      rewards.push({
        kind: 'coins',
        amount: extra,
        label: `${extra} monete`,
        rarity: 'comune',
      });
    }
  }

  return {
    chestType,
    rewards,
    totalCoins,
    newItemsCount,
    pityTriggered,
    nextChestsSinceNewItem: newItemsCount > 0 ? 0 : chestsSinceNewItem + 1,
    nextSinceLegendary: !haGaranziaLegg ? sinceLegendary : legendaryObtained ? 0 : sinceLegendary + 1,
  };
}

export function ensureChestState() {
  const d = saveManager.data;
  if (!d.chests) {
    d.chests = {
      slots: [null, null, null, null],
      queue: [],
      chestsSinceNewItem: 0,
      sinceLegendary: 0,
      milestonesClaimed: { normal: [] },
      opened: { legno: 0, argento: 0, oro: 0, cristallo: 0 },
      nextId: 1,
      pendingBoosts: { shield: 0, magnet: 0 },
    };
  }
  if (!Array.isArray(d.chests.slots) || d.chests.slots.length !== 4) {
    d.chests.slots = [null, null, null, null];
  }
  if (!Array.isArray(d.chests.queue)) d.chests.queue = [];
  if (typeof d.chests.sinceLegendary !== 'number') d.chests.sinceLegendary = 0;
  if (!d.chests.pendingBoosts) d.chests.pendingBoosts = { shield: 0, magnet: 0 };
  return d.chests;
}

export function isChestReady(slot) {
  if (!slot) return false;
  const cfg = CHEST_TYPES[slot.type];
  return cfg ? slot.unlockedMeters >= cfg.meters : false;
}

export function hasAnyReadyChest() {
  const ch = ensureChestState();
  return ch.slots.some((s) => isChestReady(s));
}

export function getUnlockingSlotIndex() {
  const ch = ensureChestState();
  return ch.slots.findIndex((s) => s && s.unlocking);
}

export function getInstantOpenCost(slot) {
  if (!slot) return 0;
  const cfg = CHEST_TYPES[slot.type];
  if (!cfg) return 0;
  const remaining = Math.max(0, cfg.meters - slot.unlockedMeters);
  if (remaining <= 0) return 0;
  // 1 moneta per metro mancante: non rende mai più delle monete che il baule stesso restituisce
  return Math.max(30, Math.ceil(remaining));
}

export function bauliPieni() {
  const ch = ensureChestState();
  return ch.slots.every((s) => s !== null) && ch.queue.length >= 4;
}

export function awardChest(type) {
  const cfg = CHEST_TYPES[type];
  if (!cfg) return null;
  const ch = ensureChestState();
  const chestObj = {
    id: ch.nextId++,
    type,
    unlockedMeters: 0,
    unlocking: false,
    obtainedAt: Date.now(),
  };

  const emptyIdx = ch.slots.findIndex((s) => s === null);
  if (emptyIdx !== -1) {
    ch.slots[emptyIdx] = chestObj;
    // Se nessuno slot è in sblocco, avvia automaticamente questo se è l'unico o lascia scegliere
    if (getUnlockingSlotIndex() === -1) {
      chestObj.unlocking = true;
    }
    saveManager.save();
    return { status: 'slot', slotIndex: emptyIdx, type, name: cfg.name };
  }

  if (ch.queue.length < 4) {
    ch.queue.push(chestObj);
    saveManager.save();
    return { status: 'queue', queueLen: ch.queue.length, type, name: cfg.name };
  }

  addCoins(cfg.overflowCoins);
  saveManager.save();
  return { status: 'converted', coins: cfg.overflowCoins, type, name: cfg.name };
}

export function startUnlockChest(slotIndex) {
  const ch = ensureChestState();
  const target = ch.slots[slotIndex];
  if (!target || isChestReady(target)) return false;
  for (let i = 0; i < 4; i++) {
    if (ch.slots[i]) ch.slots[i].unlocking = i === slotIndex;
  }
  saveManager.save();
  return true;
}

/**
 * Aggiunge metri allo sblocco. I metri in eccesso passano al primo baule successivo non pronto
 * (che viene messo in sblocco); se nessuno è in sblocco si avvia il primo non pronto.
 * Ritorna lo stato del primo baule toccato (compatibile con l'uso storico) più `slotCompletati`
 * (indici di tutti i bauli completati in questa chiamata), oppure null se non c'è nulla da sbloccare.
 */
export function addUnlockMeters(meters) {
  if (!meters || meters <= 0) return null;
  const ch = ensureChestState();
  let resto = Math.round(meters);
  if (resto <= 0) return null;
  let primo = null;
  const slotCompletati = [];

  for (let guardia = 0; resto > 0 && guardia < 12; guardia++) {
    let idx = getUnlockingSlotIndex();
    if (idx === -1) {
      idx = ch.slots.findIndex((s) => s && CHEST_TYPES[s.type] && !isChestReady(s));
      if (idx === -1) break;
      ch.slots[idx].unlocking = true;
    }
    const slot = ch.slots[idx];
    const cfg = CHEST_TYPES[slot.type];
    if (!cfg) {
      slot.unlocking = false;
      continue;
    }
    const prevMeters = slot.unlockedMeters;
    const servono = Math.max(0, cfg.meters - prevMeters);
    const usati = Math.min(servono, resto);
    slot.unlockedMeters = prevMeters + usati;
    resto -= usati;
    const justCompleted = prevMeters < cfg.meters && slot.unlockedMeters >= cfg.meters;
    if (slot.unlockedMeters >= cfg.meters) {
      slot.unlocking = false;
      if (justCompleted) slotCompletati.push(idx);
    }
    if (!primo) {
      primo = {
        slotIndex: idx,
        type: slot.type,
        prevMeters,
        newMeters: slot.unlockedMeters,
        targetMeters: cfg.meters,
        justCompleted,
      };
    }
  }

  if (!primo) return null;
  primo.slotCompletati = slotCompletati;
  saveManager.save();
  return primo;
}

export function checkAndAwardHeightMilestones(modeKey, maxMeters) {
  const ch = ensureChestState();
  if (modeKey !== 'normal') return [];
  if (!ch.milestonesClaimed.normal) ch.milestonesClaimed.normal = [];
  const claimed = ch.milestonesClaimed.normal;
  const awarded = [];

  for (const ms of HEIGHT_MILESTONES) {
    if (maxMeters >= ms.meters && !claimed.includes(ms.meters)) {
      claimed.push(ms.meters);
      const res = awardChest(ms.type);
      if (res) awarded.push({ ...res, milestoneMeters: ms.meters });
    }
  }
  if (awarded.length > 0) saveManager.save();
  return awarded;
}

export function openChestSlot(slotIndex, useCoins = false) {
  const ch = ensureChestState();
  const slot = ch.slots[slotIndex];
  if (!slot) return null;
  const cfg = CHEST_TYPES[slot.type];
  if (!cfg) return null;

  if (!isChestReady(slot)) {
    if (!useCoins) return null;
    const cost = getInstantOpenCost(slot);
    if (!spendCoins(cost)) return null;
  }

  const totalOpened = Object.values(ch.opened).reduce((a, b) => a + b, 0);
  const seed = ((slot.id * 2654435761) ^ (totalOpened * 2246822519) ^ 0x9e3779b9) >>> 0;
  const col = saveManager.data.collection;

  const loot = generateChestLoot({
    chestType: slot.type,
    seed,
    ownedSkins: col.unlockedSkins,
    ownedTrails: col.unlockedTrails,
    ownedLandings: col.unlockedLandings,
    chestsSinceNewItem: ch.chestsSinceNewItem || 0,
    sinceLegendary: ch.sinceLegendary || 0,
  });

  // Applica premi al salvataggio
  addCoins(loot.totalCoins);
  for (const rw of loot.rewards) {
    if (rw.kind === 'item') {
      if (rw.category === 'skin' && !col.unlockedSkins.includes(rw.id)) {
        col.unlockedSkins.push(rw.id);
      } else if (rw.category === 'trail' && !col.unlockedTrails.includes(rw.id)) {
        col.unlockedTrails.push(rw.id);
      } else if (rw.category === 'landing' && !col.unlockedLandings.includes(rw.id)) {
        col.unlockedLandings.push(rw.id);
      }
    } else if (rw.kind === 'boost') {
      ch.pendingBoosts[rw.boostType] = (ch.pendingBoosts[rw.boostType] || 0) + 1;
    }
  }

  ch.chestsSinceNewItem = loot.nextChestsSinceNewItem;
  ch.sinceLegendary = loot.nextSinceLegendary;
  ch.opened[slot.type] = (ch.opened[slot.type] || 0) + 1;
  saveManager.data.stats.chestsItemsFound =
    (saveManager.data.stats.chestsItemsFound || 0) + loot.newItemsCount;
  saveManager.data.stats.chestsCoinsEarned =
    (saveManager.data.stats.chestsCoinsEarned || 0) + loot.totalCoins;

  // Libera slot e sposta eventuale baule in coda
  ch.slots[slotIndex] = ch.queue.length > 0 ? ch.queue.shift() : null;
  if (getUnlockingSlotIndex() === -1) {
    const nextToUnlock = ch.slots.find((s) => s && !isChestReady(s));
    if (nextToUnlock) nextToUnlock.unlocking = true;
  }

  // Fonte regolare di Cristallo: ogni 4° baule Oro aperto. Il controllo avviene dopo aver liberato lo slot,
  // quindi di norma c'è posto; se i bauli fossero comunque pieni si salta (nessuna conversione in monete)
  // e si riprova ai multipli successivi di 4 Oro aperti.
  if (slot.type === 'oro' && ch.opened.oro % 4 === 0 && !bauliPieni()) {
    const premio = awardChest('cristallo');
    if (premio) loot.bonusChest = premio;
  }

  saveManager.save();
  return loot;
}
