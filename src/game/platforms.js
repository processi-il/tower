import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FACE_WIDTH, PERIMETER, TOWER_HALF, getPerimeterTransform, shortestSDiff, wrapS } from './towerMath.js';
import {
  createBrickTexture,
  createStripeTexture,
  createFragileAwningTexture,
  createBlinkStripeTexture,
} from './pixelTextures.js';
import { saveManager, isReducedFlashes, isReducedMotion, isColorblindMode } from './save.js';
import { sound } from './audio.js';

const AWNING_COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#ec4899'];
const RISKY_TYPES = new Set(['fragile_awning', 'blink', 'moving']);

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
    this.highestY = 0;
    this.lastS = 3.0;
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

  getRefugeGeo(width, depth, colorblind = false) {
    const key = `refuge_${width.toFixed(2)}_${depth.toFixed(2)}_${colorblind ? 1 : 0}`;
    if (!this.geoCache[key]) {
      const tealParts = [];
      const goldParts = [];
      const darkParts = [];

      // Lastra principale verde acqua (spessore 0.4 m totale: 0.32 sopra + 0.08 sotto)
      const slab = new THREE.BoxGeometry(width, 0.32, depth);
      slab.translate(0, 0.04, 0);
      tealParts.push(slab);

      const under = new THREE.BoxGeometry(width, 0.08, depth);
      under.translate(0, -0.16, 0);
      darkParts.push(under);

      // Bordo dorato su fronte e lati
      const frontTrim = new THREE.BoxGeometry(width + 0.08, 0.1, 0.1);
      frontTrim.translate(0, 0.16, depth * 0.5);
      goldParts.push(frontTrim);

      const leftTrim = new THREE.BoxGeometry(0.1, 0.1, depth + 0.06);
      leftTrim.translate(-width * 0.5, 0.16, 0);
      goldParts.push(leftTrim);

      const rightTrim = new THREE.BoxGeometry(0.1, 0.1, depth + 0.06);
      rightTrim.translate(width * 0.5, 0.16, 0);
      goldParts.push(rightTrim);

      // Sagoma scudo sul fronte (più grande e con contorno se Colori distinguibili)
      const sc = colorblind ? 1.35 : 1.0;
      const zFront = depth * 0.52;
      if (colorblind) {
        const bgTop = new THREE.BoxGeometry(0.42 * sc, 0.22 * sc, 0.04);
        bgTop.translate(0, 0.03, zFront - 0.01);
        darkParts.push(bgTop);
        const bgTip = new THREE.BoxGeometry(0.24 * sc, 0.14 * sc, 0.04);
        bgTip.translate(0, -0.11 * sc, zFront - 0.01);
        darkParts.push(bgTip);
      }
      const shTop = new THREE.BoxGeometry(0.34 * sc, 0.18 * sc, 0.06);
      shTop.translate(0, 0.03, zFront);
      goldParts.push(shTop);
      const shTip = new THREE.BoxGeometry(0.18 * sc, 0.11 * sc, 0.06);
      shTip.translate(0, -0.09 * sc, zFront);
      goldParts.push(shTip);

      const tealGeo = mergeGeometries(tealParts, false);
      const goldGeo = mergeGeometries(goldParts, false);
      const darkGeo = mergeGeometries(darkParts, false);
      tealParts.forEach((p) => p.dispose());
      goldParts.forEach((p) => p.dispose());
      darkParts.forEach((p) => p.dispose());

      const merged = mergeGeometries([tealGeo, goldGeo, darkGeo], true);
      tealGeo.dispose();
      goldGeo.dispose();
      darkGeo.dispose();
      merged.userData.shared = true;
      this.geoCache[key] = merged;
    }
    return this.geoCache[key];
  }

  getRefugeColumnGeo(width, depth) {
    const key = `refuge_col_${width.toFixed(2)}_${depth.toFixed(2)}`;
    if (!this.geoCache[key]) {
      const col = new THREE.BoxGeometry(width + 0.5, 3.4, depth + 0.4);
      col.translate(0, 0.2 + 1.7, 0.05);
      const rim = new THREE.BoxGeometry(width + 0.56, 0.1, depth + 0.46);
      rim.translate(0, 0.2 + 3.4, 0.05);
      const merged = mergeGeometries([col, rim], false);
      col.dispose();
      rim.dispose();
      merged.userData.shared = true;
      this.geoCache[key] = merged;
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

  reset(startY = 0, seed = (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0, isBeginner = false) {
    for (const p of this.platforms) {
      this.scene.remove(p.group);
      this.disposeGroup(p.group);
    }
    this.platforms = [];
    this.highestY = startY;
    this.lastS = 3.0;
    this.worldTime = 0;
    this.lastMainType = 'balcony';
    this.lastBlinkOffset = 0;
    this.nextId = 1;
    this.seed = seed >>> 0;
    this.isBeginner = Boolean(isBeginner);
    this.rng = mulberry32(this.seed);
    this.nextRestY = startY + 25 + this.rng() * 10;
    this.nextCheckpointRestY = Math.floor(startY / 50 + 1) * 50;

    // Starting balcony on front face
    this.spawnPlatform({
      s: 3.0,
      y: startY,
      width: 5.0,
      type: 'balcony',
      isStarter: true,
    });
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

      const dir = this.rng() < 0.72 ? 1 : -1;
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
      const isRest = isCheckpointRest || nextY >= this.nextRestY;
      if (isCheckpointRest) {
        this.nextCheckpointRestY += 50;
      }
      if (isRest) {
        type = 'balcony';
        if (nextY >= this.nextRestY) {
          this.nextRestY = nextY + 25 + this.rng() * 10;
        }
      }
      const minWidth = 1.45 - lateDiff * 0.15;
      const assistBonus = saveManager.data.settings.jumpAssist ? 0.35 : 0;
      const width = (isRest
        ? 4.5
        : this.isBeginner && this.highestY < 40
          ? 2.8
          : Math.max(
              minWidth,
              (type === 'balcony' ? 2.2 : 2.0) + earlyBonus - difficulty * 0.35 - lateDiff * 0.2
            )) + (isRest ? 0 : assistBonus);
      const halfWidth = width * 0.5;

      // Calcola posizione valida: dentro la faccia (o agganciata allo spigolo), raggiungibile e con spazio libero
      const resolvePosition = (candS, candY) => {
        let sPos = candS;
        let corner = false;
        let cIdx = 0;

        if (isRest) {
          // Rifugio: sempre dritto, centrato sulla faccia (local 2.5..3.5) e raggiungibile (<= 5.6 m)
          const ws = wrapS(candS);
          const face = Math.floor(ws / FACE_WIDTH);
          const local = Math.max(2.5, Math.min(3.5, ws - face * FACE_WIDTH));
          sPos = wrapS(face * FACE_WIDTH + local);
          if (Math.abs(shortestSDiff(this.lastS, sPos)) > 5.6) {
            const lastFace = Math.floor(wrapS(this.lastS) / FACE_WIDTH);
            const lastLocal = wrapS(this.lastS) - lastFace * FACE_WIDTH;
            const targetLocal = lastLocal <= 3.0 ? 2.5 : 3.5;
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
          if (
            distToCorner < halfWidth + 0.35 &&
            !this.hasAwningBelow(cornerS, candY) &&
            Math.abs(shortestSDiff(this.lastS, cornerS)) <= 5.8
          ) {
            corner = true;
            cIdx = nearestCorner;
            sPos = cornerS;
          }
        }

        const dFromPrev = shortestSDiff(this.lastS, sPos);
        if (Math.abs(dFromPrev) > 5.8) {
          sPos = wrapS(this.lastS + Math.sign(dFromPrev) * 5.6);
          corner = false;
        }

        if (!corner && type !== 'moving') {
          sPos = this.clampInsideFace(sPos, halfWidth);
          // Se il clamp ha reso la piattaforma troppo lontana, prova lo spigolo vicino o avvicina a lastS
          if (Math.abs(shortestSDiff(this.lastS, sPos)) > 5.8) {
            const nearestCorner = Math.round(sPos / FACE_WIDTH) % 4;
            const cornerS = nearestCorner * FACE_WIDTH;
            if (
              !this.hasAwningBelow(cornerS, candY) &&
              Math.abs(shortestSDiff(this.lastS, cornerS)) <= 5.8
            ) {
              corner = true;
              cIdx = nearestCorner;
              sPos = cornerS;
            } else {
              sPos = this.clampInsideFace(
                wrapS(this.lastS + Math.sign(shortestSDiff(this.lastS, sPos)) * 3.2),
                halfWidth
              );
            }
          }
        }
        return { sPos, corner, cIdx };
      };

      let finalPos = resolvePosition(nextS, nextY);
      let range = type === 'moving' ? 1.8 + this.rng() * 0.8 : 0;

      // Controllo spazioLibero con ripieghi orizzontali e verticali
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
        if (found) break;
        if (type === 'moving' && vTry === 4) {
          type = 'balcony';
          range = 0;
          finalPos = resolvePosition(nextS, nextY);
          break;
        }
        nextY += 0.4;
      }

      nextS = finalPos.sPos;
      const isCorner = finalPos.corner;
      const cornerIndex = finalPos.cIdx;

      this.spawnPlatform({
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
        extra.fragileTimer = -1;
        extra.broken = false;
        extra.fallVel = 0;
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
      if (isRest) {
        const tealMat = this.getSharedMat('refuge_teal', () =>
          this.makeMat({ color: 0x5eead4, roughness: 0.6, metalness: 0.05 })
        );
        const goldMat = this.getSharedMat('refuge_gold', () =>
          this.makeMat({
            color: 0xfbbf24,
            emissive: 0xb45309,
            emissiveIntensity: 0.35,
            roughness: 0.35,
            metalness: 0.3,
          })
        );
        const darkMat = this.getSharedMat('refuge_dark', () =>
          this.makeMat({ color: 0x134e4a, roughness: 0.9 })
        );
        const refugeMesh = new THREE.Mesh(
          this.getRefugeGeo(width, depth, isColorblindMode()),
          [tealMat, goldMat, darkMat]
        );
        refugeMesh.castShadow = true;
        refugeMesh.receiveShadow = true;
        group.add(refugeMesh);

        const colDimMat = this.getSharedMat('refuge_col_dim', () =>
          new THREE.MeshBasicMaterial({
            color: 0x5eead4,
            transparent: true,
            opacity: 0.11,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
          })
        );
        const colMesh = new THREE.Mesh(this.getRefugeColumnGeo(width, depth), colDimMat);
        group.add(colMesh);
        extra.refugeCol = colMesh;
        extra.refugeLit = false;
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
        extra.fragileTimer = -1;
        extra.broken = false;
        extra.fallVel = 0;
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
        const glassMat = this.getSharedMat('ice_glass', () =>
          this.makeMat({
            color: 0xbae6fd,
            roughness: 0.08,
            metalness: 0.15,
            transparent: true,
            opacity: 0.82,
          })
        );
        const glassMesh = new THREE.Mesh(this.getBoxGeo(width, 0.2, depth), glassMat);
        glassMesh.receiveShadow = true;
        group.add(glassMesh);

        // Bright frosty rim highlight
        const rimMat = this.getSharedMat('ice_rim', () =>
          this.makeMat({ color: 0xf0f9ff, emissive: 0x38bdf8, emissiveIntensity: 0.4 })
        );
        const rim = new THREE.Mesh(this.getBoxGeo(width, 0.05, 0.08), rimMat);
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
    if (plat.isCorner) {
      plat.group.position.set(0, plat.y - plat.bounceAnim * 0.25, 0);
      return;
    }

    if (plat.type === 'moving') {
      const tr = getPerimeterTransform(plat.s, 0.68);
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
    } else if (plat.type === 'fragile_awning' && plat.fragileTimer < 0) {
      plat.fragileTimer = 0.15;
    }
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

      if (p.type === 'fragile_awning' && p.fragileTimer >= 0) {
        p.fragileTimer -= dt;
        if (p.fragileTimer > 0 && p.visualGroup) {
          p.visualGroup.position.x = (Math.random() - 0.5) * 0.14;
        } else if (p.fragileTimer <= 0) {
          p.broken = true;
          p.fallVel -= 24 * dt;
          p.y += p.fallVel * dt;
          if (!p.isCorner) {
            p.group.rotation.z += dt * 2.5;
          }
        }
      }

      if (p.isRest && p.refugeCol) {
        const isLit = Boolean(player && player.alRiparo && player.lastLandedPlat === p);
        if (p.refugeLit !== isLit) {
          p.refugeLit = isLit;
          p.refugeCol.material = isLit
            ? this.getSharedMat('refuge_col_lit', () =>
                new THREE.MeshBasicMaterial({
                  color: 0x99f6e4,
                  transparent: true,
                  opacity: 0.26,
                  blending: THREE.AdditiveBlending,
                  depthWrite: false,
                  side: THREE.DoubleSide,
                })
              )
            : this.getSharedMat('refuge_col_dim', () =>
                new THREE.MeshBasicMaterial({
                  color: 0x5eead4,
                  transparent: true,
                  opacity: 0.11,
                  blending: THREE.AdditiveBlending,
                  depthWrite: false,
                  side: THREE.DoubleSide,
                })
              );
        }
        if (!isReducedMotion() && !isReducedFlashes()) {
          const sPulse = 1 + Math.sin(time * 4.0) * 0.02;
          p.refugeCol.scale.set(sPulse, 1, sPulse);
        } else {
          p.refugeCol.scale.set(1, 1, 1);
        }
      }

      this.syncTransform(p);

      if (p.y < cullBelowY) {
        this.scene.remove(p.group);
        this.disposeGroup(p.group);
        this.platforms.splice(i, 1);
      }
    }
  }
}
