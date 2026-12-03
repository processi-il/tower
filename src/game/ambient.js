import * as THREE from 'three';

export class AmbientManager {
  constructor(scene) {
    this.scene = scene;
    this.items = [];
    this.windStreaks = [];
    this.spawnTimer = 0;

    // 3D Starfield (fades in at high altitude)
    const starCount = 260;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 28 + Math.random() * 24;
      positions[i * 3] = Math.sin(angle) * radius;
      positions[i * 3 + 1] = (Math.random() - 0.5) * 48;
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
    this.celestial = new THREE.Mesh(new THREE.SphereGeometry(2.4, 16, 16), this.celestialMat);
    this.scene.add(this.celestial);

    // Risorse condivise in cache per evitare allocazioni continue
    this.cloudMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.95,
      transparent: true,
      opacity: 0.45,
    });
    this.cloudGeo = new THREE.BoxGeometry(1, 1, 1);
    this.birdMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
    this.birdWingGeo = new THREE.BoxGeometry(0.42, 0.06, 0.18);
    this.satGeo = new THREE.TorusGeometry(0.48, 0.08, 8, 18);
    this.satMat = new THREE.MeshStandardMaterial({
      color: 0xe879f9,
      emissive: 0xc026d3,
      emissiveIntensity: 0.9,
    });
    this.droneBodyGeo = new THREE.BoxGeometry(0.65, 0.2, 0.65);
    this.droneBodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.4, roughness: 0.3 });
    this.droneBeaconGeo = new THREE.BoxGeometry(0.22, 0.14, 0.22);
    this.droneBeaconMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.0,
    });
    this.streakGeo = new THREE.BoxGeometry(1.4, 0.04, 0.04);
    this._tmpOrbColor = new THREE.Color();
  }

  reset(startY = 0) {
    for (const item of this.items) {
      this.scene.remove(item.group);
    }
    this.items = [];
    for (const streak of this.windStreaks) {
      this.scene.remove(streak.mesh);
      streak.mesh.material.dispose();
    }
    this.windStreaks = [];
    this.spawnTimer = 0;

    for (let i = 0; i < 6; i++) {
      this.spawnCloud(startY + 7 + i * 5.5, false);
    }
  }

  spawnCloud(y, dense = false) {
    const group = new THREE.Group();

    const puffs = dense ? 4 + Math.floor(Math.random() * 2) : 3 + Math.floor(Math.random() * 2);
    for (let i = 0; i < puffs; i++) {
      const r = (dense ? 0.85 : 0.65) + Math.random() * 0.55;
      const puff = new THREE.Mesh(this.cloudGeo, this.cloudMat);
      puff.scale.set(r * 1.9, r * 0.9, r * 1.3);
      puff.position.set((i - puffs * 0.5) * 0.95, Math.random() * 0.35, (Math.random() - 0.5) * 0.45);
      group.add(puff);
    }

    const angle = Math.random() * Math.PI * 2;
    const radius = 24 + Math.random() * 6.5;
    const speed = (Math.random() < 0.5 ? 1 : -1) * (0.06 + Math.random() * 0.08);

    this.scene.add(group);
    this.items.push({
      kind: 'cloud',
      group,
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

  update(dt, time, cameraY, currentBiomeId, windDir = 0) {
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

    // Wind streaks when gusting
    if (windDir !== 0 && this.windStreaks.length < 14 && Math.random() < 0.45) {
      const mesh = new THREE.Mesh(
        this.streakGeo,
        new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.55 })
      );
      this.scene.add(mesh);
      this.windStreaks.push({
        mesh,
        angle: Math.random() * Math.PI * 2,
        radius: 5.5 + Math.random() * 3.5,
        y: cameraY + (Math.random() - 0.5) * 14,
        life: 0.9,
      });
    }
    for (let i = this.windStreaks.length - 1; i >= 0; i--) {
      const st = this.windStreaks[i];
      st.life -= dt;
      st.angle += (windDir || 1) * dt * 2.8;
      st.mesh.position.set(Math.sin(st.angle) * st.radius, st.y, Math.cos(st.angle) * st.radius);
      st.mesh.rotation.y = st.angle;
      st.mesh.material.opacity = Math.max(0, st.life * 0.6);
      if (st.life <= 0) {
        this.scene.remove(st.mesh);
        st.mesh.material.dispose();
        this.windStreaks.splice(i, 1);
      }
    }

    // Populate clouds, birds, drones ahead of camera
    const isDenseClouds = currentBiomeId === 'industrial';
    const maxItems = isDenseClouds ? 24 : 18;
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
