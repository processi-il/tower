import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
    this.quality = 'high';

    const coreGeo = new THREE.BoxGeometry(TOWER_HALF * 2, CHUNK_HEIGHT, TOWER_HALF * 2);
    const trimGeo = new THREE.BoxGeometry(TOWER_HALF * 2 + 0.16, 0.24, TOWER_HALF * 2 + 0.16);
    trimGeo.translate(0, -CHUNK_HEIGHT * 0.5 + 0.12, 0);
    this.chunkGeo = mergeGeometries([coreGeo, trimGeo], true);
    coreGeo.dispose();
    trimGeo.dispose();

    this.winGeo = new THREE.BoxGeometry(0.95, 1.35, 0.08);
    this._dummy = new THREE.Object3D();
  }

  setQuality(q) {
    this.quality = q;
  }

  getBiomeMaterials(biome) {
    const key = `${this.quality === 'high' ? 'h' : 'l'}_${biome.id}`;
    if (!this.matCache[key]) {
      const { wallTex, winTex } = this.getBiomeTextures(biome);
      const isHigh = this.quality === 'high';
      const coreMat = isHigh
        ? new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.9 })
        : new THREE.MeshLambertMaterial({ map: wallTex });
      const trimMat = isHigh
        ? new THREE.MeshStandardMaterial({ color: biome.trimColor, roughness: 0.7 })
        : new THREE.MeshLambertMaterial({ color: biome.trimColor });
      const emissiveHex = biome.id === 'neon' || biome.id === 'stratosphere' ? biome.windowColor : 0x000000;
      const emissiveInt = biome.id === 'neon' || biome.id === 'stratosphere' ? 0.4 : 0;
      const winMat = isHigh
        ? new THREE.MeshStandardMaterial({
            map: winTex,
            roughness: 0.4,
            emissive: emissiveHex,
            emissiveIntensity: emissiveInt,
          })
        : new THREE.MeshLambertMaterial({
            map: winTex,
            emissive: emissiveHex,
            emissiveIntensity: emissiveInt,
          });
      this.matCache[key] = { coreMat, trimMat, winMat, pair: [coreMat, trimMat] };
    }
    return this.matCache[key];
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

    const { pair, winMat } = this.getBiomeMaterials(biome);

    const core = new THREE.Mesh(this.chunkGeo, pair);
    core.receiveShadow = true;
    group.add(core);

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
