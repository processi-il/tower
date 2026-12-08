import * as THREE from 'three';
import {
  getPerimeterTransform,
  getPerimeterTransformInto,
  shortestSDiff,
  wrapS,
  altezzaRifugio,
  REFUGE_SIDE_MARGIN,
} from './towerMath.js';
import { getBiomeForHeight } from './biomes.js';
import { sound } from './audio.js';
import { mulberry32 } from './chests.js';
import { isReducedFlashes, isReducedMotion } from './save.js';

const CHIAVI_BARRICATA = {
  el: { rf: 'bar_warn_rf_el', on: 'bar_warn_on_el', off: 'bar_warn_off_el', active: 'bar_active_el' },
  std: { rf: 'bar_warn_rf_std', on: 'bar_warn_on_std', off: 'bar_warn_off_std', active: 'bar_active_std' },
};
const CHIAVI_GIGANTE = { rf: 'giant_warn_rf', on: 'giant_warn_on', off: 'giant_warn_off' };

export class HazardManager {
  constructor(scene) {
    this.scene = scene;
    this.hazards = [];
    this.rng = mulberry32(12345);
    this.fallingTimer = 3.5;
    this.windTimer = 8.0;
    this.windWarn = 0; // remaining warning seconds
    this.windActive = 0; // remaining seconds
    this.windDir = 1; // +1 or -1

    // Risorse condivise in cache
    this.geoCache = {};
    this.matCache = {};
    this.quality = 'high';
    this._tmpTr = {};
    this.warnRingGeo = new THREE.RingGeometry(0.28, 0.44, 16);
    this.barGeo = new THREE.BoxGeometry(1.35, 0.16, 0.16);
    this.capGeo = new THREE.BoxGeometry(0.12, 0.26, 0.26);
  }

  setQuality(q) {
    if (this.quality === q) return;
    this.quality = q;
    for (const k in this.matCache) {
      this.matCache[k].dispose();
    }
    this.matCache = {};
  }

  makeMat(opts) {
    if (this.quality !== 'high') {
      const { roughness: _r, metalness: _m, ...lambertOpts } = opts;
      return new THREE.MeshLambertMaterial(lambertOpts);
    }
    return new THREE.MeshStandardMaterial(opts);
  }

  getBoxGeo(w, h, d) {
    const key = `${w}_${h}_${d}`;
    if (!this.geoCache[key]) {
      this.geoCache[key] = new THREE.BoxGeometry(w, h, d);
    }
    return this.geoCache[key];
  }

  // Materiali di avviso della barricata: chiavi fisse (nessuna stringa né closure per frame)
  matBarricata(h, stato) {
    const chiavi = CHIAVI_BARRICATA[h.kindKey] || CHIAVI_BARRICATA.std;
    const key = chiavi[stato];
    let m = this.matCache[key];
    if (m) return m;
    const el = h.isElectric;
    if (stato === 'active') {
      m = this.makeMat({
        color: el ? 0xef4444 : 0xf97316,
        emissive: el ? 0xdc2626 : 0x7c2d12,
        emissiveIntensity: el ? 0.9 : 0.25,
        roughness: 0.35,
      });
    } else {
      const rf = stato === 'rf';
      const on = stato === 'on';
      m = this.makeMat({
        color: el ? 0xef4444 : 0xf97316,
        emissive: el ? 0xdc2626 : 0x7c2d12,
        emissiveIntensity: rf ? 0.95 : on ? 1.8 : 0.1,
        roughness: 0.35,
        transparent: true,
        opacity: rf ? 0.68 : on ? 0.88 : 0.32,
      });
    }
    m.userData.shared = true;
    this.matCache[key] = m;
    return m;
  }

  matGiganteAvviso(stato) {
    const key = CHIAVI_GIGANTE[stato];
    let m = this.matCache[key];
    if (m) return m;
    const rf = stato === 'rf';
    const on = stato === 'on';
    m = this.makeMat({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: rf ? 0.8 : on ? 1.4 : 0.25,
      roughness: 0.35,
      transparent: true,
      opacity: rf ? 0.6 : on ? 0.78 : 0.28,
    });
    m.userData.shared = true;
    this.matCache[key] = m;
    return m;
  }

  getMat(key, factory) {
    if (!this.matCache[key]) {
      const m = factory();
      m.userData.shared = true;
      this.matCache[key] = m;
    }
    return this.matCache[key];
  }

