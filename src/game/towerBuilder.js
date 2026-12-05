import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TOWER_HALF } from './towerMath.js';
import { getBiomeForHeight } from './biomes.js';
import {
  createBrickTexture,
  createGridTexture,
  createWindowTexture,
  configurePixelTexture,
  createNormalMapFromTexture,
} from './pixelTextures.js';

const CHUNK_HEIGHT = 8.0;

export class TowerBuilder {
  constructor(scene) {
    this.scene = scene;
    this.chunks = [];
    this.chunkPool = [];
    this.allocCount = 0;
    this.nextChunkIndex = -1; // Start slightly below 0 for base
    this.texCache = {};
    this.matCache = {};
    this.quality = 'high';

    const coreGeo = new THREE.BoxGeometry(TOWER_HALF * 2, CHUNK_HEIGHT, TOWER_HALF * 2);
    const trimGeo = new THREE.BoxGeometry(TOWER_HALF * 2 + 0.16, 0.24, TOWER_HALF * 2 + 0.16);
    trimGeo.translate(0, -CHUNK_HEIGHT * 0.5 + 0.12, 0);

    // Pilastri d'angolo (cantonali) uniti nella geometria del blocco
    const pillarParts = [trimGeo];
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = new THREE.BoxGeometry(0.26, CHUNK_HEIGHT, 0.26);
        p.translate(sx * (TOWER_HALF - 0.04), 0, sz * (TOWER_HALF - 0.04));
        pillarParts.push(p);
      }
    }
    const mergedTrim = mergeGeometries(pillarParts, false);
    pillarParts.forEach((g) => g.dispose());

    this.chunkGeo = mergeGeometries([coreGeo, mergedTrim], true);
    coreGeo.dispose();
    mergedTrim.dispose();

    this.winGeo = new THREE.BoxGeometry(0.95, 1.35, 0.08);
    this.decoGeoCache = {};
    this.plaqueGeo = new THREE.PlaneGeometry(1.1, 0.44);
    this.plaqueMatCache = {};
    this._dummy = new THREE.Object3D();
  }

  getBiomeDecoGeo(biomeId) {
    if (this.decoGeoCache[biomeId]) return this.decoGeoCache[biomeId];
    const parts = [];
    const addBox = (w, h, d, x, y, z) => {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      parts.push(g);
    };
    const surface = TOWER_HALF + 0.08;
    if (biomeId === 'balconies') {
      // Condizionatori e tubo grondaia
      addBox(0.55, 0.38, 0.24, -0.8, 0.3, surface);
      addBox(0.12, CHUNK_HEIGHT, 0.12, 2.3, 0, surface - 0.02);
      addBox(0.55, 0.38, 0.24, 0.9, -0.4, -surface);
    } else if (biomeId === 'awnings') {
      // Insegne negozi e lampioncini
      addBox(1.5, 0.42, 0.12, 0, 0.2, surface);
      addBox(0.22, 0.3, 0.22, -2.1, 0.4, surface + 0.08);
      addBox(1.5, 0.42, 0.12, 0, -0.3, -surface);
    } else if (biomeId === 'industrial') {
      // Tubi metallici e travi impalcatura
      addBox(3.6, 0.14, 0.14, 0, 0.8, surface);
      addBox(0.14, 3.2, 0.14, -1.8, -0.6, surface);
      addBox(0.14, 3.2, 0.14, 1.8, -0.6, -surface);
    } else if (biomeId === 'neon') {
      // Insegne al neon e antenne
      addBox(1.4, 0.22, 0.1, -0.6, 0.5, surface);
      addBox(0.16, 1.2, 0.1, 2.0, 0.9, surface);
      addBox(1.4, 0.22, 0.1, 0.6, -0.4, -surface);
    } else {
      // Pannelli solari / parabole
      addBox(1.2, 0.65, 0.1, 0, 0.4, surface);
      addBox(0.24, 0.8, 0.24, -1.9, 0.2, -surface);
    }
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    this.decoGeoCache[biomeId] = merged;
    return merged;
  }

  getTransitionPlaqueMat(meters) {
    if (this.plaqueMatCache[meters]) return this.plaqueMatCache[meters];
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 48;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 128, 48);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 44);
    ctx.fillStyle = '#facc15';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${meters} m`, 64, 25);
    const tex = new THREE.CanvasTexture(c);
    configurePixelTexture(tex, true);
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    this.plaqueMatCache[meters] = mat;
    return mat;
  }

  setQuality(q) {
    this.quality = q;
  }

  getBiomeMaterials(biome) {
    const key = `${this.quality === 'high' ? 'h' : 'l'}_${biome.id}`;
    if (!this.matCache[key]) {
      const { wallTex, winTex } = this.getBiomeTextures(biome);
      const isHigh = this.quality === 'high';
      const wallNormal = isHigh ? createNormalMapFromTexture(wallTex, 1.5) : null;
      const coreMat = isHigh
        ? new THREE.MeshStandardMaterial({
            map: wallTex,
            normalMap: wallNormal,
            normalScale: new THREE.Vector2(0.45, 0.45),
            roughness: 0.88,
          })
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

  disposeChunkGroup(group) {
    group.traverse((obj) => {
      if (obj.isInstancedMesh) {
        obj.dispose();
      }
    });
  }

  reset(startY = 0) {
    for (const c of this.chunks) {
      this.scene.remove(c.group);
      this.chunkPool.push(c);
    }
    this.chunks = [];
    this.nextChunkIndex = Math.floor(startY / CHUNK_HEIGHT) - 1;
  }

  ensureGeneratedUpTo(targetY, cullBelowY, maxChunks = Infinity) {
    let built = 0;
    while (this.nextChunkIndex * CHUNK_HEIGHT < targetY && built < maxChunks) {
      this.spawnChunk(this.nextChunkIndex);
      this.nextChunkIndex++;
      built++;
    }

    for (let i = this.chunks.length - 1; i >= 0; i--) {
      if (this.chunks[i].topY < cullBelowY) {
        const c = this.chunks[i];
        this.scene.remove(c.group);
        this.chunkPool.push(c);
        this.chunks.splice(i, 1);
      }
    }
  }

  spawnChunk(index) {
    const baseY = index * CHUNK_HEIGHT;
    const heightMeters = Math.max(0, Math.floor(baseY));
    const biome = getBiomeForHeight(heightMeters);
    const { pair, trimMat, winMat } = this.getBiomeMaterials(biome);
    const showPlaque =
      biome.startHeight > 0 && baseY <= biome.startHeight && baseY + CHUNK_HEIGHT > biome.startHeight;

    let chunk = this.chunkPool.pop();
    if (!chunk) {
      this.allocCount += 1;
      const group = new THREE.Group();
      const core = new THREE.Mesh(this.chunkGeo, pair);
      core.receiveShadow = true;
      group.add(core);

      const deco = new THREE.Mesh(this.getBiomeDecoGeo(biome.id), trimMat);
      group.add(deco);

      const plaque = new THREE.Mesh(
        this.plaqueGeo,
        showPlaque ? this.getTransitionPlaqueMat(biome.startHeight) : this.getTransitionPlaqueMat(40)
      );
      plaque.position.set(0, -CHUNK_HEIGHT * 0.5 + 0.45, TOWER_HALF + 0.12);
      group.add(plaque);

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

      chunk = { index, topY: 0, group, core, deco, plaque, winInstanced };
    } else {
      chunk.core.material = pair;
      chunk.deco.material = trimMat;
      chunk.winInstanced.material = winMat;
    }

    chunk.index = index;
    chunk.topY = baseY + CHUNK_HEIGHT;
    chunk.group.position.y = baseY + CHUNK_HEIGHT * 0.5;
    if (this.quality !== 'low') {
      chunk.deco.visible = true;
      chunk.deco.geometry = this.getBiomeDecoGeo(biome.id);
    } else {
      chunk.deco.visible = false;
    }
    if (showPlaque) {
      chunk.plaque.visible = true;
      chunk.plaque.material = this.getTransitionPlaqueMat(biome.startHeight);
    } else {
      chunk.plaque.visible = false;
    }

    this.scene.add(chunk.group);
    this.chunks.push(chunk);
  }
}
