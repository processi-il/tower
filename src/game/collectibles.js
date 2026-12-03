import * as THREE from 'three';
import { getPerimeterTransform, shortestSDiff, wrapS } from './towerMath.js';
import { getUpgradeLevel } from './economy.js';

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

export class CollectibleManager {
  constructor(scene) {
    this.scene = scene;
    this.items = []; // coins & powerups
    this.flags = []; // checkpoint flags
    this.rng = mulberry32(12345);
    this.nextCoinY = 4;
    this.nextPowerupY = 38;
    this.nextCheckpointY = 50;

    // Geometrie e materiali condivisi (zero allocazioni a runtime)
    this.coinGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12);
    this.coinGeo.rotateX(Math.PI / 2);
    this.coinMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.45,
      metalness: 0.5,
      roughness: 0.25,
    });

    this.powerGeo = new THREE.OctahedronGeometry(0.32, 0);
    this.powerRingGeo = new THREE.TorusGeometry(0.42, 0.04, 6, 16);
    this.powerMats = {};
    for (const [key, info] of Object.entries(POWERUP_INFO)) {
      this.powerMats[key] = new THREE.MeshStandardMaterial({
        color: info.color,
        emissive: info.color,
        emissiveIntensity: 0.65,
        roughness: 0.2,
      });
    }

    this.poleGeo = new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8);
    this.poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.4, roughness: 0.3 });
    this.flagGeo = new THREE.BoxGeometry(0.6, 0.35, 0.05);
    this.flagMatOff = new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xd97706,
      emissiveIntensity: 0.4,
    });
    this.flagMatOn = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      emissive: 0x16a34a,
      emissiveIntensity: 0.7,
    });
  }

  reset(startY = 0, seed = 12345) {
    for (const it of this.items) {
      this.scene.remove(it.mesh);
    }
    this.items = [];
    for (const f of this.flags) {
      this.scene.remove(f.group);
    }
    this.flags = [];
    this.rng = mulberry32((seed ^ 0x9e3779b9) >>> 0);
    this.nextCoinY = startY + 3.5;
    this.nextPowerupY = startY + 38 + this.rng() * 14;
    this.nextCheckpointY = Math.max(50, Math.ceil((startY + 1) / 50) * 50);
  }

  spawnCoin(s, y) {
    const mesh = new THREE.Mesh(this.coinGeo, this.coinMat);
    const tr = getPerimeterTransform(s, 0.78);
    mesh.position.set(tr.x, y, tr.z);
    this.scene.add(mesh);
    this.items.push({
      kind: 'coin',
      s: wrapS(s),
      y,
      mesh,
      collected: false,
      phase: this.rng() * Math.PI * 2,
    });
  }

  spawnPowerup(s, y, forcedType = null) {
    let type = forcedType;
    if (!type) {
      const heartBonus = getUpgradeLevel('heart') * 0.06;
      const r = this.rng();
      if (r < 0.24) type = 'magnet';
      else if (r < 0.48) type = 'shield';
      else if (r < 0.68) type = 'rocket';
      else if (r < 0.86 - heartBonus) type = 'slowmo';
      else type = 'heart';
    }

    const group = new THREE.Group();
    const core = new THREE.Mesh(this.powerGeo, this.powerMats[type]);
    const ring = new THREE.Mesh(this.powerRingGeo, this.powerMats[type]);
    ring.rotation.x = Math.PI / 2;
    group.add(core, ring);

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

  spawnCheckpointFlag(plat) {
    const group = new THREE.Group();
    const pole = new THREE.Mesh(this.poleGeo, this.poleMat);
    pole.position.y = 0.7;
    const flag = new THREE.Mesh(this.flagGeo, this.flagMatOff);
    flag.position.set(0.32, 1.18, 0);
    group.add(pole, flag);

    const tr = getPerimeterTransform(plat.s, 0.85);
    group.position.set(tr.x, plat.y + plat.topOffset, tr.z);
    group.rotation.y = tr.angle;
    this.scene.add(group);
    this.flags.push({
      plat,
      group,
      flag,
      s: plat.s,
      y: plat.y + plat.topOffset,
      activated: false,
    });
  }

  ensureGeneratedUpTo(targetY, platforms, mode = 'classic') {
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
        this.spawnPowerup(candidate.s, candidate.y + candidate.topOffset + 1.15, type);
        this.nextPowerupY = candidate.y + 52 + this.rng() * 20;
      } else {
        this.nextPowerupY += 8;
      }
    }

    // Genera bandierine checkpoint ogni 50 m
    while (this.nextCheckpointY < targetY) {
      const candidate = platforms.find(
        (p) =>
          !p.broken &&
          p.isMainPath &&
          (p.type === 'balcony' || p.type === 'steel') &&
          p.y >= this.nextCheckpointY - 3 &&
          p.y <= this.nextCheckpointY + 5
      );
      if (candidate) {
        this.spawnCheckpointFlag(candidate);
        this.nextCheckpointY += 50;
      } else {
        break;
      }
    }
  }

  update(dt, time, player, magnetActive, cullBelowY) {
    const collected = { coins: 0, powerups: [], checkpoint: null };

    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (it.y < cullBelowY || it.collected) {
        this.scene.remove(it.mesh);
        this.items.splice(i, 1);
        continue;
      }

      it.mesh.rotation.y += dt * (it.kind === 'coin' ? 3.2 : 2.2);
      const bob = Math.sin(time * 4 + it.phase) * 0.12;

      // Magnete attira le monete vicine
      if (it.kind === 'coin' && magnetActive) {
        const ds = shortestSDiff(it.s, player.s);
        const dy = player.y + 0.5 - it.y;
        const dist = Math.hypot(ds, dy);
        if (dist < 6.5 && dist > 0.01) {
          const pull = Math.min(1, dt * 8.5);
          it.s = wrapS(it.s + ds * pull);
          it.y += dy * pull;
        }
      }

      const tr = getPerimeterTransform(it.s, it.kind === 'coin' ? 0.78 : 0.85);
      it.mesh.position.set(tr.x, it.y + bob, tr.z);

      const ds = Math.abs(shortestSDiff(player.s, it.s));
      const dy = Math.abs(player.y + 0.45 - it.y);
      if (ds < 0.75 && dy < 0.85) {
        it.collected = true;
        if (it.kind === 'coin') {
          collected.coins += 1;
        } else {
          collected.powerups.push(it.type);
        }
      }
    }

    for (let i = this.flags.length - 1; i >= 0; i--) {
      const f = this.flags[i];
      if (f.y < cullBelowY) {
        this.scene.remove(f.group);
        this.flags.splice(i, 1);
        continue;
      }
      if (!f.activated && player.y >= f.y - 0.5 && Math.abs(shortestSDiff(player.s, f.s)) < 1.8) {
        f.activated = true;
        f.flag.material = this.flagMatOn;
        collected.checkpoint = { s: f.s, y: f.y };
      }
    }

    return collected;
  }
}
