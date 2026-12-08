import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { configurePixelTexture } from './pixelTextures.js';

const ENV_COLORS = {
  balconies: 0xfda4af,
  awnings: 0xfde047,
  industrial: 0xfb923c,
  neon: 0x38bdf8,
  stratosphere: 0xe0e7ff,
  storm: 0x93c5fd,
  volcano: 0xf97316,
  garden: 0x86efac,
};

export class AmbientManager {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.windStreaks = [];
    this.spawnTimer = 0;
    this.quality = 'high';

    // 3D Starfield (fades in at high altitude, dentro far plane 65)
    const starCount = 220;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 26 + Math.random() * 12;
      positions[i * 3] = Math.sin(angle) * radius;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 44;
      positions[i * 3 + 2] = Math.cos(angle) * radius;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xf8fafc,
      size: 0.24,
      transparent: true,
      opacity: 0,
    });
    this.stars = new THREE.Points(starGeo, this.starMat);
    this.scene.add(this.stars);

    // Sun / Moon orb in the distant sky
    this.celestialMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.9,
    });
    this.celestial = new THREE.Mesh(new THREE.SphereGeometry(2.4, 14, 14), this.celestialMat);
    this.scene.add(this.celestial);

    // Risorse condivise in cache per evitare allocazioni continue
    this.cloudMat = new THREE.MeshLambertMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.45,
    });
    // 4 forme di nuvola precalcolate e unite (1 draw call per nuvola)
    this.cloudGeos = [];
    const baseBox = new THREE.BoxGeometry(1, 1, 1);
    for (let v = 0; v < 4; v++) {
      const puffs = 3 + (v % 2);
      const parts = [];
      for (let i = 0; i < puffs; i++) {
        const g = baseBox.clone();
        const r = 0.72 + ((v + i) % 3) * 0.22;
        g.scale(r * 1.9, r * 0.9, r * 1.3);
        g.translate((i - puffs * 0.5) * 0.95, ((i % 2) * 0.28), ((v + i) % 2 - 0.5) * 0.35);
        parts.push(g);
      }
      const merged = mergeGeometries(parts, false);
      parts.forEach((p) => p.dispose());
      this.cloudGeos.push(merged);
    }
    baseBox.dispose();

    this.birdMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
    this.birdWingGeo = new THREE.BoxGeometry(0.42, 0.06, 0.18);
    this.satGeo = new THREE.TorusGeometry(0.48, 0.08, 6, 14);
    this.satMat = new THREE.MeshBasicMaterial({ color: 0xe879f9 });
    this.droneBodyGeo = new THREE.BoxGeometry(0.65, 0.2, 0.65);
    this.droneBodyMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    this.droneBeaconGeo = new THREE.BoxGeometry(0.22, 0.14, 0.22);
    this.droneBeaconMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.streakGeo = new THREE.BoxGeometry(1.4, 0.04, 0.04);
    this.streakMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.5 });
    this._tmpOrbColor = new THREE.Color();
    this.windStreakPool = [];
    for (let i = 0; i < 14; i++) {
      const mesh = new THREE.Mesh(this.streakGeo, this.streakMat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.windStreakPool.push({
        mesh,
        active: false,
        angle: 0,
        radius: 6,
        y: 0,
        life: 0,
      });
    }

    // E3: Cielo a gradiente su sfera (1 draw call)
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color('#1e3a5f') },
      uBottomColor: { value: new THREE.Color('#e09f7d') },
    };
    this.skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(56, 16, 10),
      new THREE.ShaderMaterial({
        uniforms: this.skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        vertexShader: `
          varying vec3 vLocalPos;
          void main() {
            vLocalPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform vec3 uTopColor;
          uniform vec3 uBottomColor;
          varying vec3 vLocalPos;
          void main() {
            float h = clamp((normalize(vLocalPos).y + 0.15) * 1.15, 0.0, 1.0);
            gl_FragColor = vec4(mix(uBottomColor, uTopColor, h), 1.0);
          }
        `,
      })
    );
    // Cupola centrata sulla camera (non sull'asse della torre): resta dentro il far plane e dietro a tutto
    this.skyDome.renderOrder = -1000;
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // E3: Città sullo sfondo a 2 strati con parallasse (2 draw call)
    const makeSkylineTex = (colorCss, litCss) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 64;
      const ctx = c.getContext('2d');
      ctx.clearRect(0, 0, 256, 64);
      let x = 0;
      let i = 0;
      while (x < 256) {
        const w = 10 + ((i * 7) % 14);
        const h = 18 + ((i * 13) % 40);
        ctx.fillStyle = colorCss;
        ctx.fillRect(x, 64 - h, w - 1, h);
        ctx.fillStyle = litCss;
        for (let wy = 64 - h + 4; wy < 60; wy += 6) {
          for (let wx = x + 2; wx < x + w - 3; wx += 4) {
            if ((wx + wy + i) % 3 === 0) ctx.fillRect(wx, wy, 2, 2);
          }
        }
        x += w;
        i++;
      }
      const tex = new THREE.CanvasTexture(c);
      configurePixelTexture(tex, true);
      tex.wrapS = THREE.RepeatWrapping;
      tex.repeat.set(4, 1);
      return tex;
    };
    this.cityNear = new THREE.Mesh(
      new THREE.CylinderGeometry(36, 36, 16, 24, 1, true),
      new THREE.MeshBasicMaterial({
        map: makeSkylineTex('rgba(15, 23, 42, 0.72)', 'rgba(250, 204, 21, 0.4)'),
        transparent: true,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    this.cityMid = new THREE.Mesh(
      new THREE.CylinderGeometry(41, 41, 19, 24, 1, true),
      new THREE.MeshBasicMaterial({
        map: makeSkylineTex('rgba(22, 33, 52, 0.52)', 'rgba(56, 189, 248, 0.28)'),
        transparent: true,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    this.cityFar = new THREE.Mesh(
      new THREE.CylinderGeometry(47, 47, 24, 24, 1, true),
      new THREE.MeshBasicMaterial({
        map: makeSkylineTex('rgba(30, 41, 59, 0.34)', 'rgba(148, 163, 184, 0.16)'),
        transparent: true,
        side: THREE.BackSide,
        depthWrite: false,
      })
    );
    this.scene.add(this.cityNear, this.cityMid, this.cityFar);

    // E3: Mare di nuvole sotto la torre ad alta quota
    this.cloudSeaMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.cloudSea = new THREE.Mesh(new THREE.RingGeometry(4.5, 42, 24), this.cloudSeaMat);
    this.cloudSea.rotation.x = -Math.PI / 2;
    this.scene.add(this.cloudSea);

    // E3: Particelle ambientali per bioma (1 InstancedMesh, max 40)
    this.envCount = 40;
    this.envGeo = new THREE.BoxGeometry(0.08, 0.14, 0.08);
    this.envMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.75 });
    this.envInstanced = new THREE.InstancedMesh(this.envGeo, this.envMat, this.envCount);
    this.envInstanced.frustumCulled = false;
    this.envParticles = [];
    this._envDummy = new THREE.Object3D();
    for (let i = 0; i < this.envCount; i++) {
      this.envParticles.push({
        angle: Math.random() * Math.PI * 2,
        radius: 5.0 + Math.random() * 6.5,
        yOffset: (Math.random() - 0.5) * 16,
        vy: -(0.6 + Math.random() * 1.4),
        vx: (Math.random() - 0.5) * 0.25,
      });
    }
    this.scene.add(this.envInstanced);
  }

  setSkyColors(topColor, bottomColor) {
    this.skyUniforms.uTopColor.value.copy(topColor);
    this.skyUniforms.uBottomColor.value.copy(bottomColor);
  }

  setQuality(q) {
    this.quality = q;
  }

  reset(startY = 0) {
    for (const item of this.items) {
      this.scene.remove(item.group);
    }
    this.items = [];
    for (const st of this.windStreakPool) {
      st.active = false;
      st.mesh.visible = false;
    }
    this.spawnTimer = 0;

    const initialClouds = this.quality === 'low' ? 2 : this.quality === 'medium' ? 4 : 6;
    for (let i = 0; i < initialClouds; i++) {
      this.spawnCloud(startY + 7 + i * 5.5, false);
    }
  }

  spawnCloud(y, dense = false) {
    const geo = this.cloudGeos[Math.floor(Math.random() * this.cloudGeos.length)];
    const mesh = new THREE.Mesh(geo, this.cloudMat);
    if (dense) mesh.scale.setScalar(1.15);

    const angle = Math.random() * Math.PI * 2;
    const radius = 24 + Math.random() * 6.5;
    const speed = (Math.random() < 0.5 ? 1 : -1) * (0.06 + Math.random() * 0.08);

    this.scene.add(mesh);
    this.items.push({
      kind: 'cloud',
      group: mesh,
      angle,
      radius,
      y,
      speed,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  spawnBird(y) {
    const group = new THREE.Group();

    const leftWing = new THREE.Mesh(this.birdWingGeo, this.birdMat);
    leftWing.position.x = -0.2;
    const rightWing = new THREE.Mesh(this.birdWingGeo, this.birdMat);
    rightWing.position.x = 0.2;

    group.add(leftWing, rightWing);

    const angle = Math.random() * Math.PI * 2;
    const radius = 24 + Math.random() * 4.5;
    const dir = Math.random() < 0.5 ? 1 : -1;

    this.scene.add(group);
    this.items.push({
      kind: 'bird',
      group,
      leftWing,
      rightWing,
      angle,
      radius,
      y,
      speed: dir * (0.45 + Math.random() * 0.25),
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  spawnDrone(y, isStratosphere = false) {
    const group = new THREE.Group();
    if (isStratosphere) {
      // Glowing orbital ring / satellite
      const ring = new THREE.Mesh(this.satGeo, this.satMat);
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
    } else {
      const body = new THREE.Mesh(this.droneBodyGeo, this.droneBodyMat);
      const beacon = new THREE.Mesh(this.droneBeaconGeo, this.droneBeaconMat);
      beacon.position.y = 0.16;
      group.add(body, beacon);
    }

    const angle = Math.random() * Math.PI * 2;
    const radius = 6.8 + Math.random() * 4.5;
    const dir = Math.random() < 0.5 ? 1 : -1;

    this.scene.add(group);
    this.items.push({
      kind: 'drone',
      group,
      angle,
      radius,
      y,
      speed: dir * (0.35 + Math.random() * 0.25),
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  update(dt, time, cameraY, currentBiomeId, windDir = 0, cameraX = 0, cameraZ = 0) {
    this.skyDome.position.set(cameraX, cameraY, cameraZ);

    const showCity = this.quality !== 'low' && cameraY < 160;
    this.cityNear.visible = showCity;
    if (this.cityMid) this.cityMid.visible = showCity;
    this.cityFar.visible = showCity;
    if (showCity) {
      this.cityNear.position.y = Math.max(-4, cameraY * 0.65 - 6);
      if (this.cityMid) this.cityMid.position.y = Math.max(-5, cameraY * 0.55 - 7);
      this.cityFar.position.y = Math.max(-6, cameraY * 0.45 - 8);
    }

    const seaTargetOp = cameraY > 140 ? Math.min(0.45, (cameraY - 140) / 80) : 0;
    this.cloudSeaMat.opacity = THREE.MathUtils.lerp(this.cloudSeaMat.opacity, seaTargetOp, Math.min(1, dt * 2));
    this.cloudSea.visible = this.cloudSeaMat.opacity > 0.02 && this.quality !== 'low';
    if (this.cloudSea.visible) {
      this.cloudSea.position.y = cameraY - 10.5;
      this.cloudSea.rotation.z += dt * 0.02;
    }

    const showEnv = this.quality !== 'low';
    this.envInstanced.visible = showEnv;
    if (showEnv) {
      this.envMat.color.setHex(ENV_COLORS[currentBiomeId] || 0xffffff);
      const isRain = currentBiomeId === 'neon' || currentBiomeId === 'storm';
      const fallMult = isRain ? 3.2 : 1.0;
      for (let i = 0; i < this.envCount; i++) {
        const ep = this.envParticles[i];
        ep.yOffset += ep.vy * fallMult * dt;
        ep.angle += (ep.vx + windDir * 0.25) * dt;
        if (ep.yOffset < -9) ep.yOffset = 9;
        if (ep.yOffset > 9) ep.yOffset = -9;
        this._envDummy.position.set(
          Math.sin(ep.angle) * ep.radius,
          cameraY + ep.yOffset,
          Math.cos(ep.angle) * ep.radius
        );
        this._envDummy.scale.set(1, isRain ? 2.4 : 1, 1);
        this._envDummy.updateMatrix();
        this.envInstanced.setMatrixAt(i, this._envDummy.matrix);
      }
      this.envInstanced.instanceMatrix.needsUpdate = true;
    }

    // Starfield tracks camera height & fades in above 110m
    this.stars.position.y = cameraY;
    this.stars.rotation.y += dt * 0.015;
    const targetStarOpacity =
      currentBiomeId === 'stratosphere' || currentBiomeId === 'storm'
        ? 0.95
        : currentBiomeId === 'neon'
          ? 0.65
          : currentBiomeId === 'industrial'
            ? Math.min(0.4, 0.15 + Math.max(0, cameraY - 90) / 150)
            : 0;
    this.starMat.opacity = THREE.MathUtils.lerp(this.starMat.opacity, targetStarOpacity, Math.min(1, dt * 1.5));

    // Sun -> Sunset -> Moon orb
    this.celestial.position.set(-16, cameraY + 13, -24);
    this._tmpOrbColor.setHex(
      currentBiomeId === 'awnings'
        ? 0xfb923c
        : currentBiomeId === 'neon' || currentBiomeId === 'stratosphere'
          ? 0xe2e8f0
          : 0xfef08a
    );
    this.celestialMat.color.lerp(this._tmpOrbColor, Math.min(1, dt * 2));

    // Wind streaks when gusting (pool fisso di 14 striature, zero allocazioni)
    if (windDir !== 0 && Math.random() < 0.45) {
      for (let i = 0; i < this.windStreakPool.length; i++) {
        const st = this.windStreakPool[i];
        if (!st.active) {
          st.active = true;
          st.angle = Math.random() * Math.PI * 2;
          st.radius = 5.5 + Math.random() * 3.5;
          st.y = cameraY + (Math.random() - 0.5) * 14;
          st.life = 0.9;
          st.mesh.visible = true;
          break;
        }
      }
    }
    for (let i = 0; i < this.windStreakPool.length; i++) {
      const st = this.windStreakPool[i];
      if (!st.active) continue;
      st.life -= dt;
      st.angle += (windDir || 1) * dt * 2.8;
      st.mesh.position.set(Math.sin(st.angle) * st.radius, st.y, Math.cos(st.angle) * st.radius);
      st.mesh.rotation.y = st.angle;
      if (st.life <= 0) {
        st.active = false;
        st.mesh.visible = false;
      }
    }

    // Populate clouds, birds, drones ahead of camera
    const isDenseClouds = currentBiomeId === 'industrial';
    const qScale = this.quality === 'low' ? 0.35 : this.quality === 'medium' ? 0.65 : 1.0;
    const maxItems = Math.max(4, Math.round((isDenseClouds ? 24 : 18) * qScale));
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.items.length < maxItems) {
      this.spawnTimer = isDenseClouds ? 0.75 : 1.1;
      const spawnY = cameraY + 7 + Math.random() * 12;
      const r = Math.random();
      if (r < (isDenseClouds ? 0.75 : 0.52)) {
        this.spawnCloud(spawnY, isDenseClouds);
      } else if (currentBiomeId === 'balconies' || currentBiomeId === 'awnings') {
        this.spawnBird(spawnY);
      } else {
        this.spawnDrone(spawnY, currentBiomeId === 'stratosphere');
      }
    }

    const cloudSpeedMult = 1 + Math.min(1.6, Math.max(0, cameraY) / 140);
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      const mult = item.kind === 'cloud' ? cloudSpeedMult : 1;
      item.angle += item.speed * mult * dt;

      const x = Math.sin(item.angle) * item.radius;
      const z = Math.cos(item.angle) * item.radius;
      const bob = Math.sin(time * 2.2 + item.bobPhase) * 0.25;

      item.group.position.set(x, item.y + bob, z);
      item.group.rotation.y = item.angle + (item.speed >= 0 ? Math.PI / 2 : -Math.PI / 2);

      if (item.kind === 'bird') {
        const flap = Math.sin(time * 12 + item.bobPhase) * 0.5;
        item.leftWing.rotation.z = flap;
        item.rightWing.rotation.z = -flap;
      }

      if (item.y < cameraY - 18 || item.y > cameraY + 34) {
        this.scene.remove(item.group);
        this.items.splice(i, 1);
      }
    }
  }
}
