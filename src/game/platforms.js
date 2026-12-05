import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  FACE_WIDTH,
  PERIMETER,
  TOWER_HALF,
  REFUGE_SIDE_MARGIN,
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
  createFragileAwningTexture,
  createBlinkStripeTexture,
  createRefugeShieldTexture,
  createFasciaPerfettaTexture,
} from './pixelTextures.js';
import { saveManager, isReducedFlashes, isReducedMotion, isColorblindMode } from './save.js';
import { sound } from './audio.js';
import { varianti } from './varianti.js';
import { raggioPerfetto } from './perfetto.js';

const AWNING_COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#ec4899'];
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
    slab: 0xc26a4a,
    accent: 0xfbbf24,
    canopy: 0x15803d,
    canopyLit: 0x4ade80,
    canopyOpacity: 0.48,
    style: 'pergola',
  },
  awnings: {
    slab: 0xd6d3d1,
    accent: 0xfef08a,
    canopy: 0xef4444,
    canopyLit: 0xfca5a5,
    canopyOpacity: 0.56,
    style: 'awning',
  },
  industrial: {
    slab: 0x78350f,
    accent: 0xfacc15,
    canopy: 0xf97316,
    canopyLit: 0xfdba74,
    canopyOpacity: 0.45,
    style: 'scaffold',
  },
  neon: {
    slab: 0x1e293b,
    accent: 0x38bdf8,
    canopy: 0x7dd3fc,
    canopyLit: 0xe0f2fe,
    canopyOpacity: 0.34,
    style: 'glass',
  },
  stratosphere: {
    slab: 0x334155,
    accent: 0xe879f9,
    canopy: 0xc084fc,
    canopyLit: 0xf5d0fe,
    canopyOpacity: 0.35,
    style: 'dome',
  },
  storm: {
    slab: 0x334155,
    accent: 0x60a5fa,
    canopy: 0x93c5fd,
    canopyLit: 0xdbeafe,
    canopyOpacity: 0.36,
    style: 'dome',
  },
  volcano: {
    slab: 0x291512,
    accent: 0xf97316,
    canopy: 0xea580c,
    canopyLit: 0xfdba74,
    canopyOpacity: 0.44,
    style: 'arch',
  },
  garden: {
    slab: 0x4d7c0f,
    accent: 0xfde047,
    canopy: 0xf472b6,
    canopyLit: 0xfbcfe8,
    canopyOpacity: 0.46,
    style: 'pergola',
  },
};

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
    this.highestY = 0;
    this.lastS = 3.0;
    this.lastIsCorner = false;
    this.ultimoRifugio = null;
    this.ultimoRifugioY = -Infinity;
    this.worldTime = 0;
    this.lastMainType = 'balcony';
    this.lastBlinkOffset = 0;
    this.nextId = 1;
    this.seed = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;
    this.rng = mulberry32(this.seed);
    this.balconyTex = createBrickTexture('#f1e5d6', 'rgba(0,0,0,0.2)', 2, 1);
    this.awningTexCache = {};
    this.fragileAwningTex = createFragileAwningTexture('#57534e', '#44403c');
    this.blinkTex = createBlinkStripeTexture('#0891b2', '#67e8f9');
    this.geoCache = {};
    this.matCache = {};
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
    this.bersaglioMesh.count = 0;
    this.bersaglioMesh.visible = false;
    this.scene.add(this.bersaglioMesh);
    this._bersaglioDummy = new THREE.Object3D();
    this._bersaglioTr = {};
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

  getAwningScallopGeo(width, depth) {
    const key = `scallop_${width.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const parts = [];
      const bar = new THREE.BoxGeometry(width + 0.04, 0.06, 0.1);
      bar.translate(0, -0.04, depth * 0.54);
      parts.push(bar);
      const teeth = Math.max(4, Math.floor(width / 0.35));
      const tw = (width * 0.92) / teeth;
      for (let i = 0; i < teeth; i++) {
        const tx = -width * 0.46 + tw * (i + 0.5);
        const tooth = new THREE.BoxGeometry(tw * 0.65, 0.09, 0.08);
        tooth.translate(tx, -0.1, depth * 0.54);
        parts.push(tooth);
      }
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getCornerSlabGeo(armLen, depth, thickness) {
    const key = `cslab_${armLen.toFixed(2)}_${depth.toFixed(2)}_${thickness.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const span = armLen + depth;
      const armZ = new THREE.BoxGeometry(span, thickness, depth);
      armZ.translate(TOWER_HALF + (depth - armLen) * 0.5, 0, TOWER_HALF + depth * 0.5);
      const armX = new THREE.BoxGeometry(depth, thickness, armLen);
      armX.translate(TOWER_HALF + depth * 0.5, 0, TOWER_HALF - armLen * 0.5);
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

  getRefugeGeo(width, depth, colorblind = false, biomeId = 'balconies', refugeHeight = altezzaRifugio(1.0)) {
    const key = `refuge_${biomeId}_${width.toFixed(2)}_${depth.toFixed(2)}_${refugeHeight.toFixed(2)}_${colorblind ? 1 : 0}_${this.quality === 'high' ? 'h' : 'l'}`;
    if (!this.geoCache[key]) {
      const structParts = [];
      const accentParts = [];
      const topY = 0.2 + refugeHeight;
      const roofW = width + REFUGE_SIDE_MARGIN * 2;
      const roofD = depth + 0.4;

      // Lastra principale (spessore 0.4 m totale: 0.32 sopra + 0.08 sotto)
      const slab = new THREE.BoxGeometry(width, 0.32, depth);
      slab.translate(0, 0.04, 0);
      structParts.push(slab);

      const under = new THREE.BoxGeometry(width - 0.08, 0.08, depth - 0.08);
      under.translate(0, -0.16, 0);
      structParts.push(under);

      // 4 montanti sottili ai lati per sorreggere la copertura senza coprire il personaggio
      const postX = width * 0.5 + REFUGE_SIDE_MARGIN * 0.5;
      const postZ = depth * 0.42;
      for (const sx of [-postX, postX]) {
        for (const sz of [-postZ, postZ]) {
          const post = new THREE.BoxGeometry(0.07, refugeHeight, 0.07);
          post.translate(sx, 0.2 + refugeHeight * 0.5, sz);
          structParts.push(post);
        }
      }

      // Telaio superiore della copertura
      const roofFront = new THREE.BoxGeometry(roofW + 0.06, 0.09, 0.09);
      roofFront.translate(0, topY, roofD * 0.5 + 0.05);
      structParts.push(roofFront);
      const roofBack = new THREE.BoxGeometry(roofW + 0.06, 0.09, 0.09);
      roofBack.translate(0, topY, -roofD * 0.5 + 0.05);
      structParts.push(roofBack);
      for (const sx of [-roofW * 0.5, roofW * 0.5]) {
        const sideBeam = new THREE.BoxGeometry(0.09, 0.09, roofD);
        sideBeam.translate(sx, topY, 0.05);
        structParts.push(sideBeam);
      }

      // Bordo luminoso in cima e sui lati della lastra
      const frontTrim = new THREE.BoxGeometry(width + 0.08, 0.09, 0.09);
      frontTrim.translate(0, 0.16, depth * 0.5);
      accentParts.push(frontTrim);

      const roofAccent = new THREE.BoxGeometry(roofW + 0.08, 0.05, 0.06);
      roofAccent.translate(0, topY + 0.05, roofD * 0.5 + 0.07);
      accentParts.push(roofAccent);

      // Dettaglio tematizzato per qualità Alta
      if (this.quality === 'high') {
        if (biomeId === 'balconies' || biomeId === 'garden') {
          const lantern = new THREE.BoxGeometry(0.18, 0.22, 0.18);
          lantern.translate(-postX, 0.42, postZ);
          accentParts.push(lantern);
        } else if (biomeId === 'stratosphere' || biomeId === 'storm') {
          const rod = new THREE.BoxGeometry(0.05, 0.45, 0.05);
          rod.translate(postX, topY + 0.25, 0.05);
          structParts.push(rod);
          const tip = new THREE.BoxGeometry(0.1, 0.1, 0.1);
          tip.translate(postX, topY + 0.5, 0.05);
          accentParts.push(tip);
        } else if (biomeId === 'volcano') {
          const brazier = new THREE.BoxGeometry(0.24, 0.18, 0.24);
          brazier.translate(-postX, 0.3, postZ);
          structParts.push(brazier);
          const ember = new THREE.BoxGeometry(0.18, 0.1, 0.18);
          ember.translate(-postX, 0.42, postZ);
          accentParts.push(ember);
        }
      }

      // Sagoma scudo sul fronte (più grande e con contorno scuro se Colori distinguibili)
      const sc = colorblind ? 1.35 : 1.0;
      const zFront = depth * 0.52;
      if (colorblind) {
        const bgTop = new THREE.BoxGeometry(0.42 * sc, 0.22 * sc, 0.04);
        bgTop.translate(0, 0.03, zFront - 0.01);
        structParts.push(bgTop);
        const bgTip = new THREE.BoxGeometry(0.24 * sc, 0.14 * sc, 0.04);
        bgTip.translate(0, -0.11 * sc, zFront - 0.01);
        structParts.push(bgTip);
      }
      const shTop = new THREE.BoxGeometry(0.34 * sc, 0.18 * sc, 0.06);
      shTop.translate(0, 0.03, zFront);
      accentParts.push(shTop);
      const shTip = new THREE.BoxGeometry(0.18 * sc, 0.11 * sc, 0.06);
      shTip.translate(0, -0.09 * sc, zFront);
      accentParts.push(shTip);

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

  getRefugeCanopyGeo(width, depth, refugeHeight = altezzaRifugio(1.0), biomeId = 'balconies') {
    const theme = REFUGE_THEMES[biomeId] || REFUGE_THEMES.balconies;
    const style = theme.style;
    const key = `refuge_canopy_${style}_${width.toFixed(2)}_${depth.toFixed(2)}_${refugeHeight.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const w = width + REFUGE_SIDE_MARGIN * 2;
      const d = depth + 0.4;
      const topY = 0.2 + refugeHeight;
      const parts = [];

      if (style === 'pergola') {
        const count = 6;
        const step = w / count;
        for (let i = 0; i < count; i++) {
          const slat = new THREE.BoxGeometry(step * 0.55, 0.07, d);
          slat.translate(-w * 0.5 + step * (i + 0.5), topY + 0.04, 0.05);
          parts.push(slat);
        }
      } else if (style === 'awning') {
        const roof = new THREE.BoxGeometry(w, 0.08, d);
        roof.translate(0, topY + 0.04, 0.05);
        parts.push(roof);
        const valance = new THREE.BoxGeometry(w, 0.22, 0.06);
        valance.translate(0, topY - 0.08, d * 0.5 + 0.05);
        parts.push(valance);
      } else if (style === 'dome' || style === 'arch') {
        const baseCap = new THREE.BoxGeometry(w, 0.07, d);
        baseCap.translate(0, topY + 0.02, 0.05);
        parts.push(baseCap);
        const upperCap = new THREE.BoxGeometry(w * 0.72, 0.14, d * 0.72);
        upperCap.translate(0, topY + 0.12, 0.05);
        parts.push(upperCap);
      } else {
        // glass / scaffold
        const panel = new THREE.BoxGeometry(w, 0.07, d);
        panel.translate(0, topY + 0.03, 0.05);
        parts.push(panel);
      }

      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      merged.userData.shared = true;
      this.geoCache[key] = merged;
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

  getAwningTex(hexColor) {
    if (!this.awningTexCache[hexColor]) {
      this.awningTexCache[hexColor] = createStripeTexture(hexColor, '#ffffff');
    }
    return this.awningTexCache[hexColor];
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
    }
    this.platforms = [];
    if (this.bersaglioMesh) {
      this.bersaglioMesh.count = 0;
      this.bersaglioMesh.visible = false;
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
      if (this.isBeginner && this.highestY < 40) {
        type = 'balcony';
      } else if (this.highestY < 15 && type === 'moving') {
        type = 'balcony';
      }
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
      const minWidth = 1.45 - lateDiff * 0.15;
      const assistBonus = saveManager.data.settings.jumpAssist ? 0.35 : 0;
      const computeWidth = (restFlag, t) =>
        (restFlag
          ? 3.4
          : this.isBeginner && this.highestY < 40
            ? 2.8
            : Math.max(
                minWidth,
                (t === 'balcony' ? 2.2 : 2.0) + earlyBonus - difficulty * 0.35 - lateDiff * 0.2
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

        if (type !== 'moving') {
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
            type = pickWeightedType(biome.weights, this.rng);
            if (this.isBeginner && this.highestY < 40) type = 'balcony';
            else if (this.highestY < 15 && type === 'moving') type = 'balcony';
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
      const maxMainY = this.highestY + 2.9 * gravBoost;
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
      });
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
          });
        }
      }

      this.highestY = nextY;
      this.lastS = nextS;
      this.lastIsCorner = isCorner;
      this.lastMainType = type;
    }
  }

  buildCornerGeometry(group, { armLen, depth, thickness, mat, type, extra }) {
    const slabMesh = new THREE.Mesh(this.getCornerSlabGeo(armLen, depth, thickness), mat);
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    group.add(slabMesh);

    if (type === 'balcony') {
      const railMat = this.getSharedMat('rail', () => this.makeMat({ color: 0x475569, roughness: 0.5 }));
      const railMesh = new THREE.Mesh(this.getCornerRailGeo(armLen, depth), railMat);
      group.add(railMesh);
    } else if (type === 'awning' || type === 'fragile_awning') {
      const stripeMat = this.getSharedMat('stripe', () => this.makeMat({ color: 0xffffff, roughness: 0.5 }));
      const stripe = new THREE.Mesh(this.getBoxGeo(depth + 0.02, thickness + 0.02, depth + 0.02), stripeMat);
      stripe.position.set(TOWER_HALF + depth * 0.5, 0, TOWER_HALF + depth * 0.5);
      group.add(stripe);
    } else if (type === 'fan') {
      const bladeMat = this.getSharedMat('blade', () => new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
      const blade = new THREE.Mesh(
        this.getBoxGeo(0.95, 0.06, 0.22),
        bladeMat
      );
      blade.position.set(TOWER_HALF + depth * 0.5, 0.2, TOWER_HALF + depth * 0.5);
      group.add(blade);
      extra.blade = blade;
    }
  }

  spawnPlatform({ s, y, width, type, isStarter = false, isCorner = false, cornerIndex = 0, isMainPath = true, isRest = false, range = null }) {
    const group = new THREE.Group();
    const depth = 1.35;
    const thickness = 0.28;
    const extra = {};

    if (isCorner) {
      let mat;
      if (type === 'awning') {
        const hex = AWNING_COLORS[Math.floor(this.rng() * AWNING_COLORS.length)];
        mat = new THREE.MeshStandardMaterial({ map: this.getAwningTex(hex), roughness: 0.65 });
        extra.phase = this.rng() * Math.PI * 2;
      } else if (type === 'fragile_awning') {
        mat = new THREE.MeshStandardMaterial({
          map: this.fragileAwningTex,
          color: 0xd6d3d1,
          roughness: 0.95,
        });
        extra.broken = false;
      } else if (type === 'fan') {
        mat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.35, metalness: 0.25 });
      } else if (type === 'blink') {
        mat = new THREE.MeshStandardMaterial({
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
        mat = new THREE.MeshStandardMaterial({
          color: 0xbae6fd,
          roughness: 0.08,
          metalness: 0.15,
          transparent: true,
          opacity: 0.82,
        });
      } else {
        mat = new THREE.MeshStandardMaterial({ map: this.balconyTex, roughness: 0.8 });
      }

      const inner = new THREE.Group();
      this.buildCornerGeometry(inner, {
        armLen: Math.max(1.05, width * 0.72),
        depth,
        thickness: type === 'awning' || type === 'fragile_awning' ? 0.22 : thickness,
        mat,
        type,
        extra,
      });

      // Corner 1 is (+X, +Z) -> rotY = 0; Corner 2 -> +PI/2; Corner 3 -> +PI; Corner 0 -> -PI/2
      const rotMap = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
      inner.rotation.y = rotMap[cornerIndex];
      if (type === 'fragile_awning') {
        inner.rotation.z = 0.06; // Visibly sagging/damaged corner
      }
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
            emissiveIntensity: 0.4,
            roughness: 0.35,
            metalness: 0.25,
          })
        );
        const refugeMesh = new THREE.Mesh(
          this.getRefugeGeo(width, depth, isColorblindMode(), biome.id, refugeHeight),
          [structMat, accentMat]
        );
        refugeMesh.castShadow = true;
        refugeMesh.receiveShadow = true;
        group.add(refugeMesh);

        const canopyMat = new THREE.MeshBasicMaterial({
          color: theme.canopy,
          transparent: true,
          opacity: theme.canopyOpacity,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const canopyMesh = new THREE.Mesh(
          this.getRefugeCanopyGeo(width, depth, refugeHeight, biome.id),
          canopyMat
        );
        group.add(canopyMesh);
        extra.refugeCol = canopyMesh;
        extra.refugeCanopyMat = canopyMat;
        extra.refugeTheme = theme;
        extra.refugeLitLerp = 0;
        extra.refugeHeight = refugeHeight;
        extra.approachShown = false;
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
        const meshMain = new THREE.Mesh(this.getBoxGeo(width, thickness, depth), slabMat);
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
        const hex = AWNING_COLORS[Math.floor(this.rng() * AWNING_COLORS.length)];
        const tentMat = this.getSharedMat(`awning_${hex}`, () =>
          this.makeMat({
            map: this.getAwningTex(hex),
            roughness: 0.55,
          })
        );
        const visualGroup = new THREE.Group();
        const meshMain = new THREE.Mesh(this.getBoxGeo(width, 0.24, depth * 1.08), tentMat);
        meshMain.rotation.x = 0.14;
        meshMain.castShadow = true;
        meshMain.receiveShadow = true;
        visualGroup.add(meshMain);

        // Bordo smerlato lungo il fronte della tenda
        const trimMat = this.getSharedMat('awning_trim', () =>
          this.makeMat({ color: 0xfef08a, emissive: 0xfacc15, emissiveIntensity: 0.2 })
        );
        const trim = new THREE.Mesh(this.getAwningScallopGeo(width, depth), trimMat);
        visualGroup.add(trim);

        group.add(visualGroup);
        extra.visualGroup = visualGroup;
        extra.phase = this.rng() * Math.PI * 2;
      } else if (type === 'fragile_awning') {
        const wornMat = this.getSharedMat('fragile_awning', () =>
          this.makeMat({
            map: this.fragileAwningTex,
            color: 0x78716c,
            roughness: 0.95,
          })
        );
        const visualGroup = new THREE.Group();
        const halfW = width * 0.44;
        const halfGeo = this.getBoxGeo(halfW, 0.18, depth * 1.04);
        const leftHalf = new THREE.Mesh(halfGeo, wornMat);
        leftHalf.position.set(-halfW * 0.58, -0.02, 0);
        leftHalf.rotation.set(0.24, 0, -0.09);
        leftHalf.castShadow = true;

        const rightHalf = new THREE.Mesh(halfGeo, wornMat);
        rightHalf.position.set(halfW * 0.58, -0.04, 0);
        rightHalf.rotation.set(0.26, 0, 0.11);
        rightHalf.castShadow = true;

        visualGroup.add(leftHalf, rightHalf);
        group.add(visualGroup);
        extra.visualGroup = visualGroup;
        extra.broken = false;
      } else if (type === 'moving') {
        const liftMat = this.getSharedMat('moving', () =>
          this.makeMat({
            color: 0xf59e0b,
            roughness: 0.4,
            metalness: 0.2,
          })
        );
        const meshMain = new THREE.Mesh(this.getBoxGeo(width, 0.24, depth), liftMat);
        meshMain.castShadow = true;
        meshMain.receiveShadow = true;
        group.add(meshMain);

        extra.baseS = s;
        extra.phase = this.rng() * Math.PI * 2;
        extra.speed = 1.2 + this.rng() * 0.6;
        extra.range = range !== null ? range : 1.8 + this.rng() * 0.8;
      } else if (type === 'fan') {
        const boxMat = this.getSharedMat('fan_box', () =>
          this.makeMat({
            color: 0x38bdf8,
            roughness: 0.35,
            metalness: 0.25,
          })
        );
        group.add(new THREE.Mesh(this.getBoxGeo(width, 0.32, depth), boxMat));

        const bladeMat = this.getSharedMat('blade', () => new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
        const blade = new THREE.Mesh(this.getBoxGeo(width * 0.7, 0.06, 0.22), bladeMat);
        blade.position.y = 0.2;
        group.add(blade);
        extra.blade = blade;
      } else if (type === 'blink') {
        const neonMat = this.makeMat({
          map: this.blinkTex,
          color: 0x22d3ee,
          emissive: 0x0891b2,
          emissiveIntensity: 0.7,
          transparent: true,
          opacity: 1,
        });
        group.add(new THREE.Mesh(this.getBoxGeo(width, 0.22, depth), neonMat));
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

        // Ombra di contatto sul muro della torre per staccare la cornice dalla facciata
        const shadowMat = this.getSharedMat('ice_wall_shadow', () =>
          new THREE.MeshBasicMaterial({ color: 0x020617, transparent: true, opacity: 0.55 })
        );
        const wallShadow = new THREE.Mesh(this.getBoxGeo(width + 0.06, 0.12, 0.06), shadowMat);
        wallShadow.position.set(0, -0.1, -depth * 0.48);
        group.add(wallShadow);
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
    if (plat.isCorner) {
      plat.group.position.set(0, plat.y - plat.bounceAnim * 0.25, 0);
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
    const yPos = plat.y - plat.bounceAnim * 0.25;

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
        p.bounceAnim = Math.max(0, p.bounceAnim - dt * 5.5);
      }

      if (p.type === 'awning' && p.visualGroup) {
        const pulse = Math.sin(this.worldTime * 5.2 + (p.phase || 0));
        p.visualGroup.position.y = pulse * 0.05;
        p.visualGroup.scale.y = 1 + pulse * 0.12;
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

      if (p.isRest && p.refugeCanopyMat && p.refugeTheme) {
        const targetLit = player && player.alRiparo && player.lastLandedPlat === p ? 1 : 0;
        const prevLerp = p.refugeLitLerp || 0;
        if (prevLerp !== targetLit) {
          const step = dt * 4; // 0,25 s di transizione
          p.refugeLitLerp =
            targetLit > prevLerp
              ? Math.min(1, prevLerp + step)
              : Math.max(0, prevLerp - step);
          const t = p.refugeLitLerp;
          const th = p.refugeTheme;
          p.refugeCanopyMat.opacity = th.canopyOpacity + t * Math.min(0.32, 0.85 - th.canopyOpacity);
          this._tmpColorA.setHex(th.canopy);
          this._tmpColorB.setHex(th.canopyLit);
          p.refugeCanopyMat.color.copy(this._tmpColorA).lerp(this._tmpColorB, t);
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
        this.platforms.splice(i, 1);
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
      const setFaceInstance = (sVal, yVal, scaleX) => {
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
        this.bersaglioMesh.setMatrixAt(idx++, this._bersaglioDummy.matrix);
      };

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
          setFaceInstance(p.s - r * 0.5, yPos, r);
          setFaceInstance(p.s + r * 0.5, yPos, r);
        } else if (p.type === 'moving') {
          const tr = getPerimeterTransformInto(p.s, offset, this._bersaglioTr);
          this._bersaglioDummy.position.set(tr.x, yPos, tr.z);
          this._bersaglioDummy.rotation.set(0, tr.angle, 0);
          this._bersaglioDummy.scale.set(2 * r, 1, 1.15);
          this._bersaglioDummy.updateMatrix();
          this.bersaglioMesh.setMatrixAt(idx++, this._bersaglioDummy.matrix);
        } else {
          setFaceInstance(p.s, yPos, 2 * r);
        }
      }
      this.bersaglioMesh.count = idx;
      this.bersaglioMesh.visible = idx > 0;
      if (idx > 0) this.bersaglioMesh.instanceMatrix.needsUpdate = true;
    } else if (this.bersaglioMesh) {
      this.bersaglioMesh.visible = false;
    }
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