  disposeHazard(h) {
    if (h.warnRing) {
      this.scene.remove(h.warnRing);
      if (h.warnRing.material && !h.warnRing.material.userData?.shared) {
        h.warnRing.material.dispose();
      }
      h.warnRing = null;
    }
    if (h.group) {
      this.scene.remove(h.group);
    }
    if (h.barMat && !h.barMat.userData?.shared) {
      h.barMat.dispose();
      h.barMat = null;
    }
  }

  reset(seed = 12345, startY = 0) {
    for (const h of this.hazards) {
      this.disposeHazard(h);
    }
    this.hazards = [];
    this.rng = mulberry32((seed ^ 0x85ebca6b) >>> 0);
    this.fallingTimer = 4.0;
    this.windTimer = 9.0;
    this.windWarn = 0;
    this.windActive = 0;
    this.windDir = 1;
    this.nextGiantY = Math.ceil((startY + 1) / 100) * 100;
  }

  spawnGiantObstacle(y, platforms = []) {
    let safeY = y;
    for (let i = 0; i < platforms.length; i++) {
      const pl = platforms[i];
      if (!pl.broken && pl.isRest && Math.abs(safeY - pl.y) < 1.8) {
        safeY = pl.y + 2.2;
      }
    }
    const group = new THREE.Group();
    const beamMatWarn = this.getMat('giant_warn', () =>
      this.makeMat({
        color: 0xf59e0b,
        emissive: 0xd97706,
        emissiveIntensity: 0.45,
        roughness: 0.35,
        transparent: true,
        opacity: 0.35,
      })
    );
    const beam = new THREE.Mesh(this.getBoxGeo(2.2, 0.36, 0.48), beamMatWarn);
    group.add(beam);
    const beaconMat = this.getMat('giant_beacon', () =>
      this.makeMat({
        color: 0xef4444,
        emissive: 0xef4444,
        emissiveIntensity: 1.0,
      })
    );
    const beacon = new THREE.Mesh(this.getBoxGeo(0.28, 0.28, 0.28), beaconMat);
    beacon.position.y = 0.28;
    group.add(beacon);

    const s = this.rng() * 24;
    const tr = getPerimeterTransformInto(s, 0.9, this._tmpTr);
    group.position.set(tr.x, safeY, tr.z);
    group.rotation.y = tr.angle;
    this.scene.add(group);

    this.hazards.push({
      kind: 'giant',
      group,
      beamMesh: beam,
      warnState: 'waiting',
      warnTime: 0,
      s,
      y: safeY,
      speed: (this.rng() < 0.5 ? 1 : -1) * 3.4,
      halfWidth: 1.05,
      halfHeight: 0.26,
    });
  }

