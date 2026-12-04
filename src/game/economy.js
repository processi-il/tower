import { saveManager } from './save.js';
import { traccia } from './telemetria.js';

export const UPGRADE_DEFS = [
  {
    id: 'magnet',
    name: 'Magnete potenziato',
    icon: '🧲',
    desc: '+2 s durata magnete per livello',
    maxLevel: 4,
    baseCost: 80,
    costStep: 70,
  },
  {
    id: 'heart',
    name: 'Cuore fortunato',
    icon: '❤️',
    desc: '+1 vita massima (liv. 1) e più cuori',
    maxLevel: 3,
    baseCost: 120,
    costStep: 110,
  },
  {
    id: 'coinBonus',
    name: 'Borsa d’oro',
    icon: '🪙',
    desc: '+10% monete bonus a fine partita',
    maxLevel: 5,
    baseCost: 75,
    costStep: 65,
  },
  {
    id: 'shield',
    name: 'Scudo rinforzato',
    icon: '🛡️',
    desc: '+3 s durata scudo per livello',
    maxLevel: 4,
    baseCost: 90,
    costStep: 80,
  },
];

export function getCoins() {
  return saveManager.data.economy.coins;
}

export function addCoins(amount) {
  const n = Math.max(0, Math.floor(amount));
  saveManager.data.economy.coins += n;
  saveManager.save();
  return saveManager.data.economy.coins;
}

export function spendCoins(amount) {
  const n = Math.max(0, Math.floor(amount));
  if (saveManager.data.economy.coins < n) return false;
  saveManager.data.economy.coins -= n;
  saveManager.save();
  return true;
}

export function getUpgradeLevel(id) {
  return saveManager.data.economy.upgrades[id] || 0;
}

export function getUpgradeCost(def) {
  const lvl = getUpgradeLevel(def.id);
  if (lvl >= def.maxLevel) return null;
  return def.baseCost + lvl * def.costStep;
}

export function buyUpgrade(id) {
  const def = UPGRADE_DEFS.find((u) => u.id === id);
  if (!def) return false;
  const cost = getUpgradeCost(def);
  if (cost === null) return false;
  if (!spendCoins(cost)) return false;
  saveManager.data.economy.upgrades[id] = getUpgradeLevel(id) + 1;
  saveManager.save();
  traccia('acquisto', { categoria: 'potenziamento', id, costo: cost });
  return true;
}

export function getMaxLives(mode = 'standard') {
  if (mode === 'suddendeath') return 1;
  if (mode === 'zen') return 99;
  return getUpgradeLevel('heart') >= 1 ? 4 : 3;
}

export function getMagnetDuration() {
  return 8 + getUpgradeLevel('magnet') * 2;
}

export function getShieldDuration() {
  return 14 + getUpgradeLevel('shield') * 3;
}

export function getCoinBonusMultiplier() {
  return 1 + getUpgradeLevel('coinBonus') * 0.1;
}
