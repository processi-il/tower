import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  FACE_WIDTH,
  PERIMETER,
  TOWER_HALF,
  REFUGE_SIDE_MARGIN,
  RIFUGIO_SBALZO_TETTO,
  OFFSET_GIOCATORE,
  RIFUGIO_SOTTO,
  RIFUGIO_SOPRA,
  RIFUGIO_INIZIO_TETTO,
  RIFUGIO_MARGINE,
  altezzaRifugio,
  getPerimeterTransform,
  getPerimeterTransformInto,
  shortestSDiff,
  wrapS,
} from './towerMath.js';
import { getBiomeForHeight } from './biomes.js';
import {
  createBrickTexture,
  createStripeTexture,
  createFragileSlabTexture,
  createBlinkStripeTexture,
  createRefugeShieldTexture,
  createFasciaPerfettaTexture,
  createEmblemaRifugioTexture,
  createRadialGlowTexture,
} from './pixelTextures.js';
import { saveManager, isReducedFlashes, isReducedMotion, isColorblindMode } from './save.js';
import { sound } from './audio.js';
import { varianti } from './varianti.js';
import { raggioPerfetto } from './perfetto.js';

const AWNING_BIOME_PALETTES = {
  awnings: { stripeA: '#dc2626', stripeB: '#fef3c7', metal: 0x334155 },
  garden: { stripeA: '#65a30d', stripeB: '#fef3c7', metal: 0x365314 },
  stratosphere: { stripeA: '#38bdf8', stripeB: '#f8fafc', metal: 0x475569 },
};
// Quota locale della tela della tenda d'angolo (sommità = topOffset 0,14)
const CORNER_TELA_Y = 0.09;
function getAwningPalette(biomeId) {
  return AWNING_BIOME_PALETTES[biomeId] || AWNING_BIOME_PALETTES.awnings;
}
const FAN_BIOME_PALETTES = {
  industrial: {
    box: 0xeab308,
    roughness: 0.45,
    metalness: 0.25,
    detail: 0x1e293b,
    detailEmissive: 0x000000,
    detailEmissiveIntensity: 0,
    detailRoughness: 0.5,
    detailMetalness: 0.2,
  },
  neon: {
    box: 0x94a3b8,
    roughness: 0.35,
    metalness: 0.3,
    detail: 0x22d3ee,
    detailEmissive: 0x22d3ee,
    detailEmissiveIntensity: 0.85,
    detailRoughness: 0.2,
    detailMetalness: 0.1,
  },
  storm: {
    box: 0x334155,
    roughness: 0.45,
    metalness: 0.45,
    detail: 0x64748b,
    detailEmissive: 0x000000,
    detailEmissiveIntensity: 0,
    detailRoughness: 0.15,
    detailMetalness: 0.75,
  },
  volcano: {
    box: 0x27272a,
    roughness: 0.65,
    metalness: 0.4,
    detail: 0xf97316,
    detailEmissive: 0xf97316,
    detailEmissiveIntensity: 0.3,
    detailRoughness: 0.4,
    detailMetalness: 0.2,
  },
};
function getFanPalette(biomeId) {
  return FAN_BIOME_PALETTES[biomeId] || FAN_BIOME_PALETTES.industrial;
}
const FRAGILE_BIOME_PALETTES = {
  awnings: {
    fragCol1: 0x78716c,
    fragCol2: 0x57534e,
    emissive: 0x000000,
    emissiveIntensity: 0,
  },
  industrial: {
    fragCol1: 0xa8a29e,
    fragCol2: 0xdc2626,
    emissive: 0x000000,
    emissiveIntensity: 0,
  },
  volcano: {
    fragCol1: 0x292524,
    fragCol2: 0xf97316,
    emissive: 0xea580c,
    emissiveIntensity: 0.28,
  },
};
function getFragilePalette(biomeId) {
  return FRAGILE_BIOME_PALETTES[biomeId] || FRAGILE_BIOME_PALETTES.awnings;
}
const RISKY_TYPES = new Set(['fragile_awning', 'blink', 'moving']);

export function distanzaMassimaSalto(sDa, sA, daSpigolo = false, aSpigolo = false) {
  if (!varianti.spigoloCostante) {
    return aSpigolo ? 5.8 : 5.6;
  }
  if (daSpigolo || aSpigolo) {
    return 5.2;
  }
  const fDa = Math.floor(wrapS(sDa) / FACE_WIDTH);
  const fA = Math.floor(wrapS(sA) / FACE_WIDTH);
  return fDa === fA ? 5.6 : 4.4;
}

const REFUGE_THEMES = {
  balconies: {
    slab: 0xd97757,
    accent: 0xfbbf24,
    canopy: 0x16a34a,
    style: 'pergola',
  },
  awnings: {
    slab: 0xf5f5f4,
    accent: 0xfef08a,
    canopy: 0xef4444,
    style: 'awning',
  },
  industrial: {
    slab: 0xd97706,
    accent: 0xfacc15,
    canopy: 0xea580c,
    style: 'scaffold',
  },
  neon: {
    slab: 0x38bdf8,
    accent: 0xf0abfc,
    canopy: 0x0284c7,
    style: 'glass',
  },
  stratosphere: {
    slab: 0xa855f7,
    accent: 0xfde047,
    canopy: 0x7e22ce,
    style: 'dome',
  },
  storm: {
    slab: 0x3b82f6,
    accent: 0xfacc15,
    canopy: 0x1d4ed8,
    style: 'dome',
  },
  volcano: {
    slab: 0xb91c1c,
    accent: 0xfb923c,
    canopy: 0x7c2d12,
    style: 'arch',
  },
  garden: {
    slab: 0x65a30d,
    accent: 0xfde047,
    canopy: 0xec4899,
    style: 'pergola',
  },
};
const REFUGE_THEME_IDS = Object.keys(REFUGE_THEMES);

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

function pickWeightedType(weights, rng) {
  const entries = Object.entries(weights);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let r = rng() * total;
  for (const [type, w] of entries) {
    r -= w;
    if (r <= 0) return type;
  }
  return entries[0][0];
}

