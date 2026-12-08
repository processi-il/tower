import { CHEST_TYPES, generateChestLoot } from '../src/game/chests.js';
import { SKINS, TRAILS, LANDINGS } from '../src/game/skins.js';

const N = 10000;
const TOTAL_ITEMS =
  SKINS.filter((s) => s.id !== 'default').length +
  TRAILS.filter((t) => t.id !== 'none').length +
  LANDINGS.filter((l) => l.id !== 'dust').length;

console.log(`=== Simulazione Bauli (${N} aperture per tipo, ${TOTAL_ITEMS} oggetti collezionabili) ===\n`);

for (const type of Object.keys(CHEST_TYPES)) {
  const rarCounts = { comune: 0, raro: 0, epico: 0, leggendario: 0 };
  let totalCoins = 0;
  let totalItems = 0;
  let pityTriggers = 0;
  let streak = 0;
  let sinceLegg = 0;

  for (let i = 0; i < N; i++) {
    const res = generateChestLoot({
      chestType: type,
      seed: (i + 1) * 7919 + type.length * 101,
      ownedSkins: ['default'],
      ownedTrails: ['none'],
      ownedLandings: ['dust'],
      chestsSinceNewItem: streak,
      sinceLegendary: sinceLegg,
    });
    totalCoins += res.totalCoins;
    if (res.pityTriggered) pityTriggers += 1;
    streak = res.nextChestsSinceNewItem;
    sinceLegg = res.nextSinceLegendary;
    for (const rw of res.rewards) {
      if (rw.kind === 'item') {
        totalItems += 1;
        rarCounts[rw.rarity] = (rarCounts[rw.rarity] || 0) + 1;
      }
    }
  }

  // Simula quante aperture servono per completare l'intera collezione (media su 100 profili)
  let sumChestsToComplete = 0;
  const RUNS = 100;
  for (let r = 0; r < RUNS; r++) {
    const ownedSkins = ['default'];
    const ownedTrails = ['none'];
    const ownedLandings = ['dust'];
    let sinceNew = 0;
    let sinceLeggRun = 0;
    let opened = 0;
    while (
      ownedSkins.length + ownedTrails.length + ownedLandings.length - 3 < TOTAL_ITEMS &&
      opened < 500
    ) {
      opened += 1;
      const res = generateChestLoot({
        chestType: type,
        seed: (r * 10007 + opened * 313) >>> 0,
        ownedSkins,
        ownedTrails,
        ownedLandings,
        chestsSinceNewItem: sinceNew,
        sinceLegendary: sinceLeggRun,
      });
      sinceNew = res.nextChestsSinceNewItem;
      sinceLeggRun = res.nextSinceLegendary;
      for (const rw of res.rewards) {
        if (rw.kind === 'item') {
          if (rw.category === 'skin' && !ownedSkins.includes(rw.id)) ownedSkins.push(rw.id);
          if (rw.category === 'trail' && !ownedTrails.includes(rw.id)) ownedTrails.push(rw.id);
          if (rw.category === 'landing' && !ownedLandings.includes(rw.id)) ownedLandings.push(rw.id);
        }
      }
    }
    sumChestsToComplete += opened;
  }

  const pct = (k) => (totalItems > 0 ? ((rarCounts[k] / totalItems) * 100).toFixed(1) : '0.0');
  console.log(`[${CHEST_TYPES[type].name}]`);
  console.log(`  Monete medie: ${(totalCoins / N).toFixed(1)}`);
  console.log(
    `  Rarità oggetti (${totalItems} estratti): Comune ${pct('comune')}% | Raro ${pct('raro')}% | Epico ${pct('epico')}% | Leggendario ${pct('leggendario')}%`
  );
  console.log(`  Garanzia attivata: ${pityTriggers} volte (${((pityTriggers / N) * 100).toFixed(2)}%)`);
  console.log(`  Bauli medi per completare la collezione: ${(sumChestsToComplete / RUNS).toFixed(1)}\n`);
}

// Frequenza dei leggendari con la garanzia (partendo da collezione vuota, 20 bauli Oro consecutivi)
{
  let since = 0;
  let leggendari = 0;
  const skins = ['default'];
  const trails = ['none'];
  const landings = ['dust'];
  let maxSenza = 0;
  let senza = 0;
  for (let i = 1; i <= 20; i++) {
    const res = generateChestLoot({
      chestType: 'oro',
      seed: i * 4099,
      ownedSkins: skins,
      ownedTrails: trails,
      ownedLandings: landings,
      sinceLegendary: since,
    });
    since = res.nextSinceLegendary;
    let ottenuto = false;
    for (const rw of res.rewards) {
      if (rw.kind !== 'item') continue;
      if (rw.rarity === 'leggendario') ottenuto = true;
      if (rw.category === 'skin') skins.push(rw.id);
      if (rw.category === 'trail') trails.push(rw.id);
      if (rw.category === 'landing') landings.push(rw.id);
    }
    if (ottenuto) { leggendari += 1; senza = 0; } else { senza += 1; maxSenza = Math.max(maxSenza, senza); }
  }
  console.log(`[Garanzia leggendaria] 20 Oro consecutivi: ${leggendari} leggendari, massimo ${maxSenza} Oro di fila senza leggendario (atteso <= 5)`);
}