  buildFallingMesh(biomeId) {
    const group = new THREE.Group();

    if (biomeId === 'balconies') {
      const potMat = this.getMat('pot', () => this.makeMat({ color: 0xc2410c, roughness: 0.75 }));
      const rimMat = this.getMat('rim', () => this.makeMat({ color: 0xea580c, roughness: 0.7 }));
      const soilMat = this.getMat('soil', () => this.makeMat({ color: 0x451a03, roughness: 0.9 }));
      const leafMat = this.getMat('leaf', () => this.makeMat({ color: 0x22c55e, roughness: 0.6 }));
      const flowerMat = this.getMat('flower', () => this.makeMat({ color: 0xf43f5e, roughness: 0.5 }));

      const pot = new THREE.Mesh(this.getBoxGeo(0.46, 0.38, 0.46), potMat);
      pot.position.y = -0.08;
      const rim = new THREE.Mesh(this.getBoxGeo(0.54, 0.1, 0.54), rimMat);
      rim.position.y = 0.12;
      const soil = new THREE.Mesh(this.getBoxGeo(0.44, 0.06, 0.44), soilMat);
      soil.position.y = 0.17;

      const bush1 = new THREE.Mesh(this.getBoxGeo(0.38, 0.28, 0.38), leafMat);
      bush1.position.y = 0.32;
      const bush2 = new THREE.Mesh(this.getBoxGeo(0.24, 0.2, 0.5), leafMat);
      bush2.position.y = 0.34;
      const flower = new THREE.Mesh(this.getBoxGeo(0.14, 0.14, 0.14), flowerMat);
      flower.position.set(0.08, 0.48, 0.05);

      group.add(pot, rim, soil, bush1, bush2, flower);
    } else if (biomeId === 'awnings') {
      const woodMat = this.getMat('wood', () => this.makeMat({ color: 0xa16207, roughness: 0.85 }));
      const crate = new THREE.Mesh(this.getBoxGeo(0.58, 0.36, 0.52), woodMat);
      const appleMat = this.getMat('apple', () => this.makeMat({ color: 0xef4444, roughness: 0.5 }));
      const orangeMat = this.getMat('orange', () => this.makeMat({ color: 0xf97316, roughness: 0.5 }));

      const f1 = new THREE.Mesh(this.getBoxGeo(0.18, 0.18, 0.18), appleMat);
      f1.position.set(-0.12, 0.24, 0.06);
      const f2 = new THREE.Mesh(this.getBoxGeo(0.18, 0.18, 0.18), orangeMat);
      f2.position.set(0.12, 0.24, -0.05);
      const f3 = new THREE.Mesh(this.getBoxGeo(0.16, 0.16, 0.16), appleMat);
      f3.position.set(0.02, 0.26, 0.1);

      group.add(crate, f1, f2, f3);
    } else if (biomeId === 'industrial') {
      const yellowMat = this.getMat('yellow', () => this.makeMat({ color: 0xfacc15, roughness: 0.45 }));
      const darkMat = this.getMat('dark', () => this.makeMat({ color: 0x1e293b, roughness: 0.6 }));
      const barrel = new THREE.Mesh(this.getBoxGeo(0.5, 0.62, 0.5), yellowMat);
      const band = new THREE.Mesh(this.getBoxGeo(0.53, 0.16, 0.53), darkMat);
      group.add(barrel, band);
    } else if (biomeId === 'neon') {
      const caseMat = this.getMat('case', () => this.makeMat({ color: 0x0f172a, roughness: 0.35 }));
      const coreMat = this.getMat('core', () => this.makeMat({
        color: 0xf43f5e,
        emissive: 0xe11d48,
        emissiveIntensity: 0.9,
      }));
      const box = new THREE.Mesh(this.getBoxGeo(0.54, 0.54, 0.54), caseMat);
      const core = new THREE.Mesh(this.getBoxGeo(0.6, 0.22, 0.22), coreMat);
      group.add(box, core);
    } else {
      const crystalMat = this.getMat('crystal', () => this.makeMat({
        color: 0xe879f9,
        emissive: 0xc026d3,
        emissiveIntensity: 0.85,
        roughness: 0.25,
      }));
      const c1 = new THREE.Mesh(this.getBoxGeo(0.45, 0.62, 0.45), crystalMat);
      const c2 = new THREE.Mesh(this.getBoxGeo(0.6, 0.32, 0.32), crystalMat);
      c2.rotation.z = 0.5;
      group.add(c1, c2);
    }

    return group;
  }

