import { saveManager } from './save.js';
import { spendCoins } from './economy.js';
import { traccia } from './telemetria.js';

export const SKINS = [
  {
    id: 'default',
    name: 'Scalatore',
    cost: 0,
    rarity: 'comune',
    source: 'entrambi',
    unlockText: 'Predefinita',
    colors: { jacket: 0xf8fafc, accent: 0xfacc15, pants: 0x1e293b, skin: 0xfed7aa, visor: 0x0f172a },
    acc: 'beanie',
  },
  {
    id: 'firefighter',
    name: 'Pompiere',
    cost: 100,
    rarity: 'comune',
    source: 'entrambi',
    unlockText: '100 monete',
    colors: { jacket: 0xdc2626, accent: 0xfde047, pants: 0x7f1d1d, skin: 0xfed7aa, visor: 0x0f172a },
    acc: 'beanie',
  },
  {
    id: 'ninja',
    name: 'Ninja',
    cost: 150,
    rarity: 'comune',
    source: 'entrambi',
    unlockText: '150 monete',
    colors: { jacket: 0x111827, accent: 0xef4444, pants: 0x030712, skin: 0xfed7aa, visor: 0x000000 },
    acc: 'visor',
  },
  {
    id: 'chef',
    name: 'Cuoco',
    cost: 180,
    rarity: 'comune',
    source: 'entrambi',
    unlockText: '180 monete',
    colors: { jacket: 0xffffff, accent: 0x38bdf8, pants: 0x334155, skin: 0xfed7aa, visor: 0x0f172a },
    acc: 'chef',
  },
  {
    id: 'diver',
    name: 'Subacqueo',
    cost: 220,
    rarity: 'raro',
    source: 'entrambi',
    unlockText: '220 monete',
    colors: { jacket: 0x0284c7, accent: 0xf97316, pants: 0x0f172a, skin: 0xfed7aa, visor: 0x7dd3fc },
    acc: 'visor',
  },
  {
    id: 'robot',
    name: 'Robot',
    cost: 260,
    rarity: 'raro',
    source: 'entrambi',
    unlockText: '260 monete',
    colors: { jacket: 0x94a3b8, accent: 0x22d3ee, pants: 0x475569, skin: 0xcbd5e1, visor: 0x06b6d4 },
    acc: 'visor',
  },
  {
    id: 'astronaut',
    name: 'Astronauta',
    cost: 320,
    rarity: 'epico',
    source: 'entrambi',
    unlockText: '320 monete',
    colors: { jacket: 0xf1f5f9, accent: 0xf97316, pants: 0xe2e8f0, skin: 0x94a3b8, visor: 0xf59e0b },
    acc: 'visor',
  },
  {
    id: 'ghost',
    name: 'Fantasma',
    cost: 350,
    rarity: 'epico',
    source: 'entrambi',
    unlockText: '350 monete',
    colors: { jacket: 0xe0f2fe, accent: 0x818cf8, pants: 0xc7d2fe, skin: 0xf8fafc, visor: 0x312e81 },
    acc: 'beanie',
  },
  {
    id: 'pilot',
    name: 'Pilota',
    cost: 400,
    rarity: 'epico',
    source: 'entrambi',
    unlockText: '400 monete',
    colors: { jacket: 0x78350f, accent: 0xfbbf24, pants: 0x451a03, skin: 0xfed7aa, visor: 0x38bdf8 },
    acc: 'visor',
  },
  {
    id: 'king',
    name: 'Re della Torre',
    cost: 600,
    rarity: 'leggendario',
    source: 'entrambi',
    unlockText: '600 monete',
    colors: { jacket: 0x7e22ce, accent: 0xfacc15, pants: 0x3b0764, skin: 0xfed7aa, visor: 0x0f172a },
    acc: 'crown',
  },
  // Skin esclusive dei bauli
  {
    id: 'explorer',
    name: 'Esploratore',
    cost: 0,
    rarity: 'raro',
    source: 'baule',
    unlockText: 'Si trova nei bauli Argento, Oro e Cristallo',
    colors: { jacket: 0xd97706, accent: 0x78350f, pants: 0x451a03, skin: 0xfed7aa, visor: 0x0f172a },
    acc: 'explorer',
  },
  {
    id: 'knight',
    name: 'Cavaliere',
    cost: 0,
    rarity: 'epico',
    source: 'baule',
    unlockText: 'Si trova nei bauli Oro e Cristallo',
    colors: { jacket: 0x94a3b8, accent: 0xb91c1c, pants: 0x475569, skin: 0xe2e8f0, visor: 0x0f172a },
    acc: 'knight',
  },
  {
    id: 'chimney',
    name: 'Spazzacamino',
    cost: 0,
    rarity: 'epico',
    source: 'baule',
    unlockText: 'Si trova nei bauli Oro e Cristallo',
    colors: { jacket: 0x1f2937, accent: 0xdc2626, pants: 0x111827, skin: 0xfed7aa, visor: 0x0f172a },
    acc: 'chimney',
  },
  {
    id: 'wizard',
    name: 'Mago della Torre',
    cost: 0,
    rarity: 'leggendario',
    source: 'baule',
    unlockText: 'Si trova nei bauli Oro e Cristallo',
    colors: { jacket: 0x5b21b6, accent: 0xfacc15, pants: 0x3b0764, skin: 0xfed7aa, visor: 0x7c3aed },
    acc: 'wizard',
  },
  {
    id: 'golem',
    name: 'Golem di Cristallo',
    cost: 0,
    rarity: 'leggendario',
    source: 'baule',
    unlockText: 'Si trova nei bauli Oro e Cristallo',
    colors: { jacket: 0x38bdf8, accent: 0x67e8f9, pants: 0x0284c7, skin: 0x7dd3fc, visor: 0xfef08a },
    acc: 'golem',
  },
];