export class PlatformManager {
  constructor(scene) {
    this.scene = scene;
    this.platforms = [];
    if (this.bersaglioMesh) {
      this.bersaglioMesh.count = 0;
      this.bersaglioMesh.visible = false;
    }
    if (this.fanAirMesh) {
      this.fanAirMesh.count = 0;
      this.fanAirMesh.visible = false;
    }
    if (this.wallShadowMesh) {
      this.wallShadowMesh.count = 0;
      this.wallShadowMesh.visible = false;
    }
    this.highestY = 0;
    this.lastS = 3.0;
    this.lastIsCorner = false;
    this.ultimoRifugio = null;
    this.ultimoRifugioY = -Infinity;
    this.worldTime = 0;
    this.lastMainType = 'balcony';
    this.lastBlinkOffset = 0;
    this.tendaInizialeFatta = false; // tenda garantita tra 14 e 22 m, una sola volta per torre
    this.nextId = 1;
    this.seed = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
    this.rng = mulberry32(this.seed);
    this.balconyTex = createBrickTexture('#f1e5d6', 'rgba(0,0,0,0.2)', 2, 1);
    this.awningTexCache = {};
    this.fragileTexCache = {};
    this.blinkTex = createBlinkStripeTexture('#0891b2', '#67e8f9');
    this.geoCache = {};
    this.matCache = {};
    this.refugeAccentGlow = {};
    this.quality = 'high';
    this.approachTimer = 0;
    this.approachPlat = null;
    this.approachSprite = null;
    this._tmpColorA = new THREE.Color();
    this._tmpColorB = new THREE.Color();
    this._tmpApproachTr = {};

    // Fascia perfetta al centro delle piattaforme (1 InstancedMesh, pool 32)
    this.bersaglioGeo = new THREE.PlaneGeometry(1, 1);
    this.bersaglioGeo.rotateX(-Math.PI / 2);
    this.bersaglioTex = createFasciaPerfettaTexture();
    this.bersaglioMat = new THREE.MeshBasicMaterial({
      map: this.bersaglioTex,
      transparent: true,
      opacity: 1.0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.bersaglioMesh = new THREE.InstancedMesh(this.bersaglioGeo, this.bersaglioMat, 32);
    this.bersaglioMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bersaglioMesh.frustumCulled = false;
    this.bersaglioMesh.renderOrder = 2;
    this.bersaglioMesh.count = 0;
    this.bersaglioMesh.visible = false;
    this.scene.add(this.bersaglioMesh);
    this._bersaglioDummy = new THREE.Object3D();
    this._bersaglioTr = {};

    // Striature verticali della corrente d'aria sopra le ventole (1 InstancedMesh, pool 24)
    this.fanAirGeo = new THREE.BoxGeometry(0.05, 0.45, 0.05);
    this.fanAirMat = new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    });
    this.fanAirMesh = new THREE.InstancedMesh(this.fanAirGeo, this.fanAirMat, 24);
    this.fanAirMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fanAirMesh.frustumCulled = false;
    this.fanAirMesh.renderOrder = 3;
    this.fanAirMesh.count = 0;
    this.fanAirMesh.visible = false;
    this.scene.add(this.fanAirMesh);

    // Ombra di contatto sul muro per tutte le piattaforme (1 InstancedMesh, pool 48)
    this.wallShadowGeo = new THREE.PlaneGeometry(1, 1);
    this.wallShadowTex = createRadialGlowTexture('rgba(2, 6, 23, 0.6)', 'rgba(2, 6, 23, 0)');
    this.wallShadowMat = new THREE.MeshBasicMaterial({
      map: this.wallShadowTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.wallShadowMesh = new THREE.InstancedMesh(this.wallShadowGeo, this.wallShadowMat, 48);
    this.wallShadowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.wallShadowMesh.frustumCulled = false;
    this.wallShadowMesh.renderOrder = -1;
    this.wallShadowMesh.count = 0;
    this.wallShadowMesh.visible = false;
    this.scene.add(this.wallShadowMesh);
  }

  setQuality(q) {
    this.quality = q;
  }

  makeMat(params) {
    if (this.quality === 'high') {
      return new THREE.MeshStandardMaterial(params);
    }
    const { roughness, metalness, ...rest } = params;
    return new THREE.MeshLambertMaterial(rest);
  }

  getBalconyRailGeo(width, depth, withProps = false) {
    const key = `rail_${width.toFixed(2)}_${depth.toFixed(2)}_${withProps ? 1 : 0}`;
    if (!this.geoCache[key]) {
      const parts = [];
      const rail = new THREE.BoxGeometry(width, 0.08, 0.08);
      rail.translate(0, 0.38, depth * 0.44);
      parts.push(rail);
      for (const px of [-width * 0.42, 0, width * 0.42]) {
        const post = new THREE.BoxGeometry(0.07, 0.38, 0.07);
        post.translate(px, 0.2, depth * 0.44);
        parts.push(post);
      }
      if (withProps) {
        const pot = new THREE.BoxGeometry(0.2, 0.22, 0.2);
        pot.translate(-width * 0.32, 0.22, -depth * 0.25);
        parts.push(pot);
      }
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getAwningMetalGeo(width, depth) {
    const key = `awning_metal_${width.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const parts = [];
      // Cassonetto contro il muro
      const cassonetto = new THREE.BoxGeometry(width + 0.06, 0.22, 0.22);
      cassonetto.translate(0, 0.02, -depth * 0.5 + 0.08);
      parts.push(cassonetto);

      // Due bracci inclinati con giuntura a metà
      for (const sx of [-(width * 0.5 - 0.22), width * 0.5 - 0.22]) {
        const arm = new THREE.BoxGeometry(0.08, 0.08, 1.26);
        arm.rotateX(-0.29);
        arm.translate(sx, -0.16, 0.02);
        parts.push(arm);

        const joint = new THREE.BoxGeometry(0.12, 0.12, 0.12);
        joint.translate(sx, -0.16, 0.02);
        parts.push(joint);
      }

      // Rullo frontale
      const rullo = new THREE.BoxGeometry(width + 0.04, 0.14, 0.14);
      rullo.translate(0, 0.1, depth * 0.5 + 0.02);
      parts.push(rullo);

      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getAwningTelaGeo(width, depth) {
    const key = `awning_tela_${width.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const tela = new THREE.BoxGeometry(width, 0.1, depth);
      tela.rotateX(-0.07);
      tela.translate(0, 0.08, 0);
      tela.userData.shared = true;
      this.geoCache[key] = tela;
    }
    return this.geoCache[key];
  }

  getFanGeo(width, depth) {
    const key = `fan_geo_${width.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const mainParts = [];
      const detailParts = [];

      // Cassa metallica fissata al muro (top a 0.10, sotto la griglia)
      const box = new THREE.BoxGeometry(width, 0.28, depth);
      box.translate(0, -0.04, 0);
      mainParts.push(box);

      // Due staffe a squadra sotto contro il muro
      for (const sx of [-(width * 0.5 - 0.32), width * 0.5 - 0.32]) {
        const staffa = new THREE.BoxGeometry(0.24, 0.42, 0.7);
        staffa.translate(sx, -0.35, -depth * 0.5 + 0.35);
        mainParts.push(staffa);
      }

      // Griglia a lamelle (5 listelli) a filo della superficie di appoggio (top = 0.14)
      for (let k = 0; k < 5; k++) {
        const zPos = -depth * 0.34 + (k / 4) * (depth * 0.68);
        const slat = new THREE.BoxGeometry(width * 0.88, 0.04, 0.08);
        slat.translate(0, 0.12, zPos);
        mainParts.push(slat);
      }

      // Dettaglio frontale per bioma (bordo/striscia/led)
      const frontBar = new THREE.BoxGeometry(width * 0.72, 0.08, 0.06);
      frontBar.translate(0, 0.02, depth * 0.5 + 0.02);
      detailParts.push(frontBar);

      const mainGeo = mergeGeometries(mainParts, false);
      const detailGeo = mergeGeometries(detailParts, false);
      mainParts.forEach((p) => p.dispose());
      detailParts.forEach((p) => p.dispose());

      const merged = mergeGeometries([mainGeo, detailGeo], true);
      mainGeo.dispose();
      detailGeo.dispose();
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getAwningScallopGeo(width, depth) {
    const key = `scallop_${width.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const parts = [];
      // Faccia frontale del rullo (getAwningMetalGeo): z = depth*0.5 + 0.02 + 0.07.
      // Barra e denti stanno interamente davanti, con la faccia posteriore a 0,012 m dal rullo,
      // e la barra non è più larga del rullo: nessuna faccia complanare, anche con l'onda in y.
      const zRetro = depth * 0.5 + 0.09 + 0.012;
      const bar = new THREE.BoxGeometry(width, 0.06, 0.1);
      bar.translate(0, -0.04, zRetro + 0.05);
      parts.push(bar);
      const teeth = Math.max(4, Math.floor(width / 0.35));
      const tw = (width * 0.92) / teeth;
      for (let i = 0; i < teeth; i++) {
        const tx = -width * 0.46 + tw * (i + 0.5);
        const tooth = new THREE.BoxGeometry(tw * 0.65, 0.09, 0.08);
        tooth.translate(tx, -0.1, zRetro + 0.04);
        parts.push(tooth);
      }
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getCornerAwningMetalGeo(armLen, depth) {
    const key = `cawning_metal_${armLen.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const span = armLen + depth;
      const parts = [];
      // Cassonetti contro i due muri
      // Sommità a 0,13 (la tela d'angolo arriva a 0,14) e lato lontano rientrato di 0,02 m
      // rispetto alla testata della tela (niente facce complanari).
      const casZ = new THREE.BoxGeometry(armLen + 0.14, 0.22, 0.22);
      casZ.translate(TOWER_HALF - armLen * 0.5 + 0.09, 0.02, TOWER_HALF + 0.08);
      parts.push(casZ);

      const casX = new THREE.BoxGeometry(0.22, 0.22, armLen + 0.14);
      casX.translate(TOWER_HALF + 0.08, 0.02, TOWER_HALF - armLen * 0.5 + 0.09);
      parts.push(casX);

      // Rulli frontali lungo i due bordi esterni
      const rulZ = new THREE.BoxGeometry(span + 0.04, 0.14, 0.14);
      rulZ.translate(TOWER_HALF + (depth - armLen) * 0.5, 0.1, TOWER_HALF + depth + 0.02);
      parts.push(rulZ);

      const rulX = new THREE.BoxGeometry(0.14, 0.14, span + 0.04);
      rulX.translate(TOWER_HALF + depth + 0.02, 0.1, TOWER_HALF + (depth - armLen) * 0.5);
      parts.push(rulX);

      // Bracci con giuntura sotto i due bracci della L
      const armZ = new THREE.BoxGeometry(0.08, 0.08, 1.24);
      armZ.rotateX(-0.29);
      armZ.translate(TOWER_HALF - armLen + 0.22, -0.16, TOWER_HALF + depth * 0.5);
      parts.push(armZ);
      const jZ = new THREE.BoxGeometry(0.12, 0.12, 0.12);
      jZ.translate(TOWER_HALF - armLen + 0.22, -0.16, TOWER_HALF + depth * 0.5);
      parts.push(jZ);

      const armX = new THREE.BoxGeometry(1.24, 0.08, 0.08);
      armX.rotateZ(0.29);
      armX.translate(TOWER_HALF + depth * 0.5, -0.16, TOWER_HALF - armLen + 0.22);
      parts.push(armX);
      const jX = new THREE.BoxGeometry(0.12, 0.12, 0.12);
      jX.translate(TOWER_HALF + depth * 0.5, -0.16, TOWER_HALF - armLen + 0.22);
      parts.push(jX);

      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getCornerAwningScallopGeo(armLen, depth) {
    const key = `cawning_scallop_${armLen.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const span = armLen + depth;
      const parts = [];
      // I rulli (getCornerAwningMetalGeo) arrivano a depth + 0,09 dal muro: barra e denti stanno
      // interamente davanti, con la faccia posteriore a 0,012 m dal rullo (barra larga quanto il rullo
      // senza il +0,04, quindi nessun fianco complanare).
      const zr = depth + 0.09 + 0.012;
      const barZ = new THREE.BoxGeometry(span, 0.06, 0.08);
      barZ.translate(TOWER_HALF + (depth - armLen) * 0.5, -0.04, TOWER_HALF + zr + 0.04);
      parts.push(barZ);

      const barX = new THREE.BoxGeometry(0.08, 0.06, span);
      barX.translate(TOWER_HALF + zr + 0.04, -0.04, TOWER_HALF + (depth - armLen) * 0.5);
      parts.push(barX);

      const teeth = Math.max(4, Math.floor(span / 0.35));
      const tw = (span * 0.9) / teeth;
      for (let i = 0; i < teeth; i++) {
        const off = -span * 0.45 + tw * (i + 0.5);
        const tZ = new THREE.BoxGeometry(tw * 0.65, 0.09, 0.07);
        tZ.translate(TOWER_HALF + (depth - armLen) * 0.5 + off, -0.1, TOWER_HALF + zr + 0.035);
        parts.push(tZ);

        const tX = new THREE.BoxGeometry(0.07, 0.09, tw * 0.65);
        tX.translate(TOWER_HALF + zr + 0.035, -0.1, TOWER_HALF + (depth - armLen) * 0.5 + off);
        parts.push(tX);
      }

      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getCornerFanGeo(armLen, depth) {
    const key = `cfan_geo_${armLen.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const span = armLen + depth;
      const mainParts = [];
      const detailParts = [];

      const boxZ = new THREE.BoxGeometry(span, 0.28, depth);
      boxZ.translate(TOWER_HALF + (depth - armLen) * 0.5, -0.04, TOWER_HALF + depth * 0.5);
      mainParts.push(boxZ);

      const boxX = new THREE.BoxGeometry(depth, 0.28, armLen);
      boxX.translate(TOWER_HALF + depth * 0.5, -0.04, TOWER_HALF - armLen * 0.5);
      mainParts.push(boxX);

      // Staffe sotto i due bracci
      const stZ = new THREE.BoxGeometry(0.24, 0.42, 0.7);
      stZ.translate(TOWER_HALF - armLen + 0.32, -0.35, TOWER_HALF + 0.35);
      mainParts.push(stZ);

      const stX = new THREE.BoxGeometry(0.7, 0.42, 0.24);
      stX.translate(TOWER_HALF + 0.35, -0.35, TOWER_HALF - armLen + 0.32);
      mainParts.push(stX);

      // Griglia a lamelle sui due bracci (top = 0.14)
      for (let k = 0; k < 4; k++) {
        const dOff = 0.22 + (k / 3) * (depth - 0.44);
        const slatZ = new THREE.BoxGeometry(span * 0.88, 0.04, 0.08);
        slatZ.translate(TOWER_HALF + (depth - armLen) * 0.5, 0.12, TOWER_HALF + dOff);
        mainParts.push(slatZ);

        const slatX = new THREE.BoxGeometry(0.08, 0.04, armLen * 0.85);
        slatX.translate(TOWER_HALF + dOff, 0.12, TOWER_HALF - armLen * 0.5);
        mainParts.push(slatX);
      }

      // Dettaglio frontale per bioma
      const detZ = new THREE.BoxGeometry(span * 0.75, 0.08, 0.06);
      detZ.translate(TOWER_HALF + (depth - armLen) * 0.5, 0.02, TOWER_HALF + depth + 0.02);
      detailParts.push(detZ);

      const detX = new THREE.BoxGeometry(0.06, 0.08, span * 0.75);
      detX.translate(TOWER_HALF + depth + 0.02, 0.02, TOWER_HALF + (depth - armLen) * 0.5);
      detailParts.push(detX);

      const mainGeo = mergeGeometries(mainParts, false);
      const detailGeo = mergeGeometries(detailParts, false);
      mainParts.forEach((p) => p.dispose());
      detailParts.forEach((p) => p.dispose());

      const merged = mergeGeometries([mainGeo, detailGeo], true);
      mainGeo.dispose();
      detailGeo.dispose();
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getFragileSlabGeo(width, depth) {
    const key = `fragile_slab_${width.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const slab = new THREE.BoxGeometry(width, 0.22, depth);
      slab.translate(0, 0.03, 0);
      // Un solo sostegno debole e storto
      const bracket = new THREE.BoxGeometry(0.24, 0.44, 0.72);
      bracket.rotateZ(0.14);
      bracket.translate(-width * 0.22, -0.28, -depth * 0.5 + 0.34);
      const merged = mergeGeometries([slab, bracket], false);
      slab.dispose();
      bracket.dispose();
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getCornerFragileSlabGeo(armLen, depth) {
    const key = `cfragile_slab_${armLen.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const span = armLen + depth;
      const armZ = new THREE.BoxGeometry(span, 0.22, depth);
      armZ.translate(TOWER_HALF + (depth - armLen) * 0.5, 0.03, TOWER_HALF + depth * 0.5);
      const armX = new THREE.BoxGeometry(depth, 0.22, armLen);
      armX.translate(TOWER_HALF + depth * 0.5, 0.03, TOWER_HALF - armLen * 0.5);
      const bracket = new THREE.BoxGeometry(0.24, 0.44, 0.72);
      bracket.rotateZ(0.14);
      bracket.translate(TOWER_HALF - armLen * 0.45, -0.28, TOWER_HALF + 0.34);
      const merged = mergeGeometries([armZ, armX, bracket], false);
      armZ.dispose();
      armX.dispose();
      bracket.dispose();
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getBalconySlabGeo(width, depth, thickness) {
    const key = `bslab_${width.toFixed(2)}_${depth.toFixed(2)}_${thickness.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const parts = [];
      const slab = new THREE.BoxGeometry(width, thickness, depth);
      parts.push(slab);
      for (const sx of [-(width * 0.5 - 0.4), width * 0.5 - 0.4]) {
        const mensola = new THREE.BoxGeometry(0.3, 0.5, 0.8);
        mensola.translate(sx, -0.37, -depth * 0.5 + 0.4);
        parts.push(mensola);
      }
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getCornerBalconySlabGeo(armLen, depth, thickness) {
    const key = `cbslab_${armLen.toFixed(2)}_${depth.toFixed(2)}_${thickness.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const span = armLen + depth;
      const armZ = new THREE.BoxGeometry(span, thickness, depth);
      armZ.translate(TOWER_HALF + (depth - armLen) * 0.5, 0, TOWER_HALF + depth * 0.5);
      const armX = new THREE.BoxGeometry(depth, thickness, armLen);
      armX.translate(TOWER_HALF + depth * 0.5, 0, TOWER_HALF - armLen * 0.5);
      const mZ = new THREE.BoxGeometry(0.3, 0.5, 0.8);
      mZ.translate(TOWER_HALF - armLen * 0.65, -0.37, TOWER_HALF + 0.4);
      const mX = new THREE.BoxGeometry(0.8, 0.5, 0.3);
      mX.translate(TOWER_HALF + 0.4, -0.37, TOWER_HALF - armLen * 0.65);
      const merged = mergeGeometries([armZ, armX, mZ, mX], false);
      armZ.dispose();
      armX.dispose();
      mZ.dispose();
      mX.dispose();
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getMovingPlatformGeo(width, depth) {
    const key = `moving_pedana_${width.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const parts = [];
      // Pedana principale (top a 0.14)
      const deck = new THREE.BoxGeometry(width, 0.22, depth);
      deck.translate(0, 0.03, 0);
      parts.push(deck);

      // Bordo frontale
      const lip = new THREE.BoxGeometry(width + 0.08, 0.1, 0.1);
      lip.translate(0, 0.08, depth * 0.5 + 0.02);
      parts.push(lip);

      // Due ganci laterali verso la rotaia
      for (const sx of [-(width * 0.5 - 0.14), width * 0.5 - 0.14]) {
        const hook = new THREE.BoxGeometry(0.14, 0.26, 0.18);
        hook.translate(sx, 0.06, -depth * 0.5 + 0.04);
        parts.push(hook);
      }

      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getBlinkFrameGeo(width, depth) {
    const key = `blink_frame_${width.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const parts = [];
      const h = 0.22;
      const y = 0.03;
      const front = new THREE.BoxGeometry(width + 0.06, h, 0.06);
      front.translate(0, y, depth * 0.5);
      parts.push(front);

      const back = new THREE.BoxGeometry(width + 0.06, h, 0.06);
      back.translate(0, y, -depth * 0.5);
      parts.push(back);

      const left = new THREE.BoxGeometry(0.06, h, depth);
      left.translate(-width * 0.5, y, 0);
      parts.push(left);

      const right = new THREE.BoxGeometry(0.06, h, depth);
      right.translate(width * 0.5, y, 0);
      parts.push(right);

      for (const sx of [-(width * 0.5 - 0.3), width * 0.5 - 0.3]) {
        const br = new THREE.BoxGeometry(0.2, 0.36, 0.55);
        br.translate(sx, -0.26, -depth * 0.5 + 0.27);
        parts.push(br);
      }

      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getCornerBlinkFrameGeo(armLen, depth) {
    const key = `cblink_frame_${armLen.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const span = armLen + depth;
      const parts = [];
      const h = 0.22;
      const y = 0.03;

      // Bordo esterno e interno del braccio Z
      const fZ = new THREE.BoxGeometry(span + 0.06, h, 0.06);
      fZ.translate(TOWER_HALF + (depth - armLen) * 0.5, y, TOWER_HALF + depth);
      parts.push(fZ);

      const bZ = new THREE.BoxGeometry(armLen + 0.06, h, 0.06);
      bZ.translate(TOWER_HALF - armLen * 0.5, y, TOWER_HALF);
      parts.push(bZ);

      const endZ = new THREE.BoxGeometry(0.06, h, depth);
      endZ.translate(TOWER_HALF - armLen, y, TOWER_HALF + depth * 0.5);
      parts.push(endZ);

      // Bordo esterno e interno del braccio X
      const fX = new THREE.BoxGeometry(0.06, h, span + 0.06);
      fX.translate(TOWER_HALF + depth, y, TOWER_HALF + (depth - armLen) * 0.5);
      parts.push(fX);

      const bX = new THREE.BoxGeometry(0.06, h, armLen + 0.06);
      bX.translate(TOWER_HALF, y, TOWER_HALF - armLen * 0.5);
      parts.push(bX);

      const endX = new THREE.BoxGeometry(depth, h, 0.06);
      endX.translate(TOWER_HALF + depth * 0.5, y, TOWER_HALF - armLen);
      parts.push(endX);

      const brZ = new THREE.BoxGeometry(0.2, 0.36, 0.55);
      brZ.translate(TOWER_HALF - armLen * 0.6, -0.26, TOWER_HALF + 0.27);
      parts.push(brZ);

      const brX = new THREE.BoxGeometry(0.55, 0.36, 0.2);
      brX.translate(TOWER_HALF + 0.27, -0.26, TOWER_HALF - armLen * 0.6);
      parts.push(brX);

      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getCornerSlabGeo(armLen, depth, thickness, orientaRighe = false) {
    const key = `cslab_${armLen.toFixed(2)}_${depth.toFixed(2)}_${thickness.toFixed(2)}${orientaRighe ? '_r' : ''}`;
    if (!this.geoCache[key]) {
      const span = armLen + depth;
      const armZ = new THREE.BoxGeometry(span, thickness, depth);
      armZ.translate(TOWER_HALF + (depth - armLen) * 0.5, 0, TOWER_HALF + depth * 0.5);
      const armX = new THREE.BoxGeometry(depth, thickness, armLen);
      armX.translate(TOWER_HALF + depth * 0.5, 0, TOWER_HALF - armLen * 0.5);
      if (orientaRighe) {
        // Tela d'angolo: sul braccio X le righe corrono dal muro verso l'esterno (come sul braccio Z)
        // e hanno la stessa larghezza (u normalizzato sullo stesso span).
        const pos = armX.attributes.position;
        const nor = armX.attributes.normal;
        const uv = armX.attributes.uv;
        const zMin = TOWER_HALF - armLen;
        for (let i = 0; i < uv.count; i++) {
          if (Math.abs(nor.getZ(i)) < 0.5) uv.setX(i, (pos.getZ(i) - zMin) / span);
          if (Math.abs(nor.getY(i)) > 0.5) uv.setY(i, 1 - (pos.getX(i) - TOWER_HALF) / depth);
        }
        uv.needsUpdate = true;
      }
      const merged = mergeGeometries([armZ, armX], false);
      armZ.dispose();
      armX.dispose();
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getCornerRailGeo(armLen, depth) {
    const key = `crail_${armLen.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const span = armLen + depth;
      const parts = [];
      const railZ = new THREE.BoxGeometry(span, 0.08, 0.08);
      railZ.translate(TOWER_HALF + (depth - armLen) * 0.5, 0.38, TOWER_HALF + depth - 0.06);
      parts.push(railZ);

      const railX = new THREE.BoxGeometry(0.08, 0.08, span);
      railX.translate(TOWER_HALF + depth - 0.06, 0.38, TOWER_HALF + (depth - armLen) * 0.5);
      parts.push(railX);

      const postPositions = [
        [TOWER_HALF + depth - 0.06, TOWER_HALF + depth - 0.06],
        [TOWER_HALF - armLen + 0.06, TOWER_HALF + depth - 0.06],
        [TOWER_HALF + depth - 0.06, TOWER_HALF - armLen + 0.06],
      ];
      for (const [px, pz] of postPositions) {
        const post = new THREE.BoxGeometry(0.08, 0.38, 0.08);
        post.translate(px, 0.2, pz);
        parts.push(post);
      }
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getRefugeGeo(width, depth, biomeId = 'balconies', refugeHeight = altezzaRifugio(1.0)) {
    const key = `refuge_${biomeId}_${width.toFixed(2)}_${depth.toFixed(2)}_${refugeHeight.toFixed(2)}_${this.quality === 'high' ? 'h' : 'l'}`;
    if (!this.geoCache[key]) {
      const structParts = [];
      const accentParts = [];
      const H = refugeHeight;
      const T = 0.2 + H;
      const roofD = depth + 0.4;

      // Struttura: 1. Lastra
      const slab = new THREE.BoxGeometry(width, 0.32, depth);
      slab.translate(0, 0.04, 0);
      structParts.push(slab);

      // 2. Fascia frontale
      const fascia = new THREE.BoxGeometry(width + 0.12, 0.22, 0.16);
      fascia.translate(0, 0.03, depth * 0.5 + 0.06);
      structParts.push(fascia);

      // 3. Due mensole sotto la lastra
      for (const sx of [-(width * 0.5 - 0.4), width * 0.5 - 0.4]) {
        const mensola = new THREE.BoxGeometry(0.3, 0.5, 0.8);
        mensola.translate(sx, -0.37, -0.25);
        structParts.push(mensola);
      }

      // 4. Due pilastri contro il muro
      for (const sx of [-(width * 0.5 - 0.25), width * 0.5 - 0.25]) {
        const pilastro = new THREE.BoxGeometry(0.24, H, 0.2);
        pilastro.translate(sx, 0.2 + H * 0.5, -depth * 0.5 + 0.1);
        structParts.push(pilastro);

        // 5. Due saette
        const saetta = new THREE.BoxGeometry(0.14, 0.14, 1.25);
        saetta.rotateX(-0.6);
        saetta.translate(sx, T - 0.42, -0.05);
        structParts.push(saetta);
      }

      // Accento: 8. Gronda
      // (fronte a roofD/2 + 0,14: 0,01 m oltre i dentini del tetto, che arrivano a +0,13)
      const gronda = new THREE.BoxGeometry(width + RIFUGIO_SBALZO_TETTO + 0.06, 0.1, 0.12);
      gronda.translate(0, T - 0.02, roofD * 0.5 + 0.08);
      accentParts.push(gronda);

      // 9. Colmo (alzato di 0,015 m: la sommità non coincide più con la falda inclinata)
      const colmo = new THREE.BoxGeometry(width + RIFUGIO_SBALZO_TETTO + 0.04, 0.08, 0.12);
      colmo.translate(0, T + 0.235, -0.55);
      accentParts.push(colmo);

      // 10. Filo della lastra
      const filo = new THREE.BoxGeometry(width + 0.14, 0.06, 0.06);
      filo.translate(0, 0.17, depth * 0.5 + 0.15);
      accentParts.push(filo);

      // 11. Dettagli per bioma solo in qualità Alta, entro ±W/2
      if (this.quality === 'high') {
        const detX = width * 0.5 - 0.35;
        if (biomeId === 'balconies' || biomeId === 'garden') {
          const lantern = new THREE.BoxGeometry(0.27, 0.33, 0.27);
          lantern.translate(-detX, 0.48, depth * 0.5 - 0.22);
          accentParts.push(lantern);
        } else if (biomeId === 'stratosphere' || biomeId === 'storm') {
          const rod = new THREE.BoxGeometry(0.075, 0.675, 0.075);
          rod.translate(detX, T + 0.42, 0.05);
          structParts.push(rod);
          const tip = new THREE.BoxGeometry(0.15, 0.15, 0.15);
          tip.translate(detX, T + 0.8, 0.05);
          accentParts.push(tip);
        } else if (biomeId === 'volcano') {
          const brazier = new THREE.BoxGeometry(0.36, 0.27, 0.36);
          brazier.translate(-detX, 0.34, depth * 0.5 - 0.22);
          structParts.push(brazier);
          const ember = new THREE.BoxGeometry(0.27, 0.15, 0.27);
          ember.translate(-detX, 0.52, depth * 0.5 - 0.22);
          accentParts.push(ember);
        } else if (biomeId === 'awnings') {
          for (const sx of [-0.9, 0, 0.9]) {
            // Più lunga e più alta della falda (0,02 m per lato): nessuna faccia complanare
            const stripe = new THREE.BoxGeometry(0.28, 0.24, roofD + 0.04);
            stripe.rotateX(0.1);
            stripe.translate(sx, T + 0.1, 0.05);
            accentParts.push(stripe);
          }
        } else if (biomeId === 'industrial') {
          for (const sx of [-1.0, -0.35, 0.35, 1.0]) {
            const hazard = new THREE.BoxGeometry(0.32, 0.23, 0.17);
            hazard.translate(sx, 0.03, depth * 0.5 + 0.06);
            accentParts.push(hazard);
          }
        } else if (biomeId === 'neon') {
          const tube = new THREE.BoxGeometry(width + 0.8, 0.07, 0.07);
          tube.translate(0, T - 0.1, roofD * 0.5 + 0.02);
          accentParts.push(tube);
        }
      }

      const structGeo = mergeGeometries(structParts, false);
      const accentGeo = mergeGeometries(accentParts, false);
      structParts.forEach((p) => p.dispose());
      accentParts.forEach((p) => p.dispose());

      const merged = mergeGeometries([structGeo, accentGeo], true);
      structGeo.dispose();
      accentGeo.dispose();
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getRefugeRoofGeo(width, depth, refugeHeight = altezzaRifugio(1.0), elastic = true) {
    const key = `refuge_roof_${width.toFixed(2)}_${depth.toFixed(2)}_${refugeHeight.toFixed(2)}_${elastic ? 'e' : 's'}`;
    if (!this.geoCache[key]) {
      const roofParts = [];
      const T = 0.2 + refugeHeight;
      const roofD = depth + 0.4;
      const roofW = width + RIFUGIO_SBALZO_TETTO;

      const falda = new THREE.BoxGeometry(roofW, 0.2, roofD);
      falda.rotateX(0.1);
      falda.translate(0, T + 0.1, 0.05);
      roofParts.push(falda);

      const maxX = width * 0.5 + RIFUGIO_SBALZO_TETTO * 0.5 - 0.05;
      for (let x = -maxX + 0.2; x <= maxX - 0.1; x += 0.4) {
        // Sommità a T-0,05: dentro la gronda (T-0,07..T+0,03), non a filo del suo fondo
        const dente = new THREE.BoxGeometry(0.24, 0.2, 0.06);
        dente.translate(x, T - 0.15, roofD * 0.5 + 0.1);
        roofParts.push(dente);
      }

      const roofGeo = mergeGeometries(roofParts, false);
      roofParts.forEach((p) => p.dispose());

      if (elastic) {
        const listello = new THREE.BoxGeometry(roofW + 0.04, 0.05, 0.05);
        listello.translate(0, T - 0.01, roofD * 0.5 + 0.1);
        const merged = mergeGeometries([roofGeo, listello], true);
        roofGeo.dispose();
        listello.dispose();
        merged.userData.shared = true;
        this.geoCache[key] = merged;
      } else {
        roofGeo.userData.shared = true;
        this.geoCache[key] = roofGeo;
      }
    }
    return this.geoCache[key];
  }

  getRefugeDebugReservedGeo(width, refugeHeight) {
    const key = `refuge_res_${width.toFixed(2)}_${refugeHeight.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const cima = 0.2 + refugeHeight;
      const lowTop = cima - RIFUGIO_INIZIO_TETTO;
      const lowH = lowTop + RIFUGIO_SOTTO;
      const lowBox = new THREE.BoxGeometry(width + RIFUGIO_MARGINE * 2, lowH, 1.85);
      lowBox.translate(0, -RIFUGIO_SOTTO + lowH * 0.5, 0.05);
      const topH = RIFUGIO_INIZIO_TETTO + RIFUGIO_SOPRA;
      const topBox = new THREE.BoxGeometry(
        width + (REFUGE_SIDE_MARGIN + RIFUGIO_MARGINE) * 2,
        topH,
        2.15
      );
      topBox.translate(0, lowTop + topH * 0.5, 0.05);
      const e1 = new THREE.EdgesGeometry(lowBox);
      const e2 = new THREE.EdgesGeometry(topBox);
      lowBox.dispose();
      topBox.dispose();
      const merged = mergeGeometries([e1, e2], false);
      e1.dispose();
      e2.dispose();
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getRefugeDebugZoneGeo(width, depth, refugeHeight) {
    const key = `refuge_dbg_${width.toFixed(2)}_${depth.toFixed(2)}_${refugeHeight.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const box = new THREE.BoxGeometry(
        width + REFUGE_SIDE_MARGIN * 2,
        refugeHeight + 0.3,
        depth + 0.4
      );
      box.translate(0, 0.2 - 0.15 + refugeHeight * 0.5, 0.05);
      const edges = new THREE.EdgesGeometry(box);
      box.dispose();
      edges.userData.shared = true;
      this.geoCache[key] = edges;
    }
    return this.geoCache[key];
  }

  getBoxGeo(w, h, d) {
    const key = `${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}`;
    if (!this.geoCache[key]) {
      const geo = new THREE.BoxGeometry(w, h, d);
      geo.userData.shared = true;
      this.geoCache[key] = geo;
    }
    return this.geoCache[key];
  }

  getSharedMat(key, factory) {
    const tierKey = `${this.quality === 'high' ? 'h' : 'l'}_${key}`;
    if (!this.matCache[tierKey]) {
      const mat = factory();
      mat.userData.shared = true;
      this.matCache[tierKey] = mat;
    }
    return this.matCache[tierKey];
  }

  disposeGroup(group) {
    group.traverse((obj) => {
      if (obj.isMesh) {
        if (obj.geometry && !obj.geometry.userData?.shared) {
          obj.geometry.dispose();
        }
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (m && !m.userData?.shared) m.dispose();
          }
        }
      }
    });
  }

  getFragileTex(biomeId) {
    if (!this.fragileTexCache[biomeId]) {
      this.fragileTexCache[biomeId] = createFragileSlabTexture(biomeId);
    }
    return this.fragileTexCache[biomeId];
  }

  // Materiale a tinta unita (colore della riga scura) per barra e denti della mantovana:
  // niente texture a righe su pezzi da 20 cm (moiré). Una istanza per colore, in cache.
  getMantovanaMat(colore) {
    return this.getSharedMat(`awning_mantovana_${colore}`, () =>
      this.makeMat({ color: new THREE.Color(colore), roughness: 0.55 })
    );
  }

  getAwningTex(colorA, colorB = '#ffffff') {
    const key = `${colorA}_${colorB}`;
    if (!this.awningTexCache[key]) {
      this.awningTexCache[key] = createStripeTexture(colorA, colorB);
    }
    return this.awningTexCache[key];
  }

  reset(
    startY = 0,
    seed = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0,
    isBeginner = false,
    startOptions = null
  ) {
    for (const p of this.platforms) {
      this.scene.remove(p.group);
      this.disposeGroup(p.group);
      if (p.railMesh) this.scene.remove(p.railMesh);
    }
    this.platforms = [];
    if (this.bersaglioMesh) {
      this.bersaglioMesh.count = 0;
      this.bersaglioMesh.visible = false;
    }
    if (this.fanAirMesh) {
      this.fanAirMesh.count = 0;
      this.fanAirMesh.visible = false;
    }
    if (this.wallShadowMesh) {
      this.wallShadowMesh.count = 0;
      this.wallShadowMesh.visible = false;
    }
    this.highestY = startY;
    const isCpStart = Boolean(startOptions?.isRest);
    const startW = isCpStart ? 3.4 : 5.0;
    const startS =
      startOptions?.s !== undefined ? this.clampInsideFace(startOptions.s, startW * 0.5) : 3.0;
    this.lastS = startS;
    this.lastIsCorner = false;
    this.ultimoRifugio = null;
    this.ultimoRifugioY = isCpStart ? startY : -Infinity;
    this.worldTime = 0;
    this.lastMainType = 'balcony';
    this.lastBlinkOffset = 0;
    this.tendaInizialeFatta = false; // tenda garantita tra 14 e 22 m, una sola volta per torre
    this.nextId = 1;
    this.seed = seed >>> 0;
    this.isBeginner = Boolean(isBeginner);
    this.rng = mulberry32(this.seed);
    this.nextRestY = startY + 25 + this.rng() * 10;
    this.nextCheckpointRestY = isCpStart
      ? Math.floor((startY + 5) / 50 + 1) * 50
      : Math.floor(startY / 50 + 1) * 50;
    this.approachTimer = 0;
    this.approachPlat = null;
    if (this.approachSprite) this.approachSprite.visible = false;

    // Piattaforma di partenza (balcone iniziale o Rifugio checkpoint)
    const startPlat = this.spawnPlatform({
      s: startS,
      y: startY,
      width: startW,
      type: 'balcony',
      isStarter: !isCpStart,
      isRest: isCpStart,
      isMainPath: true,
    });
    if (isCpStart) {
      this.ultimoRifugio = startPlat;
    }
  }

  clampInsideFace(s, halfWidth) {
    const ws = wrapS(s);
    const face = Math.floor(ws / FACE_WIDTH);
    const local = ws - face * FACE_WIDTH;
    const minLocal = halfWidth + 0.1;
    const maxLocal = FACE_WIDTH - 0.1 - halfWidth;
    if (minLocal <= maxLocal) {
      const clamped = Math.max(minLocal, Math.min(maxLocal, local));
      return wrapS(face * FACE_WIDTH + clamped);
    }
    return wrapS(face * FACE_WIDTH + FACE_WIDTH * 0.5);
  }

  // Vero se l'ingombro [s ± (halfWidth + range)] alla quota y tocca il volume riservato di un Rifugio
  volumeRifugioOccupato(s, y, halfWidth, range = 0, ignorePlat = null) {
    for (let i = 0; i < this.platforms.length; i++) {
      const r = this.platforms[i];
      if (!r.isRest || r.broken || r === ignorePlat) continue;
      const cima = r.y + r.topOffset + (r.refugeHeight || 4.8);
      if (y < r.y - RIFUGIO_SOTTO || y > cima + RIFUGIO_SOPRA) continue;
      const semi =
        y < cima - RIFUGIO_INIZIO_TETTO
          ? r.halfWidth + RIFUGIO_MARGINE
          : r.halfWidth + REFUGE_SIDE_MARGIN + RIFUGIO_MARGINE;
      if (Math.abs(shortestSDiff(s, r.s)) < semi + halfWidth + range) return true;
    }
    return false;
  }

  spazioLiberoPerRifugio(s, y, halfWidth, refugeHeight) {
    const cima = y + 0.2 + refugeHeight;
    for (let i = 0; i < this.platforms.length; i++) {
      const p = this.platforms[i];
      if (p.broken) continue;
      if (p.y < y - RIFUGIO_SOTTO || p.y > cima + RIFUGIO_SOPRA) continue;
      const semi =
        p.y < cima - RIFUGIO_INIZIO_TETTO
          ? halfWidth + RIFUGIO_MARGINE
          : halfWidth + REFUGE_SIDE_MARGIN + RIFUGIO_MARGINE;
      const pS = p.type === 'moving' ? p.baseS : p.s;
      const pR = p.type === 'moving' ? p.range : 0;
      if (Math.abs(shortestSDiff(s, pS)) < semi + p.halfWidth + pR) {
        return false;
      }
    }
    return true;
  }

  spazioLibero(s, y, halfWidth, range = 0, ignorePlat = null) {
    for (let i = 0; i < this.platforms.length; i++) {
      const p = this.platforms[i];
      if (p === ignorePlat || p.broken) continue;
      if (Math.abs(p.y - y) >= 1.6) continue;
      const pS = p.type === 'moving' ? p.baseS : p.s;
      const pRange = p.type === 'moving' ? p.range : 0;
      const minSep = halfWidth + range + p.halfWidth + pRange + 0.4;
      if (Math.abs(shortestSDiff(s, pS)) < minSep) {
        return false;
      }
    }
    if (this.volumeRifugioOccupato(s, y, halfWidth, range, ignorePlat)) {
      return false;
    }
    return true;
  }

  convertToLandingPad(plat) {
    if (!plat || plat.broken) return;
    let needsRebuild = plat.type !== 'balcony';
    let targetWidth = plat.width;
    let targetS = plat.s;

    if (!plat.isCorner && plat.width < 3.0) {
      const candWidth = 3.0;
      const candHalf = candWidth * 0.5;
      const candS = this.clampInsideFace(plat.s, candHalf);
      if (this.spazioLibero(candS, plat.y, candHalf, 0, plat)) {
        targetWidth = candWidth;
        targetS = candS;
        needsRebuild = true;
      } else {
        const midWidth = 2.6;
        const midHalf = midWidth * 0.5;
        const midS = this.clampInsideFace(plat.s, midHalf);
        if (midWidth > plat.width && this.spazioLibero(midS, plat.y, midHalf, 0, plat)) {
          targetWidth = midWidth;
          targetS = midS;
          needsRebuild = true;
        }
      }
    }

    if (!plat.isCorner) {
      const clampedS = this.clampInsideFace(targetS, targetWidth * 0.5);
      if (Math.abs(shortestSDiff(plat.s, clampedS)) > 0.01) {
        targetS = clampedS;
        needsRebuild = true;
      }
    }

    if (needsRebuild) {
      while (plat.group.children.length > 0) {
        const ch = plat.group.children[0];
        plat.group.remove(ch);
        this.disposeGroup(ch);
      }
      plat.type = 'balcony';
      plat.broken = false;
      plat.solid = true;
      plat.topOffset = 0.14;
      plat.s = targetS;
      plat.width = targetWidth;
      plat.halfWidth = plat.isCorner ? Math.max(1.15, targetWidth * 0.72) : targetWidth * 0.5;
      plat.visualGroup = null;
      plat.blade = null;
      plat.mat = null;
      plat.landingPadRing = null;

      if (plat.isCorner) {
        const cornerIdx = Math.round(wrapS(plat.s) / FACE_WIDTH) % 4;
        const inner = new THREE.Group();
        const mat = this.getSharedMat('balcony', () =>
          this.makeMat({ map: this.balconyTex, color: 0xffffff, roughness: 0.85 })
        );
        this.buildCornerGeometry(inner, {
          armLen: Math.max(1.05, plat.width * 0.72),
          depth: 1.35,
          thickness: 0.28,
          mat,
          type: 'balcony',
          extra: {},
        });
        const rotMap = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
        inner.rotation.y = rotMap[cornerIdx];
        plat.group.add(inner);
      } else {
        const slabMat = this.getSharedMat('balcony', () =>
          this.makeMat({ map: this.balconyTex, color: 0xffffff, roughness: 0.85 })
        );
        const meshMain = new THREE.Mesh(this.getBoxGeo(plat.width, 0.28, 1.35), slabMat);
        meshMain.castShadow = true;
        meshMain.receiveShadow = true;
        plat.group.add(meshMain);

        const railMat = this.getSharedMat('rail', () =>
          this.makeMat({ color: 0x475569, roughness: 0.5 })
        );
        const railMesh = new THREE.Mesh(
          this.getBalconyRailGeo(plat.width, 1.35, this.quality === 'high'),
          railMat
        );
        plat.group.add(railMesh);
      }
    }

    if (!plat.landingPadRing) {
      if (!this.geoCache.landing_ring) {
        const rg = new THREE.RingGeometry(0.45, 0.78, 24);
        rg.rotateX(-Math.PI / 2);
        rg.userData.shared = true;
        this.geoCache.landing_ring = rg;
      }
      const ringMat = this.getSharedMat('landing_ring', () =>
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.9,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      const ring = new THREE.Mesh(this.geoCache.landing_ring, ringMat);
      ring.position.set(0, plat.topOffset + 0.04, 0);
      if (plat.isCorner) {
        ring.position.set(TOWER_HALF + 0.68, plat.topOffset + 0.04, TOWER_HALF + 0.68);
      }
      plat.group.add(ring);
      plat.landingPadRing = ring;
    }

    this.syncTransform(plat);
  }

  clearLandingPadRing(plat) {
    if (!plat || !plat.landingPadRing) return;
    plat.group.remove(plat.landingPadRing);
    plat.landingPadRing = null;
  }

  hasAwningBelow(s, y) {
    for (const p of this.platforms) {
      if (p.type === 'awning' && y - p.y > 0 && y - p.y < 5.5) {
        if (Math.abs(shortestSDiff(s, p.s)) < 1.2) {
          return p;
        }
      }
    }
    return null;
  }

  // Adatta il tipo estratto alla fase di gioco: sotto i 15 m niente mobili; per i principianti
  // solo balconi fino a 40 m e, da 40 a 60 m, solo balconi e tende (con le proporzioni del bioma).
  tipoPerFase(type, biome) {
    if (this.isBeginner && this.highestY < 40) return 'balcony';
    if (this.isBeginner && this.highestY < 60) {
      if (type === 'balcony' || type === 'awning') return type;
      const wAwning = biome.weights.awning || 0.4;
      const wBalcony = biome.weights.balcony || 0.4;
      return this.rng() < wAwning / (wAwning + wBalcony) ? 'awning' : 'balcony';
    }
    if (this.highestY < 15 && type === 'moving') return 'balcony';
    return type;
  }

  ensureGeneratedUpTo(targetY, getBiomeFn) {
    while (this.highestY < targetY) {
      const nextHeightMeters = Math.max(0, Math.floor(this.highestY));
      const biome = getBiomeFn(nextHeightMeters);

      // Single-jump friendly vertical spacing (scales slightly in low gravity)
      const difficulty = Math.min(1, this.highestY / 220);
      const gravBoost = biome.gravityScale < 1 ? 1 / Math.sqrt(biome.gravityScale) : 1;
      const minGap = (1.65 + difficulty * 0.25) * gravBoost;
      const maxGap = (2.35 + difficulty * 0.25) * gravBoost;
      let dy = minGap + this.rng() * (maxGap - minGap);
      if (this.lastMainType === 'awning' || this.lastMainType === 'fan') {
        dy = Math.min(dy, 2.9 * gravBoost);
      }
      let nextY = this.highestY + dy;

      const ref = this.ultimoRifugio;
      const refCima = ref ? ref.y + ref.topOffset + (ref.refugeHeight || 4.8) : -Infinity;
      const inRefugeExitBand = Boolean(ref && !ref.broken && nextY <= refCima + RIFUGIO_SOPRA);
      const refLocal = ref ? wrapS(ref.s) % FACE_WIDTH : 3.0;
      const refugeExitDir = refLocal <= 3.0 ? -1 : 1;
      const dir = inRefugeExitBand ? refugeExitDir : (this.rng() < 0.72 ? 1 : -1);
      const stepS = (2.1 + this.rng() * 2.4) * dir;
      let nextS = wrapS(this.lastS + stepS);

      // Evita di piazzare una piattaforma subito sopra una tenda nella stessa zona s (±1,6)
      const blockingAwning = this.hasAwningBelow(nextS, nextY);
      if (blockingAwning) {
        nextS = wrapS(blockingAwning.s + (dir >= 0 ? 2.2 : -2.2));
      }

      let type = pickWeightedType(biome.weights, this.rng);
      type = this.tipoPerFase(type, biome);
      if (RISKY_TYPES.has(this.lastMainType) && RISKY_TYPES.has(type)) {
        const wBalcony = biome.weights.balcony || 0;
        const wAwning = biome.weights.awning || 0;
        if (wAwning > 0 && this.rng() < wAwning / (wBalcony + wAwning)) {
          type = 'awning';
        } else {
          type = 'balcony';
        }
      }

      const lateDiff = Math.max(0, Math.min(1, (this.highestY - 220) / 280));
      const earlyBonus = this.highestY < 40 ? 0.35 : 0;
      const isCheckpointRest = nextY >= this.nextCheckpointRestY;
      const canNormalRest =
        nextY >= this.nextRestY &&
        nextY - this.ultimoRifugioY >= 12 &&
        this.nextCheckpointRestY - nextY >= 12;
      let isRest = isCheckpointRest || canNormalRest;
      if (isCheckpointRest) {
        this.nextCheckpointRestY += 50;
      }
      if (isRest) {
        type = 'balcony';
      }
      // Tenda garantita, dritta e facile, tra 14 e 22 m (vale anche per i principianti)
      const tendaGarantita =
        !isRest && !this.tendaInizialeFatta && nextY >= 14 && nextY <= 22;
      if (tendaGarantita) {
        type = 'awning';
      } else if (
        !isRest &&
        !this.isBeginner &&
        type === 'balcony' &&
        this.highestY >= 12 &&
        this.highestY < 40 &&
        this.rng() < 0.12
      ) {
        // Da 12 m una piccola probabilità di tende anche nel bioma dei balconi
        type = 'awning';
      }
      // Oltre 500 m le larghezze continuano a stringersi, fino a 700 m (balconi 1,65 → 1,30 m)
      const ultraDiff = Math.max(0, Math.min(1, (this.highestY - 500) / 200));
      const minWidth = 1.45 - lateDiff * 0.15;
      const assistBonus = saveManager.data.settings.jumpAssist ? 0.35 : 0;
      const computeWidth = (restFlag, t) =>
        (restFlag
          ? 3.4
          : this.isBeginner && this.highestY < 60
            ? 2.8 - 0.4 * Math.max(0, Math.min(1, (this.highestY - 40) / 20))
            : Math.max(
                minWidth,
                (t === 'balcony' ? 2.2 : 2.0) +
                  earlyBonus -
                  difficulty * 0.35 -
                  lateDiff * 0.2 -
                  ultraDiff * (t === 'balcony' ? 0.35 : 0.15)
              )) + (restFlag ? 0 : assistBonus);
      let width = computeWidth(isRest, type);
      let halfWidth = width * 0.5;

      // Calcola posizione valida: dentro la faccia (o agganciata allo spigolo), raggiungibile e con spazio libero
      const resolvePosition = (candS, candY) => {
        let sPos = candS;
        let corner = false;
        let cIdx = 0;

        if (isRest) {
          // Rifugio: sempre dritto, local 1.8..4.2, spostato verso lo spigolo di uscita e raggiungibile
          const ws = wrapS(candS);
          const face = Math.floor(ws / FACE_WIDTH);
          const minL = dir > 0 ? 3.5 : 1.8;
          const maxL = dir > 0 ? 4.2 : 2.5;
          const local = Math.max(minL, Math.min(maxL, ws - face * FACE_WIDTH));
          sPos = wrapS(face * FACE_WIDTH + local);
          if (Math.abs(shortestSDiff(this.lastS, sPos)) > distanzaMassimaSalto(this.lastS, sPos, this.lastIsCorner, false)) {
            const lastFace = Math.floor(wrapS(this.lastS) / FACE_WIDTH);
            const lastLocal = wrapS(this.lastS) - lastFace * FACE_WIDTH;
            const targetLocal = lastLocal <= 3.0 ? 2.0 : 4.0;
            sPos = wrapS(lastFace * FACE_WIDTH + targetLocal);
          }
          return { sPos, corner: false, cIdx: 0 };
        }

        if (type !== 'moving' && !tendaGarantita) {
          const nearestCorner = Math.round(sPos / FACE_WIDTH) % 4;
          const cornerS = nearestCorner * FACE_WIDTH;
          const distToCorner = Math.min(
            Math.abs(sPos - cornerS),
            PERIMETER - Math.abs(sPos - cornerS)
          );
          const cornerHalf = Math.max(1.15, width * 0.72);
          if (
            distToCorner < halfWidth + 0.35 &&
            !this.hasAwningBelow(cornerS, candY) &&
            !(inRefugeExitBand && this.volumeRifugioOccupato(cornerS, candY, cornerHalf)) &&
            Math.abs(shortestSDiff(this.lastS, cornerS)) <=
              distanzaMassimaSalto(this.lastS, cornerS, this.lastIsCorner, true)
          ) {
            corner = true;
            cIdx = nearestCorner;
            sPos = cornerS;
          }
        }

        if (inRefugeExitBand && !corner) {
          const semi =
            candY < refCima - RIFUGIO_INIZIO_TETTO
              ? ref.halfWidth + RIFUGIO_MARGINE
              : ref.halfWidth + REFUGE_SIDE_MARGIN + RIFUGIO_MARGINE;
          const minSep = semi + halfWidth + 0.05;
          if (Math.abs(shortestSDiff(sPos, ref.s)) < minSep) {
            sPos = wrapS(ref.s + refugeExitDir * minSep);
          }
        }

        const dFromPrev = shortestSDiff(this.lastS, sPos);
        const maxDist = distanzaMassimaSalto(this.lastS, sPos, this.lastIsCorner, corner);
        if (Math.abs(dFromPrev) > maxDist) {
          const maxNoCorner = distanzaMassimaSalto(this.lastS, sPos, this.lastIsCorner, false);
          sPos = wrapS(this.lastS + Math.sign(dFromPrev) * Math.min(maxDist, maxNoCorner));
          corner = false;
        }

        if (!corner && type !== 'moving') {
          sPos = this.clampInsideFace(sPos, halfWidth);
          // Se il clamp ha reso la piattaforma troppo lontana, prova lo spigolo vicino o avvicina a lastS
          if (
            Math.abs(shortestSDiff(this.lastS, sPos)) >
            distanzaMassimaSalto(this.lastS, sPos, this.lastIsCorner, false)
          ) {
            const nearestCorner = Math.round(sPos / FACE_WIDTH) % 4;
            const cornerS = nearestCorner * FACE_WIDTH;
            const cornerHalf = Math.max(1.15, width * 0.72);
            if (
              !tendaGarantita &&
              !this.hasAwningBelow(cornerS, candY) &&
              !(inRefugeExitBand && this.volumeRifugioOccupato(cornerS, candY, cornerHalf)) &&
              Math.abs(shortestSDiff(this.lastS, cornerS)) <=
                distanzaMassimaSalto(this.lastS, cornerS, this.lastIsCorner, true)
            ) {
              corner = true;
              cIdx = nearestCorner;
              sPos = cornerS;
            } else {
              sPos = this.clampInsideFace(
                wrapS(this.lastS + Math.sign(shortestSDiff(this.lastS, sPos)) * 3.2),
                halfWidth
              );
              if (
                Math.abs(shortestSDiff(this.lastS, sPos)) >
                distanzaMassimaSalto(this.lastS, sPos, this.lastIsCorner, false)
              ) {
                sPos = this.clampInsideFace(this.lastS, halfWidth);
              }
            }
          }
        }
        return { sPos, corner, cIdx };
      };

      if (isRest) {
        const refugeH = altezzaRifugio(biome.gravityScale);
        let restPos = resolvePosition(nextS, nextY);
        if (!this.spazioLiberoPerRifugio(restPos.sPos, nextY, halfWidth, refugeH)) {
          const f = Math.floor(wrapS(restPos.sPos) / FACE_WIDTH);
          const l = wrapS(restPos.sPos) - f * FACE_WIDTH;
          const altS = wrapS(f * FACE_WIDTH + (FACE_WIDTH - l));
          if (
            Math.abs(shortestSDiff(this.lastS, altS)) <=
              distanzaMassimaSalto(this.lastS, altS, this.lastIsCorner, false) &&
            this.spazioLiberoPerRifugio(altS, nextY, halfWidth, refugeH)
          ) {
            nextS = altS;
          } else if (!isCheckpointRest) {
            isRest = false;
            this.nextRestY = nextY + 0.1;
            type = this.tipoPerFase(pickWeightedType(biome.weights, this.rng), biome);
            if (RISKY_TYPES.has(this.lastMainType) && RISKY_TYPES.has(type)) type = 'balcony';
            width = computeWidth(false, type);
            halfWidth = width * 0.5;
          } else {
            const cima = nextY + 0.2 + refugeH;
            for (let i = this.platforms.length - 1; i >= 0; i--) {
              const op = this.platforms[i];
              if (op.isMainPath || op.isStarter || op.broken) continue;
              if (op.y < nextY - RIFUGIO_SOTTO || op.y > cima + RIFUGIO_SOPRA) continue;
              const semi =
                op.y < cima - RIFUGIO_INIZIO_TETTO
                  ? halfWidth + RIFUGIO_MARGINE
                  : halfWidth + REFUGE_SIDE_MARGIN + RIFUGIO_MARGINE;
              const opS = op.type === 'moving' ? op.baseS : op.s;
              const opR = op.type === 'moving' ? op.range : 0;
              if (Math.abs(shortestSDiff(restPos.sPos, opS)) < semi + op.halfWidth + opR) {
                this.scene.remove(op.group);
                this.disposeGroup(op.group);
                this.platforms.splice(i, 1);
              }
            }
          }
        }
      }

      let finalPos = resolvePosition(nextS, nextY);
      let range = type === 'moving' ? 1.8 + this.rng() * 0.8 : 0;

      // Controllo spazioLibero con ripieghi orizzontali e verticali
      // Salto massimo: 2,6 m (≈87% dell'apice) salvo dopo tenda/ventola, che lanciano più in alto.
      // Con 2,9 l'uscita dal Rifugio (sommità a 0,2) arrivava al 95% dell'apice.
      const rimbalzoAlto = this.lastMainType === 'awning' || this.lastMainType === 'fan';
      const maxMainY = this.highestY + (rimbalzoAlto ? 2.9 : 2.6) * gravBoost;
      let placed = false;
      for (let vTry = 0; vTry < 5; vTry++) {
        const offsets = [0, dir * 2.5, -dir * 2.5, dir * 4.2];
        let found = false;
        for (let hTry = 0; hTry < offsets.length; hTry++) {
          const candRawS = hTry === 0 ? nextS : wrapS(this.lastS + offsets[hTry]);
          const cand = resolvePosition(candRawS, nextY);
          const effHalf = cand.corner ? Math.max(1.15, width * 0.72) : halfWidth;
          if (type === 'moving') {
            let r = range;
            while (r >= 1.0 && !this.spazioLibero(cand.sPos, nextY, effHalf, r)) {
              r -= 0.25;
            }
            if (r >= 1.0) {
              range = r;
              finalPos = cand;
              found = true;
              break;
            }
          } else if (this.spazioLibero(cand.sPos, nextY, effHalf, 0)) {
            finalPos = cand;
            found = true;
            break;
          }
        }
        if (found) {
          placed = true;
          break;
        }
        if (nextY + 0.4 > maxMainY) break;
        nextY += 0.4;
      }

      if (!placed) {
        if (type === 'moving') {
          type = 'balcony';
          range = 0;
        }
        nextY = Math.min(nextY, maxMainY);
        finalPos = resolvePosition(nextS, nextY);
        const effHalf = finalPos.corner ? Math.max(1.15, width * 0.72) : halfWidth;
        for (let i = this.platforms.length - 1; i >= 0; i--) {
          const op = this.platforms[i];
          if (!op.isMainPath && !op.isStarter && Math.abs(op.y - nextY) < 1.6) {
            const opS = op.type === 'moving' ? op.baseS : op.s;
            const opR = op.type === 'moving' ? op.range : 0;
            if (Math.abs(shortestSDiff(finalPos.sPos, opS)) < effHalf + op.halfWidth + opR + 0.4) {
              this.scene.remove(op.group);
              this.disposeGroup(op.group);
              if (op.railMesh) this.scene.remove(op.railMesh);
              this.platforms.splice(i, 1);
            }
          }
        }
      }

      nextS = finalPos.sPos;
      const isCorner = finalPos.corner;
      const cornerIndex = finalPos.cIdx;

      const spawned = this.spawnPlatform({
        s: nextS,
        y: nextY,
        width,
        type,
        isCorner,
        cornerIndex,
        isMainPath: true,
        isRest,
        range,
        biomeId: biome.id,
      });
      if (tendaGarantita) {
        spawned.tendaIniziale = true;
        this.tendaInizialeFatta = true;
      }
      if (isRest) {
        this.ultimoRifugio = spawned;
        this.ultimoRifugioY = nextY;
        this.nextRestY = nextY + 25 + this.rng() * 10;
      }

      // Piattaforma alternativa occasionale sulla faccia successiva (+1)
      if (this.rng() < 0.25) {
        const altWidth = 1.85;
        const altHalf = altWidth * 0.5;
        const altFace = (Math.floor(wrapS(nextS) / FACE_WIDTH) + 1) % 4;
        const altS = this.clampInsideFace(
          altFace * FACE_WIDTH + 1.8 + this.rng() * 2.4,
          altHalf
        );
        const altY = nextY + (this.rng() - 0.5) * 0.45;
        let altType = pickWeightedType(biome.weights, this.rng);
        let altRange = altType === 'moving' ? 1.8 + this.rng() * 0.8 : 0;
        if (altType === 'moving') {
          while (altRange >= 1.0 && !this.spazioLibero(altS, altY, altHalf, altRange)) {
            altRange -= 0.25;
          }
          if (altRange < 1.0) {
            altType = 'balcony';
            altRange = 0;
          }
        }
        if (!this.hasAwningBelow(altS, altY) && this.spazioLibero(altS, altY, altHalf, altRange)) {
          this.spawnPlatform({
            s: altS,
            y: altY,
            width: altWidth,
            type: altType,
            isCorner: false,
            isMainPath: false,
            range: altRange,
            biomeId: biome.id,
          });
        }
      }

      this.highestY = nextY;
      this.lastS = nextS;
      this.lastIsCorner = isCorner;
      this.lastMainType = type;
    }
  }

  buildCornerGeometry(group, { armLen, depth, thickness, mat, detailMat, metalMat, mantMat, type, extra }) {
    if (type === 'awning') {
      const metalMesh = new THREE.Mesh(this.getCornerAwningMetalGeo(armLen, depth), metalMat);
      metalMesh.castShadow = true;
      metalMesh.receiveShadow = true;
      group.add(metalMesh);

      // Tela d'angolo a y 0,09 (spessore 0,1): sommità 0,14 = topOffset, fondo 0,04
      const telaMesh = new THREE.Mesh(this.getCornerSlabGeo(armLen, depth, 0.1, true), mat);
      telaMesh.position.y = CORNER_TELA_Y;
      telaMesh.castShadow = true;
      telaMesh.receiveShadow = true;
      group.add(telaMesh);

      const mantovana = new THREE.Mesh(this.getCornerAwningScallopGeo(armLen, depth), mantMat);
      mantovana.position.y = 0.1;
      group.add(mantovana);

      extra.telaMesh = telaMesh;
      extra.mantovana = mantovana;
      extra.mantovanaWave = 0;
      return;
    }

    if (type === 'fan') {
      const fanMesh = new THREE.Mesh(this.getCornerFanGeo(armLen, depth), [mat, detailMat]);
      fanMesh.castShadow = true;
      fanMesh.receiveShadow = true;
      group.add(fanMesh);

      const bladeMat = this.getSharedMat('blade', () => new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
      const blade = new THREE.Mesh(this.getBoxGeo(0.95, 0.05, 0.2), bladeMat);
      blade.position.set(TOWER_HALF + depth * 0.5, 0.08, TOWER_HALF + depth * 0.5);
      group.add(blade);
      extra.blade = blade;
      return;
    }

    if (type === 'blink') {
      const frameMat = this.getSharedMat('blink_frame', () =>
        this.makeMat({ color: 0x334155, roughness: 0.4, metalness: 0.5 })
      );
      const frameMesh = new THREE.Mesh(this.getCornerBlinkFrameGeo(armLen, depth), frameMat);
      frameMesh.castShadow = true;
      frameMesh.receiveShadow = true;
      group.add(frameMesh);

      const panelMesh = new THREE.Mesh(this.getCornerSlabGeo(armLen - 0.04, depth - 0.06, 0.18), mat);
      panelMesh.position.set(0.03, 0.04, 0.03);
      group.add(panelMesh);
      return;
    }
    if (type === 'fragile_awning') {
      const fragMesh = new THREE.Mesh(this.getCornerFragileSlabGeo(armLen, depth), mat);
      fragMesh.castShadow = true;
      fragMesh.receiveShadow = true;
      group.add(fragMesh);
      return;
    }

    const slabGeo =
      type === 'balcony'
        ? this.getCornerBalconySlabGeo(armLen, depth, thickness)
        : this.getCornerSlabGeo(armLen, depth, thickness);
    const slabMesh = new THREE.Mesh(slabGeo, mat);
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    group.add(slabMesh);

    if (type === 'balcony') {
      const railMat = this.getSharedMat('rail', () => this.makeMat({ color: 0x475569, roughness: 0.5 }));
      const railMesh = new THREE.Mesh(this.getCornerRailGeo(armLen, depth), railMat);
      group.add(railMesh);
    }
  }

  spawnPlatform({ s, y, width, type, isStarter = false, isCorner = false, cornerIndex = 0, isMainPath = true, isRest = false, range = null, biomeId = null }) {
    const group = new THREE.Group();
    const depth = 1.35;
    const thickness = 0.28;
    const extra = {};
    const resolvedBiomeId = biomeId || getBiomeForHeight(y).id;

    if (isCorner) {
      let mat;
      let detailMat = null;
      let metalMat = null;
      let mantMat = null;
      if (type === 'awning') {
        const pal = getAwningPalette(resolvedBiomeId);
        mat = this.getSharedMat(`awning_tela_${resolvedBiomeId}`, () =>
          this.makeMat({ map: this.getAwningTex(pal.stripeA, pal.stripeB), roughness: 0.55 })
        );
        metalMat = this.getSharedMat(`awning_metal_${resolvedBiomeId}`, () =>
          this.makeMat({ color: pal.metal, roughness: 0.45, metalness: 0.35 })
        );
        mantMat = this.getMantovanaMat(pal.stripeA);
        extra.phase = this.rng() * Math.PI * 2;
      } else if (type === 'fragile_awning') {
        const pal = getFragilePalette(resolvedBiomeId);
        mat = this.getSharedMat(`fragile_${resolvedBiomeId}`, () =>
          this.makeMat({
            map: this.getFragileTex(resolvedBiomeId),
            emissive: pal.emissive,
            emissiveIntensity: pal.emissiveIntensity,
            roughness: 0.92,
          })
        );
        extra.broken = false;
        extra.fragCol1 = pal.fragCol1;
        extra.fragCol2 = pal.fragCol2;
      } else if (type === 'fan') {
        const pal = getFanPalette(resolvedBiomeId);
        mat = this.getSharedMat(`fan_box_${resolvedBiomeId}`, () =>
          this.makeMat({ color: pal.box, roughness: pal.roughness, metalness: pal.metalness })
        );
        detailMat = this.getSharedMat(`fan_detail_${resolvedBiomeId}`, () =>
          this.makeMat({
            color: pal.detail,
            emissive: pal.detailEmissive,
            emissiveIntensity: pal.detailEmissiveIntensity,
            roughness: pal.detailRoughness,
            metalness: pal.detailMetalness,
          })
        );
        extra.phase = this.rng() * Math.PI * 2;
      } else if (type === 'blink') {
        mat = this.makeMat({
          map: this.blinkTex,
          color: 0x22d3ee,
          emissive: 0x0891b2,
          emissiveIntensity: 0.7,
          transparent: true,
          opacity: 1,
        });
        extra.mat = mat;
        extra.blinkClock = this.lastBlinkOffset;
        this.lastBlinkOffset = (this.lastBlinkOffset + 1.55) % 3.1;
        extra.graceTimer = 0;
        extra.solid = true;
      } else if (type === 'ice_glass') {
        mat = this.getSharedMat('corner_ice', () =>
          this.makeMat({
            color: 0xbae6fd,
            roughness: 0.08,
            metalness: 0.15,
            transparent: true,
            opacity: 0.82,
          })
        );
      } else {
        mat = this.getSharedMat('corner_balcony', () =>
          this.makeMat({ map: this.balconyTex, roughness: 0.8 })
        );
      }

      const inner = new THREE.Group();
      this.buildCornerGeometry(inner, {
        armLen: Math.max(1.05, width * 0.72),
        depth,
        thickness: type === 'awning' || type === 'fragile_awning' ? 0.22 : thickness,
        mat,
        detailMat,
        metalMat,
        mantMat,
        type,
        extra,
      });

      // Corner 1 is (+X, +Z) -> rotY = 0; Corner 2 -> +PI/2; Corner 3 -> +PI; Corner 0 -> -PI/2
      const rotMap = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
      inner.rotation.y = rotMap[cornerIndex];
      extra.visualGroup = inner;
      group.add(inner);
    } else {
      const biome = isRest ? getBiomeForHeight(y) : null;
      const refugeHeight = isRest ? altezzaRifugio(biome.gravityScale) : 0;
      if (isRest) {
        const theme = REFUGE_THEMES[biome.id] || REFUGE_THEMES.balconies;
        const structMat = this.getSharedMat(`refuge_struct_${biome.id}`, () =>
          this.makeMat({ color: theme.slab, roughness: 0.72, metalness: 0.1 })
        );
        const accentMat = this.getSharedMat(`refuge_accent_${biome.id}`, () =>
          this.makeMat({
            color: theme.accent,
            emissive: theme.accent,
            emissiveIntensity: 0.45,
            roughness: 0.35,
            metalness: 0.25,
          })
        );
        const refugeMesh = new THREE.Mesh(
          this.getRefugeGeo(width, depth, biome.id, refugeHeight),
          [structMat, accentMat]
        );
        refugeMesh.castShadow = true;
        refugeMesh.receiveShadow = true;
        group.add(refugeMesh);

        const elasticRoof = Boolean(varianti.tettoRifugioElastico);
        let roofMesh;
        if (elasticRoof) {
          const canopyHex = '#' + theme.canopy.toString(16).padStart(6, '0');
          const roofFabricMat = this.getSharedMat(`refuge_roof_elastic_${biome.id}`, () =>
            this.makeMat({ map: this.getAwningTex(canopyHex, '#fef3c7'), roughness: 0.6 })
          );
          const stitchMat = this.getSharedMat('refuge_roof_stitch', () =>
            this.makeMat({ color: 0xfef3c7, roughness: 0.5 })
          );
          roofMesh = new THREE.Mesh(
            this.getRefugeRoofGeo(width, depth, refugeHeight, true),
            [roofFabricMat, stitchMat]
          );
        } else {
          const roofMat = this.getSharedMat(`refuge_roof_${biome.id}`, () =>
            this.makeMat({ color: theme.canopy, roughness: 0.65 })
          );
          roofMesh = new THREE.Mesh(
            this.getRefugeRoofGeo(width, depth, refugeHeight, false),
            roofMat
          );
        }
        roofMesh.castShadow = true;
        roofMesh.receiveShadow = true;
        group.add(roofMesh);

        extra.roofMesh = roofMesh;
        extra.roofBounceAnim = 0;
        extra.refugeAccentColor = theme.accent;
        extra.tettoMezzaLarghezza = (width + RIFUGIO_SBALZO_TETTO) * 0.5;
        extra.tettoOffset =
          0.2 +
          refugeHeight +
          0.1 +
          0.1 * Math.cos(0.1) -
          (OFFSET_GIOCATORE - 0.68 - 0.05) * Math.sin(0.1);

        const cb = isColorblindMode();
        const embKey = cb ? 'refuge_emblema_cb' : 'refuge_emblema';
        const embMat = this.getSharedMat(embKey, () =>
          new THREE.MeshBasicMaterial({
            map: createEmblemaRifugioTexture(cb),
            alphaTest: 0.5,
          })
        );
        const embGeoKey = cb ? 'refuge_emb_geo_cb' : 'refuge_emb_geo';
        if (!this.geoCache[embGeoKey]) {
          const g = new THREE.PlaneGeometry(cb ? 1.2 : 1.0, cb ? 1.3 : 1.1);
          g.userData.shared = true;
          this.geoCache[embGeoKey] = g;
        }
        const emblema = new THREE.Mesh(this.geoCache[embGeoKey], embMat);
        emblema.position.set(0, 2.2, -depth * 0.5 + 0.03);
        group.add(emblema);

        extra.refugeBiomeId = biome.id;
        extra.refugeHeight = refugeHeight;
        extra.approachShown = false;
        extra.wasSheltered = false;
        extra.refugeBounceTimer = 0;
        if (this.debugShowRefugeZone) {
          const dbgMat = this.getSharedMat('refuge_dbg_wire', () =>
            new THREE.LineBasicMaterial({ color: 0x22d3ee })
          );
          const dbgWire = new THREE.LineSegments(
            this.getRefugeDebugZoneGeo(width, depth, refugeHeight),
            dbgMat
          );
          group.add(dbgWire);
          extra.refugeDebugWire = dbgWire;
          const resMat = this.getSharedMat('refuge_res_wire', () =>
            new THREE.LineBasicMaterial({ color: 0xe879f9 })
          );
          const resWire = new THREE.LineSegments(
            this.getRefugeDebugReservedGeo(width, refugeHeight),
            resMat
          );
          group.add(resWire);
          extra.refugeReservedWire = resWire;
        }
      } else if (type === 'balcony') {
        const slabMat = this.getSharedMat(isStarter ? 'balcony_starter' : 'balcony', () =>
          this.makeMat({
            map: this.balconyTex,
            color: isStarter ? 0xe2e8f0 : 0xffffff,
            roughness: 0.85,
          })
        );
        const meshMain = new THREE.Mesh(this.getBalconySlabGeo(width, depth, thickness), slabMat);
        meshMain.castShadow = true;
        meshMain.receiveShadow = true;
        group.add(meshMain);

        const railMat = this.getSharedMat('rail', () => this.makeMat({ color: 0x475569, roughness: 0.5 }));
        const railMesh = new THREE.Mesh(
          this.getBalconyRailGeo(width, depth, this.quality === 'high' && !isStarter),
          railMat
        );
        group.add(railMesh);
      } else if (type === 'awning') {
        const pal = getAwningPalette(resolvedBiomeId);
        const tentMat = this.getSharedMat(`awning_tela_${resolvedBiomeId}`, () =>
          this.makeMat({
            map: this.getAwningTex(pal.stripeA, pal.stripeB),
            roughness: 0.55,
          })
        );
        const metalMat = this.getSharedMat(`awning_metal_${resolvedBiomeId}`, () =>
          this.makeMat({
            color: pal.metal,
            roughness: 0.45,
            metalness: 0.35,
          })
        );
        const metalMesh = new THREE.Mesh(this.getAwningMetalGeo(width, depth), metalMat);
        metalMesh.castShadow = true;
        metalMesh.receiveShadow = true;
        group.add(metalMesh);

        const telaMesh = new THREE.Mesh(this.getAwningTelaGeo(width, depth), tentMat);
        telaMesh.castShadow = true;
        telaMesh.receiveShadow = true;
        group.add(telaMesh);

        // Mantovana smerlata lungo il rullo frontale (stesso colore delle righe, non emissiva)
        const mantovana = new THREE.Mesh(
          this.getAwningScallopGeo(width, depth),
          this.getMantovanaMat(pal.stripeA)
        );
        mantovana.position.set(0, 0.1, 0);
        group.add(mantovana);

        extra.telaMesh = telaMesh;
        extra.mantovana = mantovana;
        extra.mantovanaWave = 0;
        extra.phase = this.rng() * Math.PI * 2;
      } else if (type === 'fragile_awning') {
        const pal = getFragilePalette(resolvedBiomeId);
        const wornMat = this.getSharedMat(`fragile_${resolvedBiomeId}`, () =>
          this.makeMat({
            map: this.getFragileTex(resolvedBiomeId),
            emissive: pal.emissive,
            emissiveIntensity: pal.emissiveIntensity,
            roughness: 0.92,
          })
        );
        const fragMesh = new THREE.Mesh(this.getFragileSlabGeo(width, depth), wornMat);
        fragMesh.castShadow = true;
        fragMesh.receiveShadow = true;
        group.add(fragMesh);
        extra.broken = false;
        extra.fragCol1 = pal.fragCol1;
        extra.fragCol2 = pal.fragCol2;
      } else if (type === 'moving') {
        const liftMat = this.getSharedMat('moving', () =>
          this.makeMat({
            color: 0xd99b26,
            roughness: 0.48,
            metalness: 0.22,
          })
        );
        const meshMain = new THREE.Mesh(this.getMovingPlatformGeo(width, depth), liftMat);
        meshMain.castShadow = true;
        meshMain.receiveShadow = true;
        group.add(meshMain);

        const actualRange = range !== null ? range : 1.8 + this.rng() * 0.8;
        extra.baseS = s;
        extra.phase = this.rng() * Math.PI * 2;
        extra.speed = 1.2 + this.rng() * 0.6;
        extra.range = actualRange;

        // Rotaia orizzontale fissata al muro lungo il percorso
        const ws = wrapS(s);
        const face = Math.floor(ws / FACE_WIDTH);
        const local = ws - face * FACE_WIDTH;
        const leftExt = Math.min(actualRange + width * 0.5, Math.max(0.4, local - 0.05));
        const rightExt = Math.min(actualRange + width * 0.5, Math.max(0.4, FACE_WIDTH - local - 0.05));
        const railLen = Math.max(width, Math.round((leftExt + rightExt) * 5) / 5);
        const railCenterLocal = local + (rightExt - leftExt) * 0.5;
        const uRail = railCenterLocal - TOWER_HALF;
        const railOffset = 0.08;
        const railMat = this.getSharedMat('moving_rail', () =>
          this.makeMat({ color: 0x475569, roughness: 0.5, metalness: 0.45 })
        );
        const railMesh = new THREE.Mesh(this.getBoxGeo(railLen, 0.12, 0.1), railMat);
        if (face === 0) {
          railMesh.position.set(uRail, y + 0.04, TOWER_HALF + railOffset);
          railMesh.rotation.y = 0;
        } else if (face === 1) {
          railMesh.position.set(TOWER_HALF + railOffset, y + 0.04, -uRail);
          railMesh.rotation.y = Math.PI / 2;
        } else if (face === 2) {
          railMesh.position.set(-uRail, y + 0.04, -TOWER_HALF - railOffset);
          railMesh.rotation.y = Math.PI;
        } else {
          railMesh.position.set(-TOWER_HALF - railOffset, y + 0.04, uRail);
          railMesh.rotation.y = -Math.PI / 2;
        }
        this.scene.add(railMesh);
        extra.railMesh = railMesh;
      } else if (type === 'fan') {
        const pal = getFanPalette(resolvedBiomeId);
        const boxMat = this.getSharedMat(`fan_box_${resolvedBiomeId}`, () =>
          this.makeMat({ color: pal.box, roughness: pal.roughness, metalness: pal.metalness })
        );
        const detailMat = this.getSharedMat(`fan_detail_${resolvedBiomeId}`, () =>
          this.makeMat({
            color: pal.detail,
            emissive: pal.detailEmissive,
            emissiveIntensity: pal.detailEmissiveIntensity,
            roughness: pal.detailRoughness,
            metalness: pal.detailMetalness,
          })
        );
        const fanMesh = new THREE.Mesh(this.getFanGeo(width, depth), [boxMat, detailMat]);
        fanMesh.castShadow = true;
        fanMesh.receiveShadow = true;
        group.add(fanMesh);

        const bladeMat = this.getSharedMat('blade', () => new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
        const blade = new THREE.Mesh(this.getBoxGeo(width * 0.72, 0.05, 0.2), bladeMat);
        blade.position.y = 0.08;
        group.add(blade);
        extra.blade = blade;
        extra.phase = this.rng() * Math.PI * 2;
      } else if (type === 'blink') {
        const frameMat = this.getSharedMat('blink_frame', () =>
          this.makeMat({ color: 0x334155, roughness: 0.4, metalness: 0.5 })
        );
        const frameMesh = new THREE.Mesh(this.getBlinkFrameGeo(width, depth), frameMat);
        frameMesh.castShadow = true;
        frameMesh.receiveShadow = true;
        group.add(frameMesh);

        const neonMat = this.makeMat({
          map: this.blinkTex,
          color: 0x22d3ee,
          emissive: 0x0891b2,
          emissiveIntensity: 0.7,
          transparent: true,
          opacity: 1,
        });
        const panelMesh = new THREE.Mesh(this.getBoxGeo(width - 0.06, 0.18, depth - 0.06), neonMat);
        panelMesh.position.y = 0.04;
        group.add(panelMesh);
        extra.mat = neonMat;
        extra.blinkClock = this.lastBlinkOffset;
        this.lastBlinkOffset = (this.lastBlinkOffset + 1.55) % 3.1;
        extra.graceTimer = 0;
        extra.solid = true;
      } else if (type === 'ice_glass') {
        const glassMat = this.getSharedMat('ice_glass', () => {
          const mat = this.makeMat({
            color: 0xe0f2fe,
            roughness: 0.08,
            metalness: 0.25,
            transparent: true,
            opacity: 0.85,
          });
          if (this.quality !== 'low') {
            mat.onBeforeCompile = (shader) => {
              shader.fragmentShader = shader.fragmentShader.replace(
                '#include <dithering_fragment>',
                `
                float iceFresnel = pow(1.0 - abs(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0))), 2.0);
                gl_FragColor.rgb += vec3(0.75, 0.94, 1.0) * iceFresnel * 0.55;
                #include <dithering_fragment>
                `
              );
            };
          }
          return mat;
        });
        const glassMesh = new THREE.Mesh(this.getBoxGeo(width, 0.2, depth), glassMat);
        glassMesh.receiveShadow = true;
        group.add(glassMesh);

        // Bordo superiore ghiacciato molto chiaro (visibile in Bassa/Media/Alta)
        const rimMat = this.getSharedMat('ice_rim', () =>
          this.makeMat({ color: 0xffffff, emissive: 0xbae6fd, emissiveIntensity: 0.75 })
        );
        const rim = new THREE.Mesh(this.getBoxGeo(width + 0.04, 0.06, 0.1), rimMat);
        rim.position.set(0, 0.09, depth * 0.46);
        group.add(rim);
      }
    }

    const plat = {
      id: String(this.nextId++),
      s,
      y,
      width,
      halfWidth: isCorner ? Math.max(1.15, width * 0.72) : width * 0.5,
      topOffset: isRest ? 0.2 : 0.14,
      type,
      isCorner,
      isMainPath,
      isRest,
      group,
      bounceAnim: 0,
      ...extra,
    };

    this.syncTransform(plat);
    this.scene.add(group);
    // Inserimento ordinato per quota y (ricerca binaria)
    let lo = 0;
    let hi = this.platforms.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.platforms[mid].y <= plat.y) lo = mid + 1;
      else hi = mid;
    }
    this.platforms.splice(lo, 0, plat);
    return plat;
  }

  syncTransform(plat) {
    let awningSag = 0;
    if (plat.type === 'awning') {
      if (plat.bounceAnim > 0) {
        const elapsed = (1 - plat.bounceAnim) * 0.33;
        if (elapsed <= 0.08) {
          awningSag = -0.15 * Math.sin((elapsed / 0.08) * Math.PI * 0.5);
        } else {
          const t = (elapsed - 0.08) / 0.25;
          awningSag = isReducedMotion()
            ? -0.15 * (1 - t)
            : -0.15 * Math.cos(t * Math.PI * 1.5) * (1 - t);
        }
        if (isReducedMotion()) awningSag *= 0.5;
      }
      if (plat.telaMesh) plat.telaMesh.position.y = (plat.isCorner ? CORNER_TELA_Y : 0) + awningSag;
      if (plat.mantovana) plat.mantovana.position.y = 0.1 + (plat.mantovanaWave || 0) + awningSag;
    }

    if (plat.isCorner) {
      const yOff = plat.type === 'awning' ? 0 : -plat.bounceAnim * 0.25;
      plat.group.position.set(0, plat.y + yOff, 0);
      return;
    }

    if (plat.type === 'moving') {
      const tr = getPerimeterTransformInto(plat.s, 0.68, this._tmpApproachTr);
      plat.group.position.set(tr.x, plat.y - plat.bounceAnim * 0.25, tr.z);
      plat.group.rotation.y = tr.angle;
      return;
    }

    // Face-aligned static platform: strictly parallel to its wall face
    const face = Math.floor(wrapS(plat.s) / FACE_WIDTH);
    const local = wrapS(plat.s) - face * FACE_WIDTH;
    const u = local - TOWER_HALF;
    const offset = 0.68;
    let bounceOffset = -plat.bounceAnim * 0.25;
    if (plat.type === 'awning') {
      bounceOffset = 0;
    }
    const yPos = plat.y + bounceOffset;

    if (plat.isRest && plat.roofMesh) {
      let roofSag = 0;
      if (plat.roofBounceAnim > 0) {
        const elapsed = (1 - plat.roofBounceAnim) * 0.33;
        if (elapsed <= 0.08) {
          roofSag = -0.12 * Math.sin((elapsed / 0.08) * Math.PI * 0.5);
        } else {
          const t = (elapsed - 0.08) / 0.25;
          roofSag = isReducedMotion()
            ? -0.12 * (1 - t)
            : -0.12 * Math.cos(t * Math.PI * 1.5) * (1 - t);
        }
        if (isReducedMotion()) roofSag *= 0.5;
      }
      plat.roofMesh.position.y = roofSag;
    }

    if (face === 0) {
      plat.group.position.set(u, yPos, TOWER_HALF + offset);
      plat.group.rotation.y = 0;
    } else if (face === 1) {
      plat.group.position.set(TOWER_HALF + offset, yPos, -u);
      plat.group.rotation.y = Math.PI / 2;
    } else if (face === 2) {
      plat.group.position.set(-u, yPos, -TOWER_HALF - offset);
      plat.group.rotation.y = Math.PI;
    } else {
      plat.group.position.set(-TOWER_HALF - offset, yPos, u);
      plat.group.rotation.y = -Math.PI / 2;
    }
  }

  triggerStep(plat) {
    if (plat.type === 'awning') {
      plat.bounceAnim = 1.0;
    }
  }

  rompiFragile(plat) {
    if (!plat || plat.broken) return;
    plat.broken = true;
    plat.solid = false;
    plat.group.visible = false;
  }

  update(dt, time, cullBelowY, player = null) {
    this.worldTime += dt;
    for (let i = this.platforms.length - 1; i >= 0; i--) {
      const p = this.platforms[i];

      if (p.bounceAnim > 0) {
        p.bounceAnim = Math.max(
          0,
          p.bounceAnim - (p.type === 'awning' ? dt / 0.33 : dt * 5.5)
        );
      }

      if (p.type === 'awning' && p.mantovana) {
        p.mantovanaWave = isReducedMotion()
          ? 0
          : Math.sin(this.worldTime * 3.8 + (p.phase || 0)) * 0.025;
      }

      if (p.type === 'moving') {
        p.s = wrapS(p.baseS + Math.sin(this.worldTime * p.speed + p.phase) * p.range);
      }

      if (p.type === 'fan' && p.blade) {
        p.blade.rotation.y += dt * 14;
      }

      if (p.type === 'blink' && p.mat) {
        if (
          player &&
          !player.grounded &&
          player.vy <= 0 &&
          p.solid &&
          p.y + p.topOffset <= player.y &&
          player.y - (p.y + p.topOffset) <= 1.5 &&
          Math.abs(shortestSDiff(player.s, p.s)) <= p.halfWidth + 0.36
        ) {
          p.graceTimer = Math.max(p.graceTimer || 0, 0.25);
        }
        if (p.graceTimer > 0) {
          p.graceTimer = Math.max(0, p.graceTimer - dt);
        }
        const blinkScale = saveManager.data.settings.jumpAssist ? 1.35 : 1.0;
        const period = 3.1 * blinkScale;
        const solidEnd = 1.8 * blinkScale;
        const warnEnd = 2.3 * blinkScale;
        p.blinkClock = (p.blinkClock + dt) % period;
        if (p.graceTimer > 0 && p.blinkClock >= warnEnd) {
          p.blinkClock = warnEnd - 0.05;
        }

        const wasSolid = p.solid;
        const wasWarn = p.isWarnPhase || false;
        if (p.blinkClock < solidEnd) {
          // Fase 1: solida
          p.solid = true;
          p.isWarnPhase = false;
          p.mat.opacity = 0.95;
          p.mat.emissiveIntensity = 0.85;
        } else if (p.blinkClock < warnEnd) {
          // Fase 2: avviso (<= 2.5 Hz o fisso se Riduci lampeggi)
          p.solid = true;
          p.isWarnPhase = true;
          if (!wasWarn && player && Math.abs(player.y - p.y) < 3.5 && Math.abs(shortestSDiff(player.s, p.s)) < 4.0) {
            sound.blinkWarn();
          }
          if (isReducedFlashes()) {
            p.mat.opacity = 0.58;
            p.mat.emissiveIntensity = 0.6;
          } else {
            const flash = Math.sin(time * 14) > 0;
            p.mat.opacity = flash ? 0.95 : 0.32;
            p.mat.emissiveIntensity = flash ? 1.2 : 0.25;
          }
        } else {
          // Fase 3: non solida
          p.solid = false;
          p.isWarnPhase = false;
          if (wasSolid && player && Math.abs(player.y - p.y) < 4.5 && Math.abs(shortestSDiff(player.s, p.s)) < 4.5) {
            sound.blinkOff();
          }
          p.mat.opacity = 0.14;
          p.mat.emissiveIntensity = 0.05;
        }
      }

      if (p.isRest) {
        if (p.roofBounceAnim > 0) {
          p.roofBounceAnim = Math.max(0, p.roofBounceAnim - dt / 0.33);
        }
        const sheltered = Boolean(player && player.alRiparo && player.lastLandedPlat === p);
        if (sheltered && !p.wasSheltered && !isReducedMotion()) {
          p.refugeBounceTimer = 0.25;
        }
        p.wasSheltered = sheltered;
        if (p.refugeBounceTimer > 0) {
          p.refugeBounceTimer = Math.max(0, p.refugeBounceTimer - dt);
          const t = 1 - p.refugeBounceTimer / 0.25;
          p.group.scale.y = 1 + 0.04 * Math.sin(t * Math.PI);
        } else {
          p.group.scale.y = 1;
        }
        // Icona scudo di avvicinamento nella parte alta dello schermo (max 1 alla volta, 2 s)
        const camY = cullBelowY + 24;
        if (!p.approachShown && p.y >= camY + 3.5 && p.y <= camY + 11.5) {
          p.approachShown = true;
          this.approachPlat = p;
          this.approachTimer = 2.0;
        }
      }

      this.syncTransform(p);

      if (p.y < cullBelowY) {
        if (this.approachPlat === p) {
          this.approachPlat = null;
          this.approachTimer = 0;
        }
        this.scene.remove(p.group);
        this.disposeGroup(p.group);
        if (p.railMesh) this.scene.remove(p.railMesh);
        this.platforms.splice(i, 1);
      }
    }

    const activeRefugeBiome =
      player && player.alRiparo && player.lastLandedPlat?.isRest
        ? player.lastLandedPlat.refugeBiomeId || null
        : null;
    for (let k = 0; k < REFUGE_THEME_IDS.length; k++) {
      const bId = REFUGE_THEME_IDS[k];
      const mat = this.matCache[`refuge_accent_${bId}`];
      if (!mat) continue;
      const target = bId === activeRefugeBiome ? 1 : 0;
      const prev = this.refugeAccentGlow[bId] || 0;
      if (prev !== target) {
        const next = target > prev ? Math.min(1, prev + dt * 4) : Math.max(0, prev - dt * 4);
        this.refugeAccentGlow[bId] = next;
        mat.emissiveIntensity = 0.45 + next * 0.65;
      }
    }

    if (this.approachTimer > 0 && this.approachPlat) {
      this.approachTimer = Math.max(0, this.approachTimer - dt);
      if (!this.approachSprite) {
        const tex = createRefugeShieldTexture();
        const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
        this.approachSprite = new THREE.Sprite(mat);
        this.approachSprite.scale.set(0.95, 0.95, 1);
        this.approachSprite.renderOrder = 10;
        this.scene.add(this.approachSprite);
      }
      const ap = this.approachPlat;
      const tr = getPerimeterTransformInto(ap.s, 1.0, this._tmpApproachTr);
      const bob = isReducedMotion() ? 0 : Math.sin(time * 5.0) * 0.16;
      const h = ap.refugeHeight || 4.8;
      this.approachSprite.position.set(tr.x, ap.y + ap.topOffset + h + 0.75 + bob, tr.z);
      this.approachSprite.material.opacity = Math.min(1, this.approachTimer * 2);
      this.approachSprite.visible = this.approachTimer > 0;
    } else if (this.approachSprite) {
      this.approachSprite.visible = false;
    }

    if (varianti.bersaglio && this.bersaglioMesh) {
      const camY = cullBelowY + 24;
      const principiante = (saveManager.data?.stats?.gamesPlayed || 0) < 10;
      this.bersaglioMat.opacity = principiante ? 1.0 : 0.6;
      const offset = 0.68;
      let idx = 0;

      for (let i = 0; i < this.platforms.length && idx < 32; i++) {
        const p = this.platforms[i];
        if (p.broken) continue;
        if (p.type === 'awning' || p.type === 'fan') continue;
        if (p.type === 'blink' && !p.solid) continue;
        if (p.y < camY - 10 || p.y > camY + 18) continue;
        const r = raggioPerfetto(p);
        const yPos = p.y + p.topOffset + 0.012;
        if (p.isCorner) {
          if (idx + 2 > 32) break;
          idx = this.setFaceInstance(idx, p.s - r * 0.5, yPos, r, offset);
          idx = this.setFaceInstance(idx, p.s + r * 0.5, yPos, r, offset);
        } else if (p.type === 'moving') {
          const tr = getPerimeterTransformInto(p.s, offset, this._bersaglioTr);
          this._bersaglioDummy.position.set(tr.x, yPos, tr.z);
          this._bersaglioDummy.rotation.set(0, tr.angle, 0);
          this._bersaglioDummy.scale.set(2 * r, 1, 1.15);
          this._bersaglioDummy.updateMatrix();
          this.bersaglioMesh.setMatrixAt(idx++, this._bersaglioDummy.matrix);
        } else {
          idx = this.setFaceInstance(idx, p.s, yPos, 2 * r, offset);
        }
      }
      this.bersaglioMesh.count = idx;
      this.bersaglioMesh.visible = idx > 0;
      if (idx > 0) this.bersaglioMesh.instanceMatrix.needsUpdate = true;
    } else if (this.bersaglioMesh) {
      this.bersaglioMesh.visible = false;
    }

    // Striature corrente d'aria sopra le ventole (spente in Bassa e con Riduci movimento)
    if (this.fanAirMesh) {
      if (this.quality !== 'low' && !isReducedMotion()) {
        const camY = cullBelowY + 24;
        let airIdx = 0;
        for (let i = 0; i < this.platforms.length && airIdx < 24; i++) {
          const p = this.platforms[i];
          if (p.type !== 'fan' || p.broken) continue;
          if (p.y < camY - 10 || p.y > camY + 18) continue;
          for (let k = 0; k < 3 && airIdx < 24; k++) {
            const cycle = (this.worldTime * 1.7 + (p.phase || 0) + k * 0.33) % 1;
            const sOff = (k - 1) * (p.halfWidth * 0.45);
            const tr = getPerimeterTransformInto(p.s + sOff, 0.68, this._bersaglioTr);
            const yAir = p.y + p.topOffset + 0.15 + cycle * 1.05;
            const scaleY = Math.sin(cycle * Math.PI);
            this._bersaglioDummy.position.set(tr.x, yAir, tr.z);
            this._bersaglioDummy.rotation.set(0, tr.angle, 0);
            this._bersaglioDummy.scale.set(1, Math.max(0.05, scaleY), 1);
            this._bersaglioDummy.updateMatrix();
            this.fanAirMesh.setMatrixAt(airIdx++, this._bersaglioDummy.matrix);
          }
        }
        this.fanAirMesh.count = airIdx;
        this.fanAirMesh.visible = airIdx > 0;
        if (airIdx > 0) this.fanAirMesh.instanceMatrix.needsUpdate = true;
      } else {
        this.fanAirMesh.count = 0;
        this.fanAirMesh.visible = false;
      }
    }

    // Ombra di contatto sul muro per tutte le piattaforme (Media e Alta)
    if (this.wallShadowMesh) {
      if (this.quality !== 'low') {
        const camY = cullBelowY + 24;
        const wallOffset = 0.03;
        let wIdx = 0;

        for (let i = 0; i < this.platforms.length && wIdx < 48; i++) {
          const p = this.platforms[i];
          if (p.isRest || p.broken) continue;
          if (p.y < camY - 10 || p.y > camY + 18) continue;
          const yPos = p.y - 0.12;
          if (p.isCorner) {
            if (wIdx + 2 > 48) break;
            wIdx = this.setWallShadow(wIdx, p.s - p.halfWidth * 0.45, yPos, p.halfWidth * 0.9, wallOffset);
            wIdx = this.setWallShadow(wIdx, p.s + p.halfWidth * 0.45, yPos, p.halfWidth * 0.9, wallOffset);
          } else if (p.type === 'moving') {
            const tr = getPerimeterTransformInto(p.s, wallOffset, this._bersaglioTr);
            this._bersaglioDummy.position.set(tr.x, yPos, tr.z);
            this._bersaglioDummy.rotation.set(0, tr.angle, 0);
            this._bersaglioDummy.scale.set(p.width + 0.35, 0.55, 1);
            this._bersaglioDummy.updateMatrix();
            this.wallShadowMesh.setMatrixAt(wIdx++, this._bersaglioDummy.matrix);
          } else {
            wIdx = this.setWallShadow(wIdx, p.s, yPos, p.width + 0.35, wallOffset);
          }
        }
        this.wallShadowMesh.count = wIdx;
        this.wallShadowMesh.visible = wIdx > 0;
        if (wIdx > 0) this.wallShadowMesh.instanceMatrix.needsUpdate = true;
      } else {
        this.wallShadowMesh.count = 0;
        this.wallShadowMesh.visible = false;
      }
    }
  }

  // Istanza della fascia perfetta sulla faccia della torre; restituisce l'indice successivo.
  setFaceInstance(idx, sVal, yVal, scaleX, offset) {
    const ws = wrapS(sVal);
    const face = Math.floor(ws / FACE_WIDTH);
    const local = ws - face * FACE_WIDTH;
    const u = local - TOWER_HALF;
    let bx = 0;
    let bz = 0;
    let rotY = 0;
    if (face === 0) {
      bx = u;
      bz = TOWER_HALF + offset;
      rotY = 0;
    } else if (face === 1) {
      bx = TOWER_HALF + offset;
      bz = -u;
      rotY = Math.PI / 2;
    } else if (face === 2) {
      bx = -u;
      bz = -TOWER_HALF - offset;
      rotY = Math.PI;
    } else {
      bx = -TOWER_HALF - offset;
      bz = u;
      rotY = -Math.PI / 2;
    }
    this._bersaglioDummy.position.set(bx, yVal, bz);
    this._bersaglioDummy.rotation.set(0, rotY, 0);
    this._bersaglioDummy.scale.set(scaleX, 1, 1.15);
    this._bersaglioDummy.updateMatrix();
    this.bersaglioMesh.setMatrixAt(idx, this._bersaglioDummy.matrix);
    return idx + 1;
  }

  // Ombra di contatto sul muro; restituisce l'indice successivo.
  setWallShadow(wIdx, sVal, yVal, scaleX, wallOffset) {
    const ws = wrapS(sVal);
    const face = Math.floor(ws / FACE_WIDTH);
    const local = ws - face * FACE_WIDTH;
    const u = local - TOWER_HALF;
    let wx = 0;
    let wz = 0;
    let rotY = 0;
    if (face === 0) {
      wx = u;
      wz = TOWER_HALF + wallOffset;
      rotY = 0;
    } else if (face === 1) {
      wx = TOWER_HALF + wallOffset;
      wz = -u;
      rotY = Math.PI / 2;
    } else if (face === 2) {
      wx = -u;
      wz = -TOWER_HALF - wallOffset;
      rotY = Math.PI;
    } else {
      wx = -TOWER_HALF - wallOffset;
      wz = u;
      rotY = -Math.PI / 2;
    }
    this._bersaglioDummy.position.set(wx, yVal, wz);
    this._bersaglioDummy.rotation.set(0, rotY, 0);
    this._bersaglioDummy.scale.set(scaleX, 0.55, 1);
    this._bersaglioDummy.updateMatrix();
    this.wallShadowMesh.setMatrixAt(wIdx, this._bersaglioDummy.matrix);
    return wIdx + 1;
  }

  setDebugShowRefugeZone(enabled) {
    this.debugShowRefugeZone = Boolean(enabled);
    for (let i = 0; i < this.platforms.length; i++) {
      const p = this.platforms[i];
      if (!p.isRest) continue;
      if (this.debugShowRefugeZone && !p.refugeDebugWire) {
        const dbgMat = this.getSharedMat('refuge_dbg_wire', () =>
          new THREE.LineBasicMaterial({ color: 0x22d3ee })
        );
        const refugeHeight = p.refugeHeight || altezzaRifugio(getBiomeForHeight(p.y).gravityScale);
        const dbgWire = new THREE.LineSegments(
          this.getRefugeDebugZoneGeo(p.width, 1.45, refugeHeight),
          dbgMat
        );
        p.group.add(dbgWire);
        p.refugeDebugWire = dbgWire;
        const resMat = this.getSharedMat('refuge_res_wire', () =>
          new THREE.LineBasicMaterial({ color: 0xe879f9 })
        );
        const resWire = new THREE.LineSegments(
          this.getRefugeDebugReservedGeo(p.width, refugeHeight),
          resMat
        );
        p.group.add(resWire);
        p.refugeReservedWire = resWire;
      } else if (p.refugeDebugWire) {
        p.refugeDebugWire.visible = this.debugShowRefugeZone;
        if (p.refugeReservedWire) p.refugeReservedWire.visible = this.debugShowRefugeZone;
      }
    }
  }
}