  spawnFallingHazard(playerS, cameraY, biomeId, playerY = 40) {
    const s = wrapS(playerS + (this.rng() - 0.5) * 4.5);
    const spawnY = cameraY + 12.0;

    // Warning ring at top of screen
    const warnMat = this.getMat('warn_ring', () =>
      new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.9,
      })
    );
    const warnRing = new THREE.Mesh(this.warnRingGeo, warnMat);
    const warnTr = getPerimeterTransform(s, 0.85);
    warnRing.position.set(warnTr.x, cameraY + 5.0, warnTr.z);
    warnRing.rotation.y = warnTr.angle;
    this.scene.add(warnRing);
    const pan = Math.max(-1, Math.min(1, shortestSDiff(playerS, s) / 3.0));
    sound.hazardWarn(pan);

    const group = this.buildFallingMesh(biomeId);
    group.visible = false;
    this.scene.add(group);

    const colorMap = {
      balconies: 0xc2410c,
      awnings: 0xa16207,
      industrial: 0xfacc15,
      neon: 0xf43f5e,
    };

    this.hazards.push({
      kind: 'falling',
      group,
      warnRing,
      s,
      y: spawnY,
      vy: playerY < 40 ? -7.0 : -9.5,
      warnTime: 0.95,
      radius: 0.36,
      colorHex: colorMap[biomeId] ?? 0xe879f9,
    });
  }

  spawnBarricade(s, y, biomeId) {
    const group = new THREE.Group();
    const isElectric = biomeId === 'industrial' || biomeId === 'neon' || biomeId === 'stratosphere';
    const kindKey = isElectric ? 'el' : 'std';
    const barMat = this.getMat(`bar_dormant_${kindKey}`, () =>
      this.makeMat({
        color: isElectric ? 0xef4444 : 0xf97316,
        emissive: isElectric ? 0xdc2626 : 0x7c2d12,
        emissiveIntensity: 0.1,
        roughness: 0.35,
        transparent: true,
        opacity: 0.32,
      })
    );

    const bar = new THREE.Mesh(this.barGeo, barMat);
    group.add(bar);

    const capMat = this.getMat('cap', () => this.makeMat({ color: 0x334155 }));
    for (const cx of [-0.68, 0.68]) {
      const cap = new THREE.Mesh(this.capGeo, capMat);
      cap.position.x = cx;
      group.add(cap);
    }

    const tr = getPerimeterTransform(s, 0.78);
    group.position.set(tr.x, y, tr.z);
    group.rotation.y = tr.angle;
    this.scene.add(group);

    this.hazards.push({
      kind: 'barricade',
      group,
      barMesh: bar,
      kindKey,
      isElectric,
      state: 'dormant',
      warnTime: 0.8,
      s,
      y,
      halfWidth: 0.62,
      halfHeight: 0.2,
    });
  }

  getWindVelocity(biomeId, playerY = 0) {
    if (this.windActive <= 0) return 0;
    if (biomeId === 'balconies') return 0;
    const lateDiff = Math.max(0, Math.min(1, (playerY - 220) / 280));
    return this.windDir * (2.1 + lateDiff * 0.9) * 0.7;
  }

  update(
    dt,
    time,
    player,
    cameraY,
    biomeId,
    platforms = [],
    isBeginner = false,
    onShieldShatter = null,
    onHazardImpact = null
  ) {
    if (biomeId === 'garden') {
      this.windActive = 0;
      this.windWarn = 0;
      for (let i = this.hazards.length - 1; i >= 0; i--) {
        if (this.hazards[i].y <= player.y + 20) {
          this.disposeHazard(this.hazards[i]);
          this.hazards.splice(i, 1);
        }
      }
      return null;
    }

    if (player.y + 18 >= this.nextGiantY) {
      this.spawnGiantObstacle(this.nextGiantY, platforms);
      this.nextGiantY += 100;
    }

    // 1. Falling hazard spawner (inizia lentamente ai 25m, o 42m per prime partite)
    const minFallY = isBeginner ? 42 : 25;
    if (player.y >= minFallY) {
      this.fallingTimer -= dt;
      if (this.fallingTimer <= 0) {
        const lateDiff = Math.max(0, Math.min(1, (player.y - 220) / 280));
        const minRate = 2.2 - lateDiff * 0.6;
        const rate = Math.max(minRate, 4.8 - player.y / 95);
        this.fallingTimer = (rate + this.rng() * 1.5) / 0.9;
        this.spawnFallingHazard(player.s, cameraY, biomeId, player.y);
      }
    }

    // 2. Wind gusts (starts in Cantiere / 90m+)
    if (
      biomeId === 'industrial' ||
      biomeId === 'neon' ||
      biomeId === 'stratosphere' ||
      biomeId === 'storm' ||
      biomeId === 'volcano'
    ) {
      if (this.windActive > 0) {
        this.windActive = Math.max(0, this.windActive - dt);
      } else if (this.windWarn > 0) {
        this.windWarn = Math.max(0, this.windWarn - dt);
        if (this.windWarn <= 0) {
          this.windActive = 3.4;
          sound.windGust();
        }
      } else {
        this.windTimer -= dt;
        if (this.windTimer <= 0) {
          this.windWarn = 1.2;
          this.windDir = this.rng() < 0.5 ? 1 : -1;
          this.windTimer = 8.5 + this.rng() * 4.0;
          sound.windWarn();
        }
      }
    } else {
      this.windActive = 0;
      this.windWarn = 0;
    }

    // 3. Update hazards & check player collision
    let hitKind = null;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      if (h.y < cameraY - 14) {
        this.disposeHazard(h);
        this.hazards.splice(i, 1);
        continue;
      }

      if (h.kind === 'falling') {
        if (h.warnTime > 0) {
          h.warnTime -= dt;
          if (isReducedMotion()) {
            h.warnRing.scale.set(1, 1, 1);
          } else {
            const pulse = 1 + Math.sin(time * 14) * 0.14;
            h.warnRing.scale.set(pulse, pulse, 1);
          }
          const tr = getPerimeterTransformInto(h.s, 0.85, this._tmpTr);
          h.warnRing.position.set(tr.x, cameraY + 5.0, tr.z);
          if (h.warnTime <= 0) {
            this.scene.remove(h.warnRing);
            if (h.warnRing.material && !h.warnRing.material.userData?.shared) {
              h.warnRing.material.dispose();
            }
            h.warnRing = null;
            h.group.visible = true;
          }
        } else {
          h.y += h.vy * dt;
          const tr = getPerimeterTransformInto(h.s, 0.78, this._tmpTr);
          h.group.position.set(tr.x, h.y, tr.z);
          h.group.rotation.y = tr.angle + time * 1.8;
          h.group.rotation.x += dt * 1.5;

          if (player.alRiparo && player.lastLandedPlat) {
            const rp = player.lastLandedPlat;
            const refugeH = rp.refugeHeight || altezzaRifugio(getBiomeForHeight(rp.y).gravityScale);
            const domeTop = rp.y + rp.topOffset + refugeH;
            if (
              h.y <= domeTop + h.radius &&
              h.y >= rp.y + rp.topOffset - 0.3 &&
              Math.abs(shortestSDiff(h.s, rp.s)) <= rp.halfWidth + REFUGE_SIDE_MARGIN
            ) {
              onShieldShatter?.(h.s, domeTop, h);
              this.disposeHazard(h);
              this.hazards.splice(i, 1);
              continue;
            }
          }

          const ds = Math.abs(shortestSDiff(player.s, h.s));
          const dy = Math.abs(player.y + 0.45 - h.y);
          if (ds < h.radius + 0.28 && dy < h.radius + 0.38) {
            if (!player.alRiparo) {
              hitKind = 'falling';
              onHazardImpact?.(h.s, h.y, h);
            } else {
              onShieldShatter?.(h.s, h.y, h);
            }
            sound.fallingImpact(biomeId);
            this.disposeHazard(h);
            this.hazards.splice(i, 1);
            continue;
          }
        }
      } else if (h.kind === 'barricade') {
        if (h.state === 'dormant') {
          if (h.y - player.y < 9 && h.y >= player.y - 0.5) {
            h.state = 'warning';
            h.warnTime = 0.8;
            const dsBar = shortestSDiff(player.s, h.s);
            const sameOrNextFace =
              Math.abs(dsBar) < 3.4 ||
              (Math.sign(dsBar) === player.facing && Math.abs(dsBar) < 7.5);
            if (sameOrNextFace) {
              sound.barricadeWarn();
            }
          } else {
            continue;
          }
        }
        if (h.state === 'warning') {
          h.warnTime = Math.max(0, h.warnTime - dt);
          if (h.warnTime > 0) {
            const flash = isReducedFlashes() ? true : Math.sin(time * 14) > 0;
            const statoAvviso = isReducedFlashes() ? 'rf' : flash ? 'on' : 'off';
            const matAvviso = this.matBarricata(h, statoAvviso);
            if (h.barMesh.material !== matAvviso) h.barMesh.material = matAvviso;
            continue;
          }
          h.state = 'active';
          h.barMesh.material = this.matBarricata(h, 'active');
          if (Math.abs(h.y - player.y) < 10) {
            sound.barricadeActivate();
          }
        }
        const ds = Math.abs(shortestSDiff(player.s, h.s));
        const dy = Math.abs(player.y + 0.45 - h.y);
        if (ds < h.halfWidth + 0.25 && dy < h.halfHeight + 0.35 && !player.alRiparo) {
          hitKind = 'barricade';
        }
      } else if (h.kind === 'giant') {
        h.s = wrapS(h.s + h.speed * dt);
        const tr = getPerimeterTransformInto(h.s, 0.9, this._tmpTr);
        h.group.position.set(tr.x, h.y, tr.z);
        h.group.rotation.y = tr.angle;
        if (h.warnState === 'waiting') {
          if (h.y - player.y < 8.5) {
            h.warnState = 'warning';
            h.warnTime = 1.5;
            sound.giantWarn();
          }
          continue;
        }
        if (h.warnState === 'warning') {
          h.warnTime = Math.max(0, h.warnTime - dt);
          const flash = isReducedFlashes() ? true : Math.sin(time * 12) > 0;
          const statoGigante = isReducedFlashes() ? 'rf' : flash ? 'on' : 'off';
          const matGigante = this.matGiganteAvviso(statoGigante);
          if (h.beamMesh.material !== matGigante) h.beamMesh.material = matGigante;
          if (h.warnTime <= 0) {
            h.warnState = 'active';
            h.beamMesh.material = this.getMat('giant_active', () =>
              this.makeMat({
                color: 0xf59e0b,
                emissive: 0xd97706,
                emissiveIntensity: 0.45,
                roughness: 0.35,
              })
            );
            const pan = Math.max(-1, Math.min(1, shortestSDiff(player.s, h.s) / 4.0));
            sound.giantWhoosh(pan);
          }
          continue;
        }
        const ds = Math.abs(shortestSDiff(player.s, h.s));
        const dy = Math.abs(player.y + 0.45 - h.y);
        if (ds < h.halfWidth + 0.24 && dy < h.halfHeight + 0.34 && !player.alRiparo) {
          hitKind = 'giant';
        }
      }
    }

    return hitKind;
  }
}
