import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TOWER_HALF } from './towerMath.js';
import { createLavaTexture, createLavaGlowTexture } from './pixelTextures.js';

const NUM_BRACI = 20;

export class MinacciaLava {
  constructor(scene) {
    this.scene = scene;
    this.qualita = 'high';
    this._dummy = new THREE.Object3D();

    // 1. Superficie opaca
    this.lavaTex = createLavaTexture();
    const surfGeo = new THREE.PlaneGeometry(120, 120);
    surfGeo.rotateX(-Math.PI / 2);
    const surfMat = new THREE.MeshBasicMaterial({ map: this.lavaTex });
    this.surfaceMesh = new THREE.Mesh(surfGeo, surfMat);
    this.surfaceMesh.visible = false;
    this.scene.add(this.surfaceMesh);

    // 2. Cresta gialla attorno alla base della torre
    const barW = TOWER_HALF * 2 + 0.5;
    const barThick = 0.12;
    const barDepth = 0.25;
    const offset = TOWER_HALF + barDepth * 0.5;
    const b1 = new THREE.BoxGeometry(barW, barThick, barDepth);
    b1.translate(0, 0, offset);
    const b2 = new THREE.BoxGeometry(barW, barThick, barDepth);
    b2.translate(0, 0, -offset);
    const b3 = new THREE.BoxGeometry(barDepth, barThick, barW);
    b3.translate(offset, 0, 0);
    const b4 = new THREE.BoxGeometry(barDepth, barThick, barW);
    b4.translate(-offset, 0, 0);
    const crestGeo = mergeGeometries([b1, b2, b3, b4], false);
    b1.dispose();
    b2.dispose();
    b3.dispose();
    b4.dispose();
    const crestMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
    this.crestMesh = new THREE.Mesh(crestGeo, crestMat);
    this.crestMesh.visible = false;
    this.scene.add(this.crestMesh);

    // 3. Bagliore verticale (solo Media e Alta)
    this.glowTex = createLavaGlowTexture();
    const glowGeo = new THREE.CylinderGeometry(4.9, 4.9, 3.0, 24, 1, true);
    const glowMat = new THREE.MeshBasicMaterial({
      map: this.glowTex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.glowMesh = new THREE.Mesh(glowGeo, glowMat);
    this.glowMesh.visible = false;
    this.scene.add(this.glowMesh);

    // 4. Braci (solo Media e Alta)
    const emberGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    const emberMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.embersMesh = new THREE.InstancedMesh(emberGeo, emberMat, NUM_BRACI);
    this.embersMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.embersMesh.frustumCulled = false;
    this.embersMesh.visible = false;
    this.scene.add(this.embersMesh);

    this._emberProg = new Float32Array(NUM_BRACI);
    this._emberDur = new Float32Array(NUM_BRACI);
    this._emberAngOff = new Float32Array(NUM_BRACI);
    this._emberRad = new Float32Array(NUM_BRACI);
    for (let i = 0; i < NUM_BRACI; i++) {
      this._emberProg[i] = i / NUM_BRACI;
      this._emberDur[i] = 1.2 + ((i * 7) % 9) * 0.1;
      this._emberAngOff[i] = (((i * 13) % 21) / 20 - 0.5) * 1.0;
      this._emberRad[i] = 4.0 + ((i * 11) % 16) * 0.1;
    }
  }

  setQualita(q) {
    this.qualita = q;
    if (q === 'low') {
      this.glowMesh.visible = false;
      this.embersMesh.visible = false;
    }
  }

  nascondi() {
    this.surfaceMesh.visible = false;
    this.crestMesh.visible = false;
    this.glowMesh.visible = false;
    this.embersMesh.visible = false;
  }

  aggiorna(dt, lavaY, attiva, angoloCamera) {
    if (!attiva) {
      this.nascondi();
      return;
    }

    this.surfaceMesh.visible = true;
    this.surfaceMesh.position.y = lavaY;
    this.lavaTex.offset.x = (this.lavaTex.offset.x + dt * 0.05) % 1;
    this.lavaTex.offset.y = (this.lavaTex.offset.y + dt * 0.03) % 1;

    this.crestMesh.visible = true;
    this.crestMesh.position.y = lavaY + 0.03;

    const showFx = this.qualita !== 'low';
    this.glowMesh.visible = showFx;
    this.embersMesh.visible = showFx;

    if (showFx) {
      this.glowMesh.position.y = lavaY + 1.5;

      for (let i = 0; i < NUM_BRACI; i++) {
        let prog = this._emberProg[i] + dt / this._emberDur[i];
        if (prog >= 1) prog -= 1;
        this._emberProg[i] = prog;

        const ang = angoloCamera + this._emberAngOff[i];
        const rad = this._emberRad[i];
        const x = Math.sin(ang) * rad;
        const z = Math.cos(ang) * rad;
        const y = lavaY + prog * 4.0;
        const sc = 1.0 - prog * 0.6;
        this._dummy.position.set(x, y, z);
        this._dummy.scale.setScalar(sc);
        this._dummy.updateMatrix();
        this.embersMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.embersMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
