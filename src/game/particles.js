import * as THREE from 'three';
import { getPerimeterTransformInto, shortestSDiff } from './towerMath.js';
import { createRadialGlowTexture } from './pixelTextures.js';

const POOL_SIZE = 120;
const RING_POOL_SIZE = 10;
const STREAK_POOL_SIZE = 16;
const TRAIL_RAINBOW_COLS = [0xef4444, 0xf59e0b, 0x22c55e, 0x3b82f6, 0xa855f7];
const LANDING_PALETTES = {
  perfect: [0xfde047, 0xfef08a, 0x38bdf8],
  stars: [0xfbbf24, 0xf472b6, 0xa78bfa],
  fire: [0xf97316, 0xef4444, 0xfde047],
  ice: [0xbae6fd, 0x7dd3fc, 0xffffff],
  dust: [0xe2e8f0, 0xcbd5e1],
};

export class ParticleManager {
  constructor(scene) {
    this.scene = scene;
    this.quality = 'high'; // 'low' | 'medium' | 'high'

    // Pool principale di cubi con InstancedMesh (1 draw call, 0 allocazioni a runtime)
    this.cubeGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    this.cubeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
    });
    this.instanced = new THREE.InstancedMesh(this.cubeGeo, this.cubeMat, POOL_SIZE);
    this.instanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.instanced.frustumCulled = false;
    this.scene.add(this.instanced);

    this.particles = [];
    this._dummy = new THREE.Object3D();
    this._color = new THREE.Color();
    this._tmpTr = {};
    for (let i = 0; i < POOL_SIZE; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -9999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: -14,
        life: 0,
        maxLife: 0.3,
        scale: 1,
        rotSpeed: 0,
        rotY: 0,
      });
      this._dummy.position.set(0, -9999, 0);
      this._dummy.scale.setScalar(0.0001);
      this._dummy.updateMatrix();
      this.instanced.setMatrixAt(i, this._dummy.matrix);
      this.instanced.setColorAt(i, this._color.setHex(0xffffff));
    }
    this.nextIdx = 0;

    // Pool cerchi di vento (rimbalzo su tenda / ventola)
    this.ringGeo = new THREE.RingGeometry(0.28, 0.42, 20);
    this.rings = [];
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(this.ringGeo, mat);
      mesh.rotation.x = Math.PI / 2;
      mesh.visible = false;
      this.scene.add(mesh);
      this.rings.push({ active: false, mesh, mat, life: 0, maxLife: 0.35, startScale: 0.6, endScale: 2.2 });
    }
    this.nextRingIdx = 0;

    // Pool strisce di velocità (rimbalzo potente / razzo)
    this.streakGeo = new THREE.BoxGeometry(0.04, 0.65, 0.04);
    this.streaks = [];
    for (let i = 0; i < STREAK_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(this.streakGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.streaks.push({ active: false, mesh, mat, life: 0, maxLife: 0.25, vy: -8 });
    }
    this.nextStreakIdx = 0;

    // Ombra a terra morbida con gradiente radiale
    this.groundShadowGeo = new THREE.PlaneGeometry(0.92, 0.92);
    this.groundShadowMat = new THREE.MeshBasicMaterial({
      map: createRadialGlowTexture('rgba(0,0,0,0.8)', 'rgba(0,0,0,0)'),
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
    });
    this.groundShadow = new THREE.Mesh(this.groundShadowGeo, this.groundShadowMat);
    this.groundShadow.rotation.x = -Math.PI / 2;
    this.groundShadow.visible = false;
    this.scene.add(this.groundShadow);
  }

  setQuality(q) {
    this.quality = q;
  }

  reset() {
    for (let i = 0; i < POOL_SIZE; i++) {
      this.particles[i].active = false;
      this._dummy.position.set(0, -9999, 0);
      this._dummy.scale.setScalar(0.0001);
      this._dummy.updateMatrix();
      this.instanced.setMatrixAt(i, this._dummy.matrix);
    }
    this.instanced.instanceMatrix.needsUpdate = true;
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const s of this.streaks) {
      s.active = false;
      s.mesh.visible = false;
    }
    this.groundShadow.visible = false;
  }

  spawnCube(x, y, z, vx, vy, vz, colorHex, maxLife = 0.35, scale = 1, gravity = -12) {
    const p = this.particles[this.nextIdx];
    this.nextIdx = (this.nextIdx + 1) % POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.gravity = gravity;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.scale = scale;
    p.rotSpeed = (Math.random() - 0.5) * 10;
    p.rotY = 0;
    this._color.setHex(colorHex);
    this.instanced.setColorAt(this.nextIdx === 0 ? POOL_SIZE - 1 : this.nextIdx - 1, this._color);
    if (this.instanced.instanceColor) {
      this.instanced.instanceColor.needsUpdate = true;
    }
  }

  _countScale(n) {
    if (this.quality === 'low') return Math.max(1, Math.floor(n * 0.4));
    if (this.quality === 'medium') return Math.max(1, Math.floor(n * 0.7));
    return n;
  }

  spawnLandingDust(s, y, style = 'dust') {
    const tr = getPerimeterTransformInto(s, 0.78, this._tmpTr);
    const count = this._countScale(style === 'perfect' ? 10 : 6);
    const palette = LANDING_PALETTES[style] || LANDING_PALETTES.dust;

    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + Math.random() * 0.5;
      const spd = style === 'perfect' ? 2.4 + Math.random() * 1.4 : 1.1 + Math.random() * 1.2;
      const col = palette[i % palette.length];
      this.spawnCube(
        tr.x + Math.cos(ang) * 0.16,
        y + 0.08,
        tr.z + Math.sin(ang) * 0.16,
        Math.cos(ang) * spd,
        (style === 'perfect' ? 1.8 : 0.8) + Math.random() * 1.1,
        Math.sin(ang) * spd,
        col,
        style === 'perfect' ? 0.42 : 0.28,
        style === 'perfect' ? 1.15 : 0.9,
        -9
      );
    }
  }

  spawnCornerSparks(s, y) {
    const tr = getPerimeterTransformInto(s, 0.78, this._tmpTr);
    const count = this._countScale(10);
    for (let i = 0; i < count; i++) {
      const col = i % 2 === 0 ? 0x38bdf8 : 0xfef08a;
      this.spawnCube(
        tr.x + (Math.random() - 0.5) * 0.25,
        y + 0.35 + Math.random() * 0.25,
        tr.z + (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 4.5,
        1.5 + Math.random() * 3.0,
        (Math.random() - 0.5) * 4.5,
        col,
        0.34,
        0.85,
        -12
      );
    }
  }

  spawnFragileFragments(s, y, colorHex = null, colorHex2 = null) {
    const tr = getPerimeterTransformInto(s, 0.85, this._tmpTr);
    const count = this._countScale(12);
    const c1 = colorHex != null ? colorHex : 0xf59e0b;
    const c2 = colorHex2 != null ? colorHex2 : (colorHex != null ? colorHex : 0xfef3c7);
    for (let i = 0; i < count; i++) {
      const col = i % 2 === 0 ? c1 : c2;
      this.spawnCube(
        tr.x + (Math.random() - 0.5) * 1.1,
        y + (Math.random() - 0.5) * 0.15,
        tr.z + (Math.random() - 0.5) * 1.1,
        (Math.random() - 0.5) * 3.2,
        -0.5 + Math.random() * 2.0,
        (Math.random() - 0.5) * 3.2,
        col,
        0.55,
        2.1,
        -20
      );
    }
  }

  spawnRefugeImpact(s, y, colorHex = 0xf59e0b, withFlash = true) {
    const tr = getPerimeterTransformInto(s, 0.85, this._tmpTr);
    if (withFlash) {
      this.spawnBounceRing(s, y, 0xfef08a);
      const flashCount = this._countScale(4);
      for (let i = 0; i < flashCount; i++) {
        this.spawnCube(
          tr.x + (Math.random() - 0.5) * 0.4,
          y + 0.05,
          tr.z + (Math.random() - 0.5) * 0.4,
          (Math.random() - 0.5) * 3.5,
          1.2 + Math.random() * 1.8,
          (Math.random() - 0.5) * 3.5,
          0xffffff,
          0.22,
          1.1,
          -10
        );
      }
    }
    const count = this._countScale(10);
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      const tx = -tr.nz * side;
      const tz = tr.nx * side;
      const spd = 2.4 + Math.random() * 2.2;
      this.spawnCube(
        tr.x + (Math.random() - 0.5) * 0.5,
        y + 0.08,
        tr.z + (Math.random() - 0.5) * 0.5,
        tx * spd + tr.nx * (0.6 + Math.random()),
        1.0 + Math.random() * 2.0,
        tz * spd + tr.nz * (0.6 + Math.random()),
        colorHex,
        0.55,
        1.15,
        -18
      );
    }
  }

  spawnBounceRing(s, y, colorHex = 0x38bdf8) {
    const tr = getPerimeterTransformInto(s, 0.78, this._tmpTr);
    const r = this.rings[this.nextRingIdx];
    this.nextRingIdx = (this.nextRingIdx + 1) % RING_POOL_SIZE;
    r.active = true;
    r.life = 0.35;
    r.maxLife = 0.35;
    r.startScale = 0.7;
    r.endScale = 2.4;
    r.mat.color.setHex(colorHex);
    r.mat.opacity = 0.85;
    r.mesh.position.set(tr.x, y + 0.08, tr.z);
    r.mesh.scale.setScalar(r.startScale);
    r.mesh.visible = true;
  }

  spawnSpeedStreak(s, y, colorHex = 0xe0f2fe) {
    const tr = getPerimeterTransformInto(s, 0.78, this._tmpTr);
    const st = this.streaks[this.nextStreakIdx];
    this.nextStreakIdx = (this.nextStreakIdx + 1) % STREAK_POOL_SIZE;
    st.active = true;
    st.life = 0.24;
    st.maxLife = 0.24;
    st.vy = -5.5;
    st.mat.color.setHex(colorHex);
    st.mat.opacity = 0.75;
    st.mesh.position.set(
      tr.x + (Math.random() - 0.5) * 0.55,
      y + 0.3 + Math.random() * 0.4,
      tr.z + (Math.random() - 0.5) * 0.55
    );
    st.mesh.visible = true;
  }

  spawnTrailTick(s, y, trailId) {
    if (trailId === 'none') return;
    const tr = getPerimeterTransformInto(s, 0.78, this._tmpTr);
    let col = 0x38bdf8;
    if (trailId === 'rainbow') {
      col = TRAIL_RAINBOW_COLS[Math.floor(Math.random() * TRAIL_RAINBOW_COLS.length)];
    } else if (trailId === 'sparks') {
      col = Math.random() < 0.5 ? 0xfde047 : 0xf97316;
    } else if (trailId === 'smoke') {
      col = 0xcbd5e1;
    } else if (trailId === 'neon') {
      col = Math.random() < 0.5 ? 0x22d3ee : 0xe879f9;
    } else if (trailId === 'gold') {
      col = 0xfacc15;
    } else if (trailId === 'furia') {
      col = Math.random() < 0.5 ? 0xf97316 : 0xfacc15;
    }
    this.spawnCube(
      tr.x + (Math.random() - 0.5) * 0.22,
      y + 0.22,
      tr.z + (Math.random() - 0.5) * 0.22,
      (Math.random() - 0.5) * 0.6,
      -0.6 - Math.random() * 0.6,
      (Math.random() - 0.5) * 0.6,
      col,
      0.28,
      trailId === 'smoke' ? 1.25 : 0.75,
      -2
    );
  }

  updateGroundShadow(playerS, playerY, platforms) {
    let bestTop = -Infinity;
    for (let i = 0; i < platforms.length; i++) {
      const plat = platforms[i];
      if (plat.broken) continue;
      if (plat.type === 'blink' && !plat.solid) continue;
      const top = plat.y + plat.topOffset;
      if (top <= playerY + 0.08 && top > bestTop && playerY - top < 9.0) {
        const distS = Math.abs(shortestSDiff(playerS, plat.s));
        if (distS <= plat.halfWidth + 0.34) {
          bestTop = top;
        }
      }
    }
    if (bestTop > -Infinity) {
      const tr = getPerimeterTransformInto(playerS, 0.78, this._tmpTr);
      const dy = Math.max(0, playerY - bestTop);
      const t = Math.max(0, 1 - dy / 9.0);
      this.groundShadow.position.set(tr.x, bestTop + 0.02, tr.z);
      this.groundShadow.scale.setScalar(0.5 + 0.55 * t);
      this.groundShadowMat.opacity = 0.65 * t;
      this.groundShadow.visible = true;
    } else {
      this.groundShadow.visible = false;
    }
  }

  update(dt) {
    let dirty = false;
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        this._dummy.position.set(0, -9999, 0);
        this._dummy.scale.setScalar(0.0001);
        this._dummy.updateMatrix();
        this.instanced.setMatrixAt(i, this._dummy.matrix);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rotY += p.rotSpeed * dt;
      const ratio = p.life / p.maxLife;
      this._dummy.position.set(p.x, p.y, p.z);
      this._dummy.rotation.y = p.rotY;
      this._dummy.scale.setScalar(Math.max(0.01, p.scale * ratio));
      this._dummy.updateMatrix();
      this.instanced.setMatrixAt(i, this._dummy.matrix);
    }
    if (dirty) {
      this.instanced.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const prog = 1 - r.life / r.maxLife;
      const sc = r.startScale + (r.endScale - r.startScale) * prog;
      r.mesh.scale.setScalar(sc);
      r.mat.opacity = 0.85 * (1 - prog);
    }

    for (let i = 0; i < STREAK_POOL_SIZE; i++) {
      const st = this.streaks[i];
      if (!st.active) continue;
      st.life -= dt;
      if (st.life <= 0) {
        st.active = false;
        st.mesh.visible = false;
        continue;
      }
      st.mesh.position.y += st.vy * dt;
      st.mat.opacity = 0.75 * (st.life / st.maxLife);
    }
  }
}
