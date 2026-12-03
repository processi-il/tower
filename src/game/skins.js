import { saveManager } from './save.js';
import { spendCoins } from './economy.js';

export const SKINS = [
  {
    id: 'default',
    name: 'Scalatore',
    cost: 0,
    unlockText: 'Predefinita',
    colors: { jacket: 0xf8fafc, accent: 0xfacc15, pants: 0x1e293b, skin: 0xfed7aa, visor: 0x0f172a },
    acc: 'beanie',
  },
  {
    id: 'firefighter',
    name: 'Pompiere',
    cost: 100,
    unlockText: '100 monete',
    colors: { jacket: 0xdc2626, accent: 0xfde047, pants: 0x7f1d1d, skin: 0xfed7aa, visor: 0x0f172a },
    acc: 'beanie',
  },
  {
    id: 'ninja',
    name: 'Ninja',
    cost: 150,
    unlockText: '150 monete',
    colors: { jacket: 0x111827, accent: 0xef4444, pants: 0x030712, skin: 0xfed7aa, visor: 0x000000 },
    acc: 'visor',
  },
  {
    id: 'chef',
    name: 'Cuoco',
    cost: 180,
    unlockText: '180 monete',
    colors: { jacket: 0xffffff, accent: 0x38bdf8, pants: 0x334155, skin: 0xfed7aa, visor: 0x0f172a },
    acc: 'chef',
  },
  {
    id: 'diver',
    name: 'Subacqueo',
    cost: 220,
    unlockText: '220 monete',
    colors: { jacket: 0x0284c7, accent: 0xf97316, pants: 0x0f172a, skin: 0xfed7aa, visor: 0x7dd3fc },
    acc: 'visor',
  },
  {
    id: 'robot',
    name: 'Robot',
    cost: 260,
    unlockText: '260 monete',
    colors: { jacket: 0x94a3b8, accent: 0x22d3ee, pants: 0x475569, skin: 0xcbd5e1, visor: 0x06b6d4 },
    acc: 'visor',
  },
  {
    id: 'astronaut',
    name: 'Astronauta',
    cost: 320,
    unlockText: '320 monete',
    colors: { jacket: 0xf1f5f9, accent: 0xf97316, pants: 0xe2e8f0, skin: 0x94a3b8, visor: 0xf59e0b },
    acc: 'visor',
  },
  {
    id: 'ghost',
    name: 'Fantasma',
    cost: 350,
    unlockText: '350 monete',
    colors: { jacket: 0xe0f2fe, accent: 0x818cf8, pants: 0xc7d2fe, skin: 0xf8fafc, visor: 0x312e81 },
    acc: 'beanie',
  },
  {
    id: 'pilot',
    name: 'Pilota',
    cost: 400,
    unlockText: '400 monete',
    colors: { jacket: 0x78350f, accent: 0xfbbf24, pants: 0x451a03, skin: 0xfed7aa, visor: 0x38bdf8 },
    acc: 'visor',
  },
  {
    id: 'king',
    name: 'Re della Torre',
    cost: 600,
    unlockText: '600 monete',
    colors: { jacket: 0x7e22ce, accent: 0xfacc15, pants: 0x3b0764, skin: 0xfed7aa, visor: 0x0f172a },
    acc: 'crown',
  },
];

export const TRAILS = [
  { id: 'none', name: 'Nessuna', cost: 0 },
  { id: 'smoke', name: 'Fumo soffice', cost: 80 },
  { id: 'sparks', name: 'Scintille', cost: 140 },
  { id: 'neon', name: 'Scia Neon', cost: 200 },
  { id: 'rainbow', name: 'Arcobaleno', cost: 280 },
  { id: 'gold', name: 'Polvere d’oro', cost: 350 },
];

export const LANDINGS = [
  { id: 'dust', name: 'Polvere', cost: 0 },
  { id: 'ice', name: 'Cristalli', cost: 110 },
  { id: 'fire', name: 'Scintille fuoco', cost: 170 },
  { id: 'stars', name: 'Stelle', cost: 240 },
];

export function applySkinToRig(rig, skinId) {
  const skin = SKINS.find((s) => s.id === skinId) || SKINS[0];
  const m = rig.materials;
  if (!m) return;
  m.jacketMat.color.setHex(skin.colors.jacket);
  m.accentMat.color.setHex(skin.colors.accent);
  m.pantsMat.color.setHex(skin.colors.pants);
  m.skinMat.color.setHex(skin.colors.skin);
  m.visorMat.color.setHex(skin.colors.visor);

  if (rig.beanie) rig.beanie.visible = skin.acc === 'beanie' || skin.acc === 'visor';
  if (rig.crown) rig.crown.visible = skin.acc === 'crown';
  if (rig.chefHat) rig.chefHat.visible = skin.acc === 'chef';
  if (rig.visorBar) rig.visorBar.visible = skin.acc === 'visor';
}

export function isSkinUnlocked(id) {
  return saveManager.data.collection.unlockedSkins.includes(id);
}

export function equipOrBuySkin(id) {
  const skin = SKINS.find((s) => s.id === id);
  if (!skin) return false;
  const col = saveManager.data.collection;
  if (!col.unlockedSkins.includes(id)) {
    if (!spendCoins(skin.cost)) return false;
    col.unlockedSkins.push(id);
  }
  col.equippedSkin = id;
  saveManager.save();
  return true;
}

export function equipOrBuyTrail(id) {
  const tr = TRAILS.find((t) => t.id === id);
  if (!tr) return false;
  const col = saveManager.data.collection;
  if (!col.unlockedTrails.includes(id)) {
    if (!spendCoins(tr.cost)) return false;
    col.unlockedTrails.push(id);
  }
  col.equippedTrail = id;
  saveManager.save();
  return true;
}

export function equipOrBuyLanding(id) {
  const ld = LANDINGS.find((l) => l.id === id);
  if (!ld) return false;
  const col = saveManager.data.collection;
  if (!col.unlockedLandings.includes(id)) {
    if (!spendCoins(ld.cost)) return false;
    col.unlockedLandings.push(id);
  }
  col.equippedLanding = id;
  saveManager.save();
  return true;
}