export const TRAILS = [
  { id: 'none', name: 'Nessuna', cost: 0, rarity: 'comune', source: 'entrambi' },
  { id: 'smoke', name: 'Fumo soffice', cost: 80, rarity: 'comune', source: 'entrambi' },
  { id: 'sparks', name: 'Scintille', cost: 140, rarity: 'raro', source: 'entrambi' },
  { id: 'neon', name: 'Scia Neon', cost: 200, rarity: 'raro', source: 'entrambi' },
  { id: 'rainbow', name: 'Arcobaleno', cost: 280, rarity: 'epico', source: 'entrambi' },
  { id: 'gold', name: 'Polvere d’oro', cost: 450, rarity: 'leggendario', source: 'entrambi' },
];

export const LANDINGS = [
  { id: 'dust', name: 'Polvere', cost: 0, rarity: 'comune', source: 'entrambi' },
  { id: 'ice', name: 'Cristalli', cost: 110, rarity: 'raro', source: 'entrambi' },
  { id: 'fire', name: 'Scintille fuoco', cost: 170, rarity: 'epico', source: 'entrambi' },
  { id: 'stars', name: 'Stelle', cost: 450, rarity: 'leggendario', source: 'entrambi' },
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

  const isGolem = skin.acc === 'golem';
  for (const mat of [m.jacketMat, m.pantsMat, m.skinMat]) {
    mat.transparent = isGolem;
    mat.opacity = isGolem ? 0.82 : 1;
    mat.emissive.setHex(isGolem ? 0x0284c7 : 0x000000);
    mat.emissiveIntensity = isGolem ? 0.45 : 0;
  }

  if (rig.beanie) rig.beanie.visible = skin.acc === 'beanie' || skin.acc === 'visor';
  if (rig.crown) rig.crown.visible = skin.acc === 'crown';
  if (rig.chefHat) rig.chefHat.visible = skin.acc === 'chef';
  if (rig.visorBar) rig.visorBar.visible = skin.acc === 'visor' || skin.acc === 'knight';
  if (rig.explorerHat) rig.explorerHat.visible = skin.acc === 'explorer';
  if (rig.knightHelm) rig.knightHelm.visible = skin.acc === 'knight';
  if (rig.cape) rig.cape.visible = skin.acc === 'knight';
  if (rig.topHat) rig.topHat.visible = skin.acc === 'chimney';
  if (rig.scarf) rig.scarf.visible = skin.acc === 'chimney';
  if (rig.wizardHat) rig.wizardHat.visible = skin.acc === 'wizard';
}

export function isSkinUnlocked(id) {
  return saveManager.data.collection.unlockedSkins.includes(id);
}

export function equipOrBuySkin(id) {
  const skin = SKINS.find((s) => s.id === id);
  if (!skin) return false;
  const col = saveManager.data.collection;
  if (!col.unlockedSkins.includes(id)) {
    // Le skin esclusive dei bauli non si comprano (costo 0): si ottengono solo aprendo bauli
    if (skin.source === 'baule') return false;
    if (!spendCoins(skin.cost)) return false;
    col.unlockedSkins.push(id);
    traccia('acquisto', { categoria: 'skin', id, costo: skin.cost });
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
    traccia('acquisto', { categoria: 'scia', id, costo: tr.cost });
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
    traccia('acquisto', { categoria: 'effetto', id, costo: ld.cost });
  }
  col.equippedLanding = id;
  saveManager.save();
  return true;
}
