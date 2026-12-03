import * as THREE from 'three';
import { TOWER_HALF } from './towerMath.js';
import { getBiomeForHeight } from './biomes.js';
import { createBrickTexture, createGridTexture, createWindowTexture } from './pixelTextures.js';

const CHUNK_HEIGHT = 8.0;

export class TowerBuilder {
  constructor(scene) {
    this.scene = scene;
    this.chunks = [];
    this.nextChunkIndex = -1; // Start slightly below 0 for base
    this.texCache = {};
    this.matCache = {};

    this.coreGeo = new THREE.BoxGeometry(TOWER_HALF * 2, CHUNK_HEIGHT, TOWER_HALF * 2);
    this.trimGeo = new THREE.BoxGeometry(TOWER_HALF * 2 + 0.16, 0.24, TOWER_HALF * 2 + 0.16);
    this.winGeo = new THREE.BoxGeometry(0.95, 1.35, 0.08);
    this._dummy = new THREE.Object3D();
  }

  getBiomeMaterials(biome) {
    if (!this.matCache[biome.id]) {
      const { wallTex, winTex } = this.getBiomeTextures(biome);
      const coreMat = new THREE.MeshStandardMaterial({
        map: wallTex,
        roughness: 0.9,
      });
      const trimMat = new THREE.MeshStandardMaterial({
        color: biome.trimColor,
        roughness: 0.7,
      });
      const winMat = new THREE.MeshStandardMaterial({
        map: winTex,
        roughness: 0.4,
        emissive: biome.id === 'neon' || biome.id === 'stratosphere' ? biome.windowColor : 0x000000,
        emissiveIntensity: biome.id === 'neon' || biome.id === 'stratosphere' ? 0.4 : 0,
      });
      this.matCache[biome.id] = { coreMat, trimMat, winMat };
    }
    return this.matCache[biome.id];
  }

  getBiomeTextures(biome) {
    if (!this.texCache[biome.id]) {
      const hex = '#' + biome.wallColor.toString(16).padStart(6, '0');
      const winHex = '#' + biome.windowColor.toString(16).padStart(6, '0');
      const trimHex = '#' + biome.trimColor.toString(16).padStart(6, '0');
      const wallTex =
        biome.id === 'neon' || biome.id === 'stratosphere'
          ? createGridTexture(hex, 'rgba(56, 189, 248, 0.16)')
          : createBrickTexture(hex, 'rgba(0,0,0,0.09)', 4, 5);
      const winTex = createWindowTexture(winHex, trimHex);
      this.texCache[biome.id] = { wallTex, winTex };
    }
    return this.texCache[biome.id];
  }

  reset(startY = 0) {
    for (const c of this.chunks) {
      this.scene.remove(c.group);
    }
    this.chunks = [];
    this.nextChunkIndex = Math.floor(startY / CHUNK_HEIGHT) - 1;
  }

  ensureGeneratedUpTo(targetY, cullBelowY) {
    while (this.nextChunkIndex * CHUNK_HEIGHT < targetY) {
      this.spawnChunk(this.nextChunkIndex);
      this.nextChunkIndex++;
    }

    for (let i = this.chunks.length - 1; i >= 0; i--) {
      if (this.chunks[i].topY < cullBelowY) {
        this.scene.remove(this.chunks[i].group);
        this.chunks.splice(i, 1);
      }
    }
  }

  spawnChunk(index) {
    const baseY = index * CHUNK_HEIGHT;
    const heightMeters = Math.max(0, Math.floor(baseY));
    const biome = getBiomeForHeight(heightMeters);

    const group = new THREE.Group();
    group.position.y = baseY + CHUNK_HEIGHT * 0.5;

    const { coreMat, trimMat, winMat } = this.getBiomeMaterials(biome);

    const core = new THREE.Mesh(this.coreGeo, coreMat);
    core.receiveShadow = true;
    group.add(core);

    // Architectural trim band at bottom of chunk
    const trim = new THREE.Mesh(this.trimGeo, trimMat);
    trim.position.y = -CHUNK_HEIGHT * 0.5 + 0.12;
    group.add(trim);

    // Pixelated windows on all 4 faces (2 rows x 2 cols per face) via InstancedMesh
    const winInstanced = new THREE.InstancedMesh(this.winGeo, winMat, 16);
    const rowOffsets = [-1.8, 1.8];
    const colOffsets = [-1.45, 1.45];
    let idx = 0;

    for (let face = 0; face < 4; face++) {
      for (const ry of rowOffsets) {
        for (const cx of colOffsets) {
          this._dummy.position.set(0, ry, 0);
          this._dummy.rotation.set(0, 0, 0);
          if (face === 0) {
            this._dummy.position.x = cx;
            this._dummy.position.z = TOWER_HALF + 0.02;
          } else if (face === 1) {
            this._dummy.rotation.y = Math.PI / 2;
            this._dummy.position.x = TOWER_HALF + 0.02;
            this._dummy.position.z = cx;
          } else if (face === 2) {
            this._dummy.position.x = cx;
            this._dummy.position.z = -TOWER_HALF - 0.02;
          } else {
            this._dummy.rotation.y = Math.PI / 2;
            this._dummy.position.x = -TOWER_HALF - 0.02;
            this._dummy.position.z = cx;
          }
          this._dummy.updateMatrix();
          winInstanced.setMatrixAt(idx++, this._dummy.matrix);
        }
      }
    }
    winInstanced.instanceMatrix.needsUpdate = true;
    group.add(winInstanced);

    this.scene.add(group);
    this.chunks.push({
      index,
      topY: baseY + CHUNK_HEIGHT,
      group,
    });
  }
}
