import { saveManager } from './save.js';
import { addCoins } from './economy.js';
import { awardChest, bauliPieni } from './chests.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTodayKey(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function dateToSeed(dateStr) {
  let h = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    h ^= dateStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getTimeUntilMidnightText() {
  const now = new Date();
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const diffMs = Math.max(0, midnight.getTime() - now.getTime());
  const totalMin = Math.floor(diffMs / 60000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return `${h} h ${m} m`;
}

// Missioni basate sui metri: l'obiettivo si adatta alla media del giocatore (vedi scalaObiettivoMetri)
const TIPI_A_METRI = new Set(['reach_m', 'no_hit']);

const MISSION_POOL = [
  { type: 'reach_m', label: (t) => `Raggiungi ${t} m in una partita`, targets: [60, 100, 140], reward: 40 },
  { type: 'perfect_total', label: (t) => `Fai ${t} atterraggi perfetti`, targets: [6, 12, 18], reward: 45 },
  { type: 'collect_coins', label: (t) => `Raccogli ${t} monete`, targets: [25, 45, 70], reward: 40 },
  { type: 'corner_kicks', label: (t) => `Usa ${t} calci da spigolo`, targets: [3, 6, 10], reward: 35 },
  { type: 'no_hit', label: (t) => `Arriva a ${t} m senza colpi`, targets: [40, 60, 90], reward: 50 },
  { type: 'play_games', label: (t) => `Completa ${t} partite`, targets: [3, 5], reward: 35 },
];

/**
 * Scala un obiettivo in metri in base alla media del giocatore (almeno 3 partite).
 * Gli obiettivi base (60/100/140 m...) corrispondono a una media di riferimento di 80 m.
 * Limiti: da 0,6x a 2x del base e comunque tra 30 e 400 m; arrotondato a 5 (a 10 sopra i 100 m).
 */
function scalaObiettivoMetri(base) {
  const st = saveManager.data.stats || {};
  const partite = st.gamesPlayed || 0;
  if (partite < 3) return base;
  const media = (st.totalMeters || 0) / partite;
  if (!(media > 0)) return base;
  const fattore = Math.min(2, Math.max(0.6, media / 80));
  let v = Math.min(400, Math.max(30, base * fattore));
  const passo = v >= 100 ? 10 : 5;
  v = Math.round(v / passo) * passo;
  return v;
}

// Ritira in automatico ciò che era completato e non ritirato prima di rigenerare le missioni
function ritiraAutomaticamente(mData) {
  let monete = 0;
  for (const m of mData.items || []) {
    if (!m.claimed && m.progress >= m.target) {
      m.claimed = true;
      mData.chestProgress = Math.min(3, (mData.chestProgress || 0) + 1);
      monete += m.reward || 0;
    }
  }
  if (monete > 0) addCoins(monete);

  let baule = null;
  // Se i bauli sono pieni awardChest lo converte in monete (a mezzanotte non si può chiedere nulla)
  if (mData.lastDate && (mData.chestProgress || 0) >= 3 && mData.chestClaimedDate !== mData.lastDate) {
    const streak = mData.streak || 1;
    const tipo = streak > 0 && streak % 7 === 0 ? 'oro' : 'argento';
    const res = awardChest(tipo);
    if (res) baule = tipo;
  }

  if (monete > 0 || baule) {
    const prec = mData.ultimoRitiroAutomatico;
    // Se l'avviso precedente non è stato ancora mostrato, somma i valori
    mData.ultimoRitiroAutomatico = {
      monete: monete + (prec?.monete || 0),
      baule: baule || prec?.baule || null,
    };
  }
}

/** Restituisce il riepilogo dell'ultimo ritiro automatico e lo azzera (per l'avviso in interfaccia). */
export function prendiRitiroAutomatico() {
  const mData = saveManager.data.missions;
  const r = mData.ultimoRitiroAutomatico || null;
  if (r) {
    mData.ultimoRitiroAutomatico = null;
    saveManager.save();
  }
  return r;
}

export function segnaMissioniViste() {
  saveManager.data.missions.seenDate = getTodayKey(0);
  saveManager.save();
}

export function ciSonoMissioniNuove() {
  return saveManager.data.missions.seenDate !== getTodayKey(0);
}

export function ensureDailyState() {
  const today = getTodayKey(0);
  const yesterday = getTodayKey(-1);
  const mData = saveManager.data.missions;
  const dc = saveManager.data.dailyChallenge;

  if (mData.lastDate !== today) {
    // Aggiorna streak senza azzerare di colpo per 1 giorno saltato
    if (mData.lastPlayDate && mData.lastPlayDate !== today && mData.lastPlayDate !== yesterday) {
      const prev = new Date(mData.lastPlayDate + 'T00:00:00');
      const curr = new Date(today + 'T00:00:00');
      const missedDays = Math.max(1, Math.round((curr - prev) / 86400000) - 1);
      mData.streak = Math.max(0, mData.streak - missedDays);
    }

    ritiraAutomaticamente(mData);

    const rng = mulberry32(dateToSeed('missions_' + today));
    const pool = MISSION_POOL.slice();
    const picked = [];
    for (let i = 0; i < 3 && pool.length > 0; i++) {
      const idx = Math.floor(rng() * pool.length);
      const tmpl = pool.splice(idx, 1)[0];
      const targetBase = tmpl.targets[Math.floor(rng() * tmpl.targets.length)];
      const target = TIPI_A_METRI.has(tmpl.type) ? scalaObiettivoMetri(targetBase) : targetBase;
      picked.push({
        id: `${today}_${tmpl.type}`,
        type: tmpl.type,
        title: tmpl.label(target),
        target,
        progress: 0,
        reward: tmpl.reward,
        claimed: false,
      });
    }
    mData.lastDate = today;
    mData.items = picked;
    mData.chestProgress = 0;
  }

  if (dc.lastDate !== today) {
    if (dc.lastDate === yesterday) {
      dc.bestMetersYesterday = dc.bestMetersToday;
      dc.bestScoreYesterday = dc.bestScoreToday;
    } else {
      dc.bestMetersYesterday = 0;
      dc.bestScoreYesterday = 0;
    }
    dc.lastDate = today;
    dc.officialPlayed = false;
    dc.bestMetersToday = 0;
    dc.bestScoreToday = 0;
  }

  saveManager.save();
}

export function getStreakRewardForDay(day) {
  const table = [20, 30, 40, 55, 70, 90, 120];
  const idx = day > 0 ? (day - 1) % 7 : 0;
  return table[idx];
}

export function markPlayedToday() {
  ensureDailyState();
  const today = getTodayKey(0);
  const mData = saveManager.data.missions;
  if (mData.lastPlayDate !== today) {
    mData.lastPlayDate = today;
    mData.streak = (mData.streak || 0) + 1;
    const bonus = getStreakRewardForDay(mData.streak);
    addCoins(bonus);
    saveManager.save();
    return { streakUpdated: true, streak: mData.streak, bonus };
  }
  return { streakUpdated: false, streak: mData.streak, bonus: 0 };
}

export function claimMission(id) {
  const mData = saveManager.data.missions;
  const item = mData.items.find((m) => m.id === id);
  if (!item || item.claimed || item.progress < item.target) return 0;
  item.claimed = true;
  mData.chestProgress = Math.min(3, (mData.chestProgress || 0) + 1);
  addCoins(item.reward);
  saveManager.save();
  return item.reward;
}

export function claimDailyChest() {
  const today = getTodayKey(0);
  const mData = saveManager.data.missions;
  if (mData.chestClaimedDate === today || (mData.chestProgress || 0) < 3) return null;
  // Con slot e coda pieni non si ritira (e non si marca nulla): il chiamante riceve un valore falso
  if (bauliPieni()) return null;
  mData.chestClaimedDate = today;
  const streak = mData.streak || 1;
  const chestType = streak > 0 && streak % 7 === 0 ? 'oro' : 'argento';
  const chestRes = awardChest(chestType);
  saveManager.save();
  return { chestType, chestRes };
}

export function hasUnclaimedMissions() {
  ensureDailyState();
  const today = getTodayKey(0);
  const mData = saveManager.data.missions;
  const anyMission = mData.items.some((m) => !m.claimed && m.progress >= m.target);
  const chestReady = mData.chestProgress >= 3 && mData.chestClaimedDate !== today;
  return anyMission || chestReady;
}

// --- Traguardi (Achievement) ---
export const ACHIEVEMENT_DEFS = [
  { id: 'total_m', title: 'Scalatore instancabile', desc: 'Metri totali saliti', stat: 'totalMeters', tiers: [200, 1000, 5000], rewards: [30, 80, 200] },
  { id: 'best_m', title: 'Verso le stelle', desc: 'Altezza massima in una partita', stat: 'bestMeters', tiers: [80, 180, 320], rewards: [40, 100, 220] },
  { id: 'games', title: 'Ancora una!', desc: 'Partite completate', stat: 'gamesPlayed', tiers: [5, 25, 100], rewards: [25, 70, 180] },
  { id: 'coins', title: 'Cacciatore d’oro', desc: 'Monete raccolte in totale', stat: 'totalCoins', tiers: [100, 500, 2000], rewards: [30, 80, 200] },
  { id: 'combo', title: 'Ritmo perfetto', desc: 'Combo massima raggiunta', stat: 'maxCombo', tiers: [5, 12, 25], rewards: [35, 90, 200] },
  { id: 'perfect', title: 'Precisione millimetrica', desc: 'Atterraggi perfetti totali', stat: 'perfectLandings', tiers: [15, 75, 250], rewards: [35, 90, 200] },
  { id: 'kicks', title: 'Acrobata degli spigoli', desc: 'Calci da spigolo eseguiti', stat: 'cornerKicks', tiers: [10, 50, 150], rewards: [30, 75, 180] },
  { id: 'nohit', title: 'Intoccabile', desc: 'Metri senza subire colpi', stat: 'noHitBestMeters', tiers: [50, 120, 220], rewards: [45, 110, 240] },
  { id: 'biomes', title: 'Esploratore della torre', desc: 'Biomi diversi visitati', stat: 'biomesCount', tiers: [3, 5, 7], rewards: [30, 80, 200] },
];

export function getAchievementProgress(def) {
  const st = saveManager.data.stats;
  let val = 0;
  if (def.stat === 'bestMeters') {
    val = Math.max(
      saveManager.data.best.normal?.meters || 0,
      saveManager.data.best.suddendeath?.meters || 0
    );
  } else if (def.stat === 'biomesCount') {
    val = (st.visitedBiomes || []).length;
  } else {
    val = st[def.stat] || 0;
  }
  const saved = saveManager.data.achievements[def.id] || { tier: 0 };
  return { val, tier: saved.tier };
}

export function nuovoProgressoMissione(m, run) {
  let next = m.progress;
  if (m.type === 'reach_m') next = Math.max(next, run.meters || 0);
  else if (m.type === 'perfect_total') next += run.perfectLandings || 0;
  else if (m.type === 'collect_coins') next += run.coins || 0;
  else if (m.type === 'corner_kicks') next += run.cornerKicks || 0;
  else if (m.type === 'no_hit') next = Math.max(next, run.noHitMeters || 0);
  else if (m.type === 'play_games') next += 1;
  return Math.min(m.target, next);
}

export function recordRunProgress(run) {
  ensureDailyState();
  if (run.isDebugRun || run.gameMode === 'zen') {
    return { completedMissions: [], unlockedAchievements: [] };
  }
  const st = saveManager.data.stats;
  st.gamesPlayed += 1;
  st.totalTimeSec += Math.round(run.durationSec || 0);
  st.totalMeters += run.meters;
  st.totalCoins += run.coins;
  st.maxCombo = Math.max(st.maxCombo, run.maxCombo || 0);
  st.perfectLandings += run.perfectLandings || 0;
  st.totalLandings += run.totalLandings || 0;
  st.cornerKicks += run.cornerKicks || 0;
  st.noHitBestMeters = Math.max(st.noHitBestMeters, run.noHitMeters || 0);

  if (Array.isArray(run.visitedBiomes)) {
    const set = new Set(st.visitedBiomes || []);
    for (const b of run.visitedBiomes) set.add(b);
    st.visitedBiomes = Array.from(set);
  }

  // Aggiorna missioni giornaliere
  const mData = saveManager.data.missions;
  const completedMissions = [];
  for (const m of mData.items) {
    if (m.progress >= m.target) continue;
    m.progress = nuovoProgressoMissione(m, run);
    if (m.progress >= m.target) completedMissions.push(m);
  }

  // Aggiorna traguardi (il livello oro dà un baule Oro)
  const unlockedAchievements = [];
  for (const def of ACHIEVEMENT_DEFS) {
    const { val, tier } = getAchievementProgress(def);
    let newTier = tier;
    while (newTier < 3 && val >= def.tiers[newTier]) {
      let chestRes = null;
      if (newTier === 2 && !run.isDebugRun) {
        chestRes = awardChest('oro');
      } else {
        addCoins(def.rewards[newTier]);
      }
      newTier += 1;
      unlockedAchievements.push({
        id: def.id,
        title: def.title,
        tier: newTier,
        reward: newTier === 3 ? 0 : def.rewards[newTier - 1],
        chestRes,
      });
    }
    saveManager.data.achievements[def.id] = { tier: newTier, progress: val };
  }

  saveManager.save();
  return { completedMissions, unlockedAchievements };
}
