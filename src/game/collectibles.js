import * as THREE from 'three';
import { getPerimeterTransform, getPerimeterTransformInto, shortestSDiff, wrapS } from './towerMath.js';
import { getUpgradeLevel } from './economy.js';
import { createVoxelChest } from './chestModel.js';
import { createRadialGlowTexture, configurePixelTexture } from './pixelTextures.js';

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

export const POWERUP_INFO = {
  magnet: { label: '🧲 MAGNETE', color: 0x3b82f6 },
  shield: { label: '🛡️ SCUDO', color: 0x22d3ee },
  rocket: { label: '🚀 RAZZO', color: 0xf97316 },
  slowmo: { label: '⏱️ RALLENTATORE', color: 0xa855f7 },
  heart: { label: '❤️ CUORE', color: 0xef4444 },
};

const COIN_POOL_SIZE = 72;

export class CollectibleManager {
  constructor(scene) {
    this.scene = scene;
    this.coins = []; // { active, s, y, phase, rotY }
    this.items = []; // powerups
    this.flags = []; // checkpoint flags
    this.rng = mulberry32(12345);
    this.nextCoinY = 4;
    this.nextPowerupY = 38;
    this.nextCheckpointY = 50;

    this._dummy = new THREE.Object3D();
    this._tmpTr = {};
    this.powerGlowMats = {};
    this._collectedResult = {
      coins: 0,
      powerups: [],
      checkpoint: null,
      towerChest: null,
      towerChestSpotted: null,
    };
    this.towerChest = null;
    this.pendingTowerChestY = -1;
    this.pendingTowerChestType = 'legno';
    this.towerChestSpawned = false;

    // Monete in una singola InstancedMesh (1 draw call)
    this.coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinMat = new THREE.MeshLambertMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.5,
    });
    this.coinInstanced = new THREE.InstancedMesh(this.coinGeo, this.coinMat, COIN_POOL_SIZE);
    this.coinInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.coinInstanced.frustumCulled = false;
    this.scene.add(this.coinInstanced);

    for (let i = 0; i < COIN_POOL_SIZE; i++) {
      this.coins.push({ active: false, s: 0, y: -9999, phase: 0, rotY: 0 });
      this._dummy.position.set(0, -9999, 0);
      this._dummy.scale.setScalar(0);
      this._dummy.updateMatrix();
      this.coinInstanced.setMatrixAt(i, this._dummy.matrix);
    }
    this.coinInstanced.instanceMatrix.needsUpdate = true;

    this.powerGeo = new THREE.OctahedronGeometry(0.32, 0);
    this.powerRingGeo = new THREE.TorusGeometry(0.42, 0.04, 6, 16);
    this.glowTex = createRadialGlowTexture('rgba(255,255,255,0.65)', 'rgba(255,255,255,0)');
    this.powerMats = {};
    for (const [key, info] of Object.entries(POWERUP_INFO)) {
      this.powerMats[key] = new THREE.MeshBasicMaterial({
        color: info.color,
      });
    }

    this.poleGeo = new THREE.CylinderGeometry(0.028, 0.032, 1.45, 8);
    this.poleBaseGeo = new THREE.CylinderGeometry(0.14, 0.17, 0.08, 10);
    this.poleTopGeo = new THREE.SphereGeometry(0.055, 8, 6);
    this.poleMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
    this.poleBaseMat = new THREE.MeshLambertMaterial({ color: 0x64748b });

    // Bandiera triangolare con strisce (CanvasTexture)
    const flagShape = new THREE.Shape();
    flagShape.moveTo(0, 0.22);
    flagShape.lineTo(0.68, 0);
    flagShape.lineTo(0, -0.22);
    flagShape.closePath();
    this.flagGeo = new THREE.ShapeGeometry(flagShape);

    const makeStripedFlagTex = (c1, c2) => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 32;
      const ctx = c.getContext('2d');
      ctx.fillStyle = c1;
      ctx.fillRect(0, 0, 64, 11);
      ctx.fillStyle = c2;
      ctx.fillRect(0, 11, 64, 10);
      ctx.fillStyle = c1;
      ctx.fillRect(0, 21, 64, 11);
      const tex = new THREE.CanvasTexture(c);
      return configurePixelTexture(tex, true);
    };

    this.flagMatOff = new THREE.MeshLambertMaterial({
      map: makeStripedFlagTex('#f59e0b', '#fef3c7'),
      emissive: 0xd97706,
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
    });
    this.flagMatOn = new THREE.MeshLambertMaterial({
      map: makeStripedFlagTex('#22c55e', '#dcfce7'),
      emissive: 0x16a34a,
      emissiveIntensity: 0.6,
      side: THREE.DoubleSide,
    });

    this.labelGeo = new THREE.PlaneGeometry(0.46, 0.22);
    this.labelMatCache = new Map();
    this.flagsVisible = true;
  }

  reset(startY = 0, seed = 12345, minNextCheckpointY = null) {
    for (let i = 0; i < COIN_POOL_SIZE; i++) {
      this.coins[i].active = false;
      this._dummy.position.set(0, -9999, 0);
      this._dummy.scale.setScalar(0);
      this._dummy.updateMatrix();
      this.coinInstanced.setMatrixAt(i, this._dummy.matrix);
    }
    this.coinInstanced.instanceMatrix.needsUpdate = true;

    for (const it of this.items) {
      this.scene.remove(it.mesh);
    }
    this.items = [];
    for (const f of this.flags) {
      this.scene.remove(f.group);
    }
    this.flags = [];
    this.removeTowerChest();
    this.rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
    this.nextCoinY = startY + 3.5;
    this.nextPowerupY = startY + 38 + this.rng() * 14;
    this.nextCheckpointY =
      minNextCheckpointY !== null
        ? Math.max(50, minNextCheckpointY)
        : Math.max(50, Math.ceil((startY + 1) / 50) * 50);

    // Baule raro sulla torre: ~1 partita su 6, mai prima dei 40 m
    this.towerChestSpawned = false;
    if (this.rng() < 1 / 6) {
      this.pendingTowerChestY = Math.max(44, startY + 44) + this.rng() * 65;
      this.pendingTowerChestType = this.rng() < 0.65 ? 'legno' : 'argento';
    } else {
      this.pendingTowerChestY = -1;
    }
  }

  removeTowerChest() {
    if (!this.towerChest) return;
    this.scene.remove(this.towerChest.mesh);
    this.towerChest.mesh.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
    this.towerChest = null;
  }

  spawnCoin(s, y) {
    for (let i = 0; i < COIN_POOL_SIZE; i++) {
      if (!this.coins[i].active) {
        const c = this.coins[i];
        c.active = true;
        c.s = wrapS(s);
        c.y = y;
        c.phase = this.rng() * Math.PI * 2;
        c.rotY = c.phase;
        return;
      }
    }
  }

  spawnPowerup(s, y, forcedType = null, maxLives = 3) {
    let type = forcedType;
    if (!type) {
      const heartBonus = maxLives > 1 ? getUpgradeLevel('heart') * 0.06 : 0;
      const r = this.rng();
      if (r < 0.24) type = 'magnet';
      else if (r < 0.48) type = 'shield';
      else if (r < 0.68) type = 'rocket';
      else if (r < 0.86 - heartBonus || maxLives <= 1) type = 'slowmo';
      else type = 'heart';
    }

    const group = new THREE.Group();
    const core = new THREE.Mesh(this.powerGeo, this.powerMats[type]);
    const ring = new THREE.Mesh(this.powerRingGeo, this.powerMats[type]);
    ring.rotation.x = Math.PI / 2;
    if (!this.powerGlowMats[type]) {
      this.powerGlowMats[type] = new THREE.SpriteMaterial({
        map: this.glowTex,
        color: POWERUP_INFO[type].color,
        blending: THREE.AdditiveBlending,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      });
    }
    const glow = new THREE.Sprite(this.powerGlowMats[type]);
    glow.scale.setScalar(1.35);
    group.add(core, ring, glow);

    const tr = getPerimeterTransform(s, 0.85);
    group.position.set(tr.x, y, tr.z);
    this.scene.add(group);
    this.items.push({
      kind: 'powerup',
      type,
      s: wrapS(s),
      y,
      mesh: group,
      collected: false,
      phase: this.rng() * Math.PI * 2,
    });
  }

  getCheckpointLabelMat(meters) {
    const label = `${meters} m`;
    if (this.labelMatCache.has(label)) return this.labelMatCache.get(label);
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 32;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 64, 32);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 3;
    ctx.strokeRect(1.5, 1.5, 61, 29);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 16px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 32, 17);
    const tex = new THREE.CanvasTexture(c);
    configurePixelTexture(tex, true);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    this.labelMatCache.set(label, mat);
    return mat;
  }

  setFlagsVisible(visible) {
    this.flagsVisible = visible;
    for (let i = 0; i < this.flags.length; i++) {
      this.flags[i].group.visible = visible;
    }
  }

  spawnCheckpointFlag(plat) {
    const group = new THREE.Group();
    const base = new THREE.Mesh(this.poleBaseGeo, this.poleBaseMat);
    base.position.y = 0.04;
    const pole = new THREE.Mesh(this.poleGeo, this.poleMat);
    pole.position.y = 0.74;
    const topBall = new THREE.Mesh(this.poleTopGeo, this.poleMat);
    topBall.position.y = 1.48;
    const flag = new THREE.Mesh(this.flagGeo, this.flagMatOff);
    flag.position.set(0.02, 1.24, 0);
    const cpMeters = Math.max(50, Math.round(plat.y / 50) * 50);
    const sign = new THREE.Mesh(this.labelGeo, this.getCheckpointLabelMat(cpMeters));
    sign.position.set(0, 0.56, 0.05);
    group.add(base, pole, topBall, flag, sign);
    group.visible = this.flagsVisible;

    const flagS = plat.isRest ? wrapS(plat.s + (plat.halfWidth - 0.4)) : plat.s;
    const tr = getPerimeterTransform(flagS, 0.85);
    group.position.set(tr.x, plat.y + plat.topOffset, tr.z);
    group.rotation.y = tr.angle;
    this.scene.add(group);
    this.flags.push({
      plat,
      group,
      flag,
      s: flagS,
      y: plat.y + plat.topOffset,
      activated: false,
    });
  }

  ensureGeneratedUpTo(targetY, platforms, mode = 'standard', isDebugRun = false, maxLives = 3) {
    // Genera monete lungo il percorso principale
    while (this.nextCoinY < targetY) {
      const candidate = platforms.find(
        (p) => !p.broken && p.isMainPath && p.y >= this.nextCoinY && p.y <= this.nextCoinY + 4
      );
      if (!candidate) {
        this.nextCoinY += 4;
        continue;
      }
      const count = 3 + Math.floor(this.rng() * 3); // 3-5 monete
      const dir = this.rng() < 0.5 ? 1 : -1;
      for (let i = 0; i < count; i++) {
        const t = i / Math.max(1, count - 1);
        const cs = wrapS(candidate.s + dir * (t - 0.5) * 2.2);
        const cy = candidate.y + candidate.topOffset + 0.9 + Math.sin(t * Math.PI) * 1.1;
        this.spawnCoin(cs, cy);
      }
      this.nextCoinY = candidate.y + 7.5 + this.rng() * 6.5;
    }

    // Genera potenziamenti ogni ~55-70 m (niente cuori o scudi in Zen)
    while (this.nextPowerupY < targetY) {
      const candidate = platforms.find(
        (p) => !p.broken && p.isMainPath && p.y >= this.nextPowerupY && p.y <= this.nextPowerupY + 5
      );
      if (candidate) {
        let type = null;
        if (mode === 'zen') {
          type = this.rng() < 0.5 ? 'magnet' : 'rocket';
        }
        this.spawnPowerup(candidate.s, candidate.y + candidate.topOffset + 1.15, type, maxLives);
        this.nextPowerupY = candidate.y + 52 + this.rng() * 20;
      } else {
        this.nextPowerupY += 8;
      }
    }

    // Genera bandierine checkpoint ogni 50 m (cerca prima un Rifugio)
    while (this.nextCheckpointY < targetY) {
      let candidate = platforms.find(
        (p) =>
          !p.broken &&
          p.isMainPath &&
          p.isRest &&
          p.y >= this.nextCheckpointY - 3 &&
          p.y <= this.nextCheckpointY + 5
      );
      if (!candidate) {
        candidate = platforms.find(
          (p) =>
            !p.broken &&
            p.isMainPath &&
            p.type === 'balcony' &&
            p.y >= this.nextCheckpointY - 3 &&
            p.y <= this.nextCheckpointY + 5
        );
      }
      if (candidate) {
        this.spawnCheckpointFlag(candidate);
        this.nextCheckpointY += 50;
      } else if (targetY > this.nextCheckpointY + 8) {
        this.nextCheckpointY += 50;
      } else {
        break;
      }
    }

    // Genera eventuale baule raro sulla torre (solo modalità con ricompense, mai in debug)
    if (
      !this.towerChestSpawned &&
      !isDebugRun &&
      mode !== 'zen' &&
      this.pendingTowerChestY > 0 &&
      targetY >= this.pendingTowerChestY
    ) {
      const candidate = platforms.find(
        (p) =>
          !p.broken &&
          p.isMainPath &&
          p.y >= this.pendingTowerChestY - 3 &&
          p.y <= this.pendingTowerChestY + 6
      );
      if (candidate) {
        this.towerChestSpawned = true;
        const type = this.pendingTowerChestType;
        const model = createVoxelChest(type, 0.56);
        const y = candidate.y + candidate.topOffset + 0.95;
        const tr = getPerimeterTransform(candidate.s, 0.85);
        model.root.position.set(tr.x, y, tr.z);
        this.scene.add(model.root);
        this.towerChest = {
          type,
          s: candidate.s,
          y,
          mesh: model.root,
          announced: false,
        };
      }
    }
  }

  update(dt, time, player, magnetActive, cullBelowY) {
    const collected = this._collectedResult;
    collected.coins = 0;
    collected.powerups.length = 0;
    collected.checkpoint = null;
    collected.towerChest = null;
    collected.towerChestSpotted = null;

    let anyCoinDirty = false;
    for (let i = 0; i < COIN_POOL_SIZE; i++) {
      const c = this.coins[i];
      if (!c.active) continue;

      if (c.y < cullBelowY) {
        c.active = false;
        this._dummy.position.set(0, -9999, 0);
        this._dummy.scale.setScalar(0);
        this._dummy.updateMatrix();
        this.coinInstanced.setMatrixAt(i, this._dummy.matrix);
        anyCoinDirty = true;
        continue;
      }

      c.rotY += dt * 3.2;
      const bob = Math.sin(time * 4 + c.phase) * 0.12;

      if (magnetActive) {
        const ds = shortestSDiff(c.s, player.s);
        const dy = player.y + 0.5 - c.y;
        const dist = Math.hypot(ds, dy);
        if (dist < 6.5 && dist > 0.01) {
          const pull = Math.min(1, dt * 8.5);
          c.s = wrapS(c.s + ds * pull);
          c.y += dy * pull;
        }
      }

      const ds = Math.abs(shortestSDiff(player.s, c.s));
      const dy = Math.abs(player.y + 0.45 - c.y);
      if (ds < 0.75 && dy < 0.85) {
        c.active = false;
        collected.coins += 1;
        this._dummy.position.set(0, -9999, 0);
        this._dummy.scale.setScalar(0);
        this._dummy.updateMatrix();
        this.coinInstanced.setMatrixAt(i, this._dummy.matrix);
        anyCoinDirty = true;
        continue;
      }

      const tr = getPerimeterTransformInto(c.s, 0.78, this._tmpTr);
      this._dummy.position.set(tr.x, c.y + bob, tr.z);
      this._dummy.rotation.set(0, c.rotY, 0);
      this._dummy.scale.setScalar(1);
      this._dummy.updateMatrix();
      this.coinInstanced.setMatrixAt(i, this._dummy.matrix);
      anyCoinDirty = true;
    }
    if (anyCoinDirty) {
      this.coinInstanced.instanceMatrix.needsUpdate = true;
    }

    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.y < cullBelowY || it.collected) {
        this.scene.remove(it.mesh);
        this.items.splice(i, 1);
        continue;
      }

      it.mesh.rotation.y += dt * 2.2;
      const bob = Math.sin(time * 4 + it.phase) * 0.12;
      const tr = getPerimeterTransformInto(it.s, 0.85, this._tmpTr);
      it.mesh.position.set(tr.x, it.y + bob, tr.z);

      const ds = Math.abs(shortestSDiff(player.s, it.s));
      const dy = Math.abs(player.y + 0.45 - it.y);
      if (ds < 0.75 && dy < 0.85) {
        it.collected = true;
        collected.powerups.push(it.type);
      }
    }

    for (let i = this.flags.length - 1; i >= 0; i--) {
      const f = this.flags[i];
      if (f.y < cullBelowY) {
        this.scene.remove(f.group);
        this.flags.splice(i, 1);
        continue;
      }
      if (f.flag) {
        f.flag.rotation.y = Math.sin(time * 4.5 + f.s) * 0.22;
      }
      if (!f.activated && player.y >= f.y - 0.5 && Math.abs(shortestSDiff(player.s, f.s)) < 1.8) {
        f.activated = true;
        f.flag.material = this.flagMatOn;
        collected.checkpoint = { s: f.s, y: f.y };
      }
    }

    if (this.towerChest) {
      const tc = this.towerChest;
      if (tc.y < cullBelowY) {
        this.removeTowerChest();
      } else {
        tc.mesh.rotation.y += dt * 1.8;
        const bob = Math.sin(time * 3.5) * 0.14;
        const tr = getPerimeterTransformInto(tc.s, 0.85, this._tmpTr);
        tc.mesh.position.set(tr.x, tc.y + bob, tr.z);
        if (!tc.announced && tc.y < player.y + 8.5) {
          tc.announced = true;
          collected.towerChestSpotted = tc.type;
        }
        const ds = Math.abs(shortestSDiff(player.s, tc.s));
        const dy = Math.abs(player.y + 0.45 - tc.y);
        if (ds < 0.85 && dy < 0.95) {
          collected.towerChest = tc.type;
          this.removeTowerChest();
        }
      }
    }

    return collected;
  }
}
