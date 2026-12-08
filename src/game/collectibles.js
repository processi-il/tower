import * as THREE from 'three';
import { getPerimeterTransform, getPerimeterTransformInto, shortestSDiff, wrapS } from './towerMath.js';
import { getUpgradeLevel } from './economy.js';
import { saveManager } from './save.js';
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
// Ricompense legate al rischio: più monete sulle piattaforme rischiose, colonna sui rimbalzi
const TIPI_RISCHIOSI = new Set(['moving', 'blink', 'fragile_awning']);
const TIPI_CON_RICOMPENSA = new Set(['moving', 'blink', 'fragile_awning', 'awning', 'fan']);

// Vero se il punto (s, y) cade dentro il volume di una piattaforma: entro halfWidth + 0,15 in s
// (con l'escursione delle mobili) e tra il fondo (y - 0,15) e la sommità + 0,35.
function dentroUnaPiattaforma(platforms, s, y) {
  for (let i = 0; i < platforms.length; i++) {
    const p = platforms[i];
    if (p.broken) continue;
    if (y < p.y - 0.15 || y > p.y + p.topOffset + 0.35) continue;
    const pS = p.type === 'moving' ? p.baseS : p.s;
    const pR = p.type === 'moving' ? p.range : 0;
    if (Math.abs(shortestSDiff(s, pS)) <= p.halfWidth + pR + 0.15) return true;
  }
  return false;
}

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
    this.bauliTorre = []; // baule/i rari previsti per questa partita: { y, type, fatto }
    this.primoScudoPendente = false;
    this.moneteTendaIniziale = false;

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

    // Nelle prime 5 partite il primo potenziamento arriva presto (14-22 m) ed è uno scudo
    this.primoScudoPendente = false;
    this.moneteTendaIniziale = startY >= 14;
    if (startY < 14 && (saveManager.data?.stats?.gamesPlayed || 0) < 5) {
      this.primoScudoPendente = true;
      this.nextPowerupY = startY + 14 + this.rng() * 3;
    }

    // Bauli rari sulla torre: ~1 partita su 6 tra 44 e ~109 m (mai prima dei 40 m)
    // e una seconda possibilità, ~1 su 8, tra 150 e 300 m
    this.bauliTorre = [];
    if (this.rng() < 1 / 6) {
      const y = Math.max(44, startY + 44) + this.rng() * 65;
      this.bauliTorre.push({ y, type: this.rng() < 0.65 ? 'legno' : 'argento', fatto: false });
    }
    if (this.rng() < 1 / 8) {
      const y = Math.max(150, startY + 150) + this.rng() * 150;
      this.bauliTorre.push({ y, type: this.rng() < 0.4 ? 'legno' : 'argento', fatto: false });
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
    // Monete della tenda garantita (14-22 m): colonna di 5 lungo il rimbalzo
    if (!this.moneteTendaIniziale) {
      const ultimaY0 = platforms.length ? platforms[platforms.length - 1].y : -Infinity;
      for (let i = 0; i < platforms.length; i++) {
        const t = platforms[i];
        if (!t.tendaIniziale || t.broken) continue;
        if (ultimaY0 < t.y + t.topOffset + 5.8) break; // si attende che la torre salga
        this.moneteTendaIniziale = true;
        this.spawnColonna(platforms, t.s, t.y + t.topOffset + 1.3, 0.85, 5);
        this.nextCoinY = Math.max(this.nextCoinY, t.y + 6);
        break;
      }
    }

    // Genera monete lungo il percorso principale
    while (this.nextCoinY < targetY) {
      // Tra le piattaforme della fascia si preferisce una rischiosa o a rimbalzo: lì la ricompensa
      let candidate = null;
      for (let i = 0; i < platforms.length; i++) {
        const p = platforms[i];
        if (p.y > this.nextCoinY + 4) break;
        if (p.broken || !p.isMainPath || p.y < this.nextCoinY) continue;
        if (!candidate) candidate = p;
        if (TIPI_CON_RICOMPENSA.has(p.type)) {
          candidate = p;
          break;
        }
      }
      if (!candidate) {
        this.nextCoinY += 4;
        continue;
      }
      // Si aspetta che le piattaforme generate arrivino sopra l'arco: una piattaforma nata dopo
      // non potrebbe più essere controllata e la moneta finirebbe al suo interno.
      // (Prima di ogni estrazione dell'rng, così il seed non dipende dal ritmo delle chiamate.)
      const ultimaY = platforms.length ? platforms[platforms.length - 1].y : -Infinity;
      if (ultimaY < candidate.y + candidate.topOffset + 6.0) break;
      const rischiosa = TIPI_RISCHIOSI.has(candidate.type);
      const count = rischiosa ? 5 + Math.floor(this.rng() * 2) : 3 + Math.floor(this.rng() * 3);
      const dir = this.rng() < 0.5 ? 1 : -1;
      const top = candidate.y + candidate.topOffset;
      let fattaColonna = false;
      if (candidate.type === 'awning' || candidate.type === 'fan') {
        // Colonna di 4 monete lungo il rimbalzo (apice ≈ 5 m sulla tenda, ≈ 6,5 m sulla ventola)
        const fan = candidate.type === 'fan';
        const y0 = top + (fan ? 1.6 : 1.3);
        const passo = fan ? 1.1 : 0.85;
        if (this.colonnaLibera(platforms, candidate.s, y0, passo, 4)) {
          this.spawnColonna(platforms, candidate.s, y0, passo, 4);
          fattaColonna = true;
        }
      }
      if (!fattaColonna) {
        for (let i = 0; i < count; i++) {
          const t = i / Math.max(1, count - 1);
          const cs = wrapS(candidate.s + dir * (t - 0.5) * 2.2);
          const cy = top + 0.9 + Math.sin(t * Math.PI) * 1.1;
          if (dentroUnaPiattaforma(platforms, cs, cy)) continue; // scarta le monete incastrate
          this.spawnCoin(cs, cy);
        }
      }
      this.nextCoinY = candidate.y + 7.5 + this.rng() * 6.5;
    }

    // Genera potenziamenti ogni ~55-70 m (niente cuori o scudi in Zen)
    while (this.nextPowerupY < targetY) {
      const candidate = platforms.find(
        (p) =>
          !p.broken &&
          p.isMainPath &&
          !p.tendaIniziale &&
          p.y >= this.nextPowerupY &&
          p.y <= this.nextPowerupY + 5
      );
      const ultimaY = platforms.length ? platforms[platforms.length - 1].y : -Infinity;
      const yPotenziamento = candidate ? candidate.y + candidate.topOffset + 1.15 : 0;
      if (candidate && ultimaY < yPotenziamento + 2.5) break; // si attende che la torre salga
      if (candidate && !dentroUnaPiattaforma(platforms, candidate.s, yPotenziamento)) {
        let type = null;
        if (mode === 'zen') {
          type = this.rng() < 0.5 ? 'magnet' : 'rocket';
        } else if (this.primoScudoPendente) {
          type = 'shield';
        }
        this.primoScudoPendente = false;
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
    let prossimo = null;
    for (let i = 0; i < this.bauliTorre.length; i++) {
      if (!this.bauliTorre[i].fatto) {
        prossimo = this.bauliTorre[i];
        break;
      }
    }
    if (
      prossimo &&
      !this.towerChest &&
      !isDebugRun &&
      mode !== 'zen' &&
      targetY >= prossimo.y
    ) {
      const candidate = platforms.find(
        (p) =>
          !p.broken && p.isMainPath && p.y >= prossimo.y - 3 && p.y <= prossimo.y + 6
      );
      if (candidate) {
        const y = candidate.y + candidate.topOffset + 0.95;
        const ultimaY = platforms[platforms.length - 1].y;
        if (dentroUnaPiattaforma(platforms, candidate.s, y)) {
          prossimo.y += 3; // posto occupato: si riprova un po' più su
        } else if (ultimaY >= y + 2.5) {
          prossimo.fatto = true;
          const type = prossimo.type;
          const model = createVoxelChest(type, 0.56);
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
  }

  // Vero se una colonna verticale di n monete non tocca nessuna piattaforma
  colonnaLibera(platforms, s, y0, passo, n) {
    for (let k = 0; k < n; k++) {
      if (dentroUnaPiattaforma(platforms, s, y0 + k * passo)) return false;
    }
    return true;
  }

  spawnColonna(platforms, s, y0, passo, n) {
    for (let k = 0; k < n; k++) {
      const y = y0 + k * passo;
      if (dentroUnaPiattaforma(platforms, s, y)) continue;
      this.spawnCoin(s, y);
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
