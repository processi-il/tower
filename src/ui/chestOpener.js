import * as THREE from 'three';
import { CHEST_TYPES, RARITY_META } from '../game/chests.js';
import { createVoxelChest } from '../game/chestModel.js';
import { createVoxelPlayer } from '../game/playerModel.js';
import { applySkinToRig, equipOrBuySkin } from '../game/skins.js';
import { getCoins } from '../game/economy.js';
import { saveManager, isReducedMotion, isReducedFlashes } from '../game/save.js';
import { sound } from '../game/audio.js';
import { icon } from './icons.js';
import { openDialogFocus, closeDialogFocus } from './a11yDialog.js';

export class ChestOpener {
  constructor(game, onFinished) {
    this.game = game;
    this.onFinished = onFinished;

    this.overlay = document.getElementById('chest-open-overlay');
    this.flashEl = document.getElementById('chest-open-flash');
    this.counterEl = document.getElementById('chest-open-counter');
    this.coinsEl = document.getElementById('chest-open-coins');
    this.skipBtn = document.getElementById('chest-open-skip');
    this.promptEl = document.getElementById('chest-open-prompt');
    this.cardEl = document.getElementById('chest-open-card');
    this.summaryEl = document.getElementById('chest-open-summary');

    this.scene = null;
    this.camera = null;
    this.chestGroup = null;
    this.chestModel = null;
    this.raysGroup = null;
    this.playerRig = null;
    this.particles = [];

    this.active = false;
    this.loot = null;
    this.phase = 'idle'; // 'arrive' | 'wait' | 'charge' | 'open' | 'reward' | 'summary'
    this.phaseTime = 0;
    this.tapsDone = 0;
    this.tapsNeeded = 1;
    this.rewardIndex = 0;
    this.displayedCoins = 0;
    this.targetCoins = 0;
    this.lidVelY = 0;
    this.lidVelZ = 0;
    this.lidRotVel = 0;
    this.bounceCount = 0;
    this.shakeTime = 0;
    this._unitScale = new THREE.Vector3(1, 1, 1);
    this._hiddenScreens = [];

    this.skipBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.jumpToSummary();
    });
    this.overlay?.addEventListener('click', () => this.handleTap());
    this.overlay?.addEventListener('keydown', (e) => {
      if (!this.active) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        if (e.target && e.target.tagName === 'BUTTON') return;
        e.preventDefault();
        this.handleTap();
      }
    });
    if (this.cardEl) this.cardEl.setAttribute('aria-live', 'polite');
  }

  ensureScene() {
    if (this.scene) return;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#080c18');
    const aspect = this.game.camera?.aspect || 9 / 16;
    this.camera = new THREE.PerspectiveCamera(42, aspect, 0.1, 30);
    this.camera.position.set(0, 1.15, 3.6);
    this.camera.lookAt(0, 0.4, 0);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x1e293b, 1.25);
    const dir = new THREE.DirectionalLight(0xffffff, 1.15);
    dir.position.set(2.5, 4.5, 3);
    this.scene.add(hemi, dir);

    this.chestGroup = new THREE.Group();
    this.scene.add(this.chestGroup);

    // Piani di luce additivi (nascosti in qualità Bassa o Riduzione effetti)
    this.raysGroup = new THREE.Group();
    const rayGeo = new THREE.PlaneGeometry(0.45, 3.2);
    const rayMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      transparent: true,
      opacity: 0.32,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(rayGeo, rayMat.clone());
      m.rotation.z = (i / 6) * Math.PI;
      m.position.y = 0.55;
      this.raysGroup.add(m);
    }
    this.raysGroup.visible = false;
    this.scene.add(this.raysGroup);

    this.playerRig = createVoxelPlayer();
    this.playerRig.root.position.set(0, -0.1, 0.2);
    this.playerRig.root.scale.setScalar(1.35);
    this.playerRig.root.visible = false;
    this.scene.add(this.playerRig.root);

    // Compila gli shader in anticipo per evitare lo scatto alla prima apertura
    this.precompilaScena();
  }

  precompilaScena() {
    try {
      const promessa = this.game.renderer?.compileAsync?.(this.scene, this.camera);
      promessa?.catch?.(() => {});
    } catch {
      // il riscaldamento è solo un'ottimizzazione: non deve bloccare l'apertura
    }
  }

  disposeChestModel() {
    if (!this.chestModel) return;
    this.chestGroup.remove(this.chestModel.root);
    this.chestModel.root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
    this.chestModel = null;
  }

  // Geometria e materiale sono condivisi da tutte le particelle di uno scoppio:
  // si distruggono una volta sola, quando non ne resta nessuna viva.
  rilasciaRisorseScoppio(scoppio) {
    if (!scoppio || scoppio.rilasciato) return;
    scoppio.rilasciato = true;
    scoppio.geo.dispose();
    scoppio.mat.dispose();
  }

  clearParticles() {
    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      this.rilasciaRisorseScoppio(p.scoppio);
    }
    this.particles = [];
  }

  spawnBurstParticles(colorHex) {
    const low = this.game.graphicsQuality === 'low';
    const count = low ? 10 : 24;
    const geo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const scoppio = { geo, mat, vive: count, rilasciato: false };
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(0, 0.5, 0);
      const a = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 3.5;
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        scoppio,
        vx: Math.cos(a) * spd,
        vy: 2.2 + Math.random() * 3.8,
        vz: Math.sin(a) * spd * 0.6,
        life: 0.7 + Math.random() * 0.4,
      });
    }
  }

  open(loot) {
    if (!loot) return;
    this.ensureScene();
    this.disposeChestModel();
    this.clearParticles();

    this.loot = loot;
    const cfg = CHEST_TYPES[loot.chestType] || CHEST_TYPES.legno;
    this.chestModel = createVoxelChest(loot.chestType, 1.3);
    this.chestGroup.add(this.chestModel.root);
    if (!this._baulePrecompilato) {
      // Il baule è nella scena solo ora: compila anche i suoi shader
      this._baulePrecompilato = true;
      this.precompilaScena();
    }
    this.chestGroup.position.set(0, 3.8, 0);
    this.chestGroup.scale.set(1, 1, 1);
    this.chestGroup.rotation.set(0, 0.25, 0);
    this.chestGroup.visible = true;

    this.playerRig.root.visible = false;
    this.raysGroup.visible = false;
    for (const r of this.raysGroup.children) {
      r.material.color.set(cfg.glowCss);
    }

    this.active = true;
    this.phase = 'arrive';
    this.phaseTime = 0;
    this.tapsDone = 0;
    this.tapsNeeded = cfg.taps || 1;
    this.rewardIndex = 0;
    this.bounceCount = 0;
    this.shakeTime = 0;
    this._unitScale = new THREE.Vector3(1, 1, 1);
    this._hiddenScreens = [];

    // Il contatore parte dalle monete prima del baule e sale verso quelle attuali
    this.targetCoins = getCoins();
    this.displayedCoins = Math.max(0, this.targetCoins - (loot.totalCoins || 0));
    this.updateCoinsLabel();

    this.overlay.style.background = `radial-gradient(circle at 50% 45%, ${cfg.glowCss}33, #080c18 72%)`;
    this._hiddenScreens = [];
    for (const id of ['home-screen', 'gameover-overlay', 'hud']) {
      const el = document.getElementById(id);
      if (el && !el.classList.contains('hidden')) {
        el.classList.add('hidden');
        el.inert = true;
        this._hiddenScreens.push(el);
      }
    }
    this.overlay.classList.remove('hidden');
    openDialogFocus(this.overlay, this.skipBtn);
    this.promptEl.classList.add('hidden');
    this.cardEl.classList.add('hidden');
    this.summaryEl.classList.add('hidden');
    this.skipBtn.classList.remove('hidden');
    this.counterEl.textContent = cfg.name;

    this.camera.aspect = this.game.camera?.aspect || 9 / 16;
    this.camera.updateProjectionMatrix();

    sound.setMusicState({ mode: 'chest' });
    this.game.customSceneOverride = {
      scene: this.scene,
      camera: this.camera,
      onTick: (dt) => this.tick(dt),
    };
  }

  updateCoinsLabel() {
    if (this.coinsEl) {
      this.coinsEl.innerHTML = `${icon('coin')} <span>${Math.round(this.displayedCoins)}</span>`;
    }
  }

  handleTap() {
    if (!this.active) return;
    if (this.phase === 'wait' || this.phase === 'charge') {
      this.tapsDone += 1;
      this.phase = 'charge';
      this.phaseTime = 0;
      const vibMs = this.tapsDone === 1 ? 10 : this.tapsDone === 2 ? 20 : 35;
      this.game.vibrate?.(vibMs);
      sound.chestCharge(this.tapsDone);
      this.chestGroup.scale.set(1.22, 0.78, 1.22);

      if (this.tapsDone >= this.tapsNeeded) {
        this.triggerBurst();
      }
    } else if (this.phase === 'reward') {
      this.rewardIndex += 1;
      if (this.rewardIndex >= this.loot.rewards.length) {
        this.showSummary();
      } else {
        this.showCurrentReward();
      }
    }
  }

  triggerBurst() {
    this.phase = 'open';
    this.phaseTime = 0;
    this.promptEl.classList.add('hidden');
    this.lidVelY = 6.5;
    this.lidVelZ = -2.2;
    this.lidRotVel = -9.0;
    sound.chestBurst();

    const reduced = isReducedMotion();
    const noFlash = isReducedFlashes();
    if (!reduced) {
      this.shakeTime = 0.28;
      if (this.flashEl) {
        this.flashEl.classList.add('flash');
        setTimeout(() => this.flashEl?.classList.remove('flash'), 260);
      }
    }
    const cfg = CHEST_TYPES[this.loot.chestType] || CHEST_TYPES.legno;
    this.spawnBurstParticles(cfg.colorHex);
  }

  showCurrentReward() {
    this.phase = 'reward';
    this.phaseTime = 0;
    this.chestGroup.visible = false;
    const rw = this.loot.rewards[this.rewardIndex];
    const total = this.loot.rewards.length;
    this.counterEl.textContent = `${this.rewardIndex + 1}/${total}`;

    const isCoins = rw.kind === 'coins';
    const rar = RARITY_META[rw.rarity] || RARITY_META.comune;
    const reduced = isReducedMotion();
    const noFlash = isReducedFlashes();
    const isHighRar = !isCoins && (rw.rarity === 'epico' || rw.rarity === 'leggendario');

    sound.chestReveal(isCoins ? 'comune' : rw.rarity);
    if (!isCoins && rw.rarity === 'leggendario') {
      this.game.vibrate?.([30, 50, 45]);
    } else if (isHighRar) {
      this.game.vibrate?.(25);
    }

    if (isHighRar && !reduced) {
      this.overlay.style.background = `radial-gradient(circle at 50% 45%, ${rar.color}55, #080c18 72%)`;
      this.game.triggerConfetti?.();
    }

    const showRays =
      !isCoins && rw.rarity === 'leggendario' && !reduced && this.game.graphicsQuality !== 'low';
    this.raysGroup.visible = showRays;
    if (showRays) {
      for (const r of this.raysGroup.children) r.material.color.set(rar.color);
    }

    let visualHtml = '';
    if (rw.kind === 'item' && rw.category === 'skin') {
      this.playerRig.root.visible = true;
      applySkinToRig(this.playerRig, rw.id);
      this.playerRig.root.rotation.y = 0;
      visualHtml = `<div class="reward-3d-spacer"></div>`;
    } else {
      this.playerRig.root.visible = false;
      const icoName = rw.kind === 'coins' ? 'coin' : rw.kind === 'boost' ? 'zap' : 'gift';
      visualHtml = `<div class="reward-ico-big">${icon(icoName)}</div>`;
    }

    if (rw.kind === 'coins') {
      this.displayedCoins = this.targetCoins;
      this.updateCoinsLabel();
      sound.coin();
    }

    const title = isCoins ? `+${rw.amount} Monete` : rw.name;
    const badge = rw.isNew ? `<span class="reward-new-badge">NUOVO!</span>` : '';
    const borderCol = isCoins ? '#facc15' : rar.color;
    const cbStars = { comune: '★', raro: '★★', epico: '★★★', leggendario: '★★★★' };
    const rarText = saveManager.data.settings.colorblindMode
      ? `${cbStars[rw.rarity] || '★'} ${rar.label}`
      : rar.label;
    const pillHtml = isCoins
      ? `<span class="reward-rar-pill" style="color:#facc15;border-color:#facc15">Monete</span>`
      : `<span class="reward-rar-pill" style="color:${rar.color};border-color:${rar.color}">${rarText}</span>`;

    this.cardEl.style.borderColor = borderCol;
    this.cardEl.className = `chest-open-card ${reduced ? 'fade-in' : 'flip-in'}`;
    this.cardEl.innerHTML = `
      ${badge}
      ${pillHtml}
      ${visualHtml}
      <strong class="reward-title">${title}</strong>
      <small class="reward-tap-hint">Tocca per continuare</small>
    `;
    this.cardEl.classList.remove('hidden');
  }

  jumpToSummary() {
    if (!this.active || this.phase === 'summary') return;
    this.displayedCoins = this.targetCoins;
    this.updateCoinsLabel();
    this.showSummary();
  }

  showSummary() {
    this.phase = 'summary';
    this.chestGroup.visible = false;
    this.playerRig.root.visible = false;
    this.raysGroup.visible = false;
    this.promptEl.classList.add('hidden');
    this.cardEl.classList.add('hidden');
    this.skipBtn.classList.add('hidden');
    this.counterEl.textContent = 'RIEPILOGO';

    const firstSkin = this.loot.rewards.find((r) => r.kind === 'item' && r.category === 'skin');
    const gridHtml = this.loot.rewards
      .map((rw) => {
        const rar = RARITY_META[rw.rarity] || RARITY_META.comune;
        const icoName =
          rw.kind === 'coins' ? 'coin' : rw.kind === 'boost' ? 'zap' : rw.category === 'skin' ? 'wardrobe' : 'gift';
        const label = rw.kind === 'coins' ? `+${rw.amount}` : rw.name;
        const isCoins = rw.kind === 'coins';
        const col = isCoins ? '#facc15' : rar.color;
        const sub = isCoins ? 'Monete' : rar.label;
        return `
          <div class="chest-sum-item" style="border-color:${col}">
            <div class="chest-sum-ico">${icon(icoName)}</div>
            <strong>${label}</strong>
            <small style="color:${col}">${sub}</small>
          </div>
        `;
      })
      .join('');

    this.summaryEl.innerHTML = `
      <h3>Premi ottenuti</h3>
      <div class="chest-sum-grid">${gridHtml}</div>
      <div class="chest-sum-actions">
        ${
          firstSkin
            ? `<button id="chest-equip-skin-btn" class="mini-btn primary" type="button">Indossa ${firstSkin.name}</button>`
            : ''
        }
        <button id="chest-done-btn" class="primary-btn full-w" type="button">Continua</button>
      </div>
    `;
    this.summaryEl.classList.remove('hidden');

    this.summaryEl.querySelector('#chest-equip-skin-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      equipOrBuySkin(firstSkin.id);
      this.game.refreshPlayerSkin();
      sound.coin();
      e.currentTarget.textContent = 'Indossata!';
      e.currentTarget.disabled = true;
    });
    this.summaryEl.querySelector('#chest-done-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.close();
    });
  }

  close() {
    this.active = false;
    this.phase = 'idle';
    closeDialogFocus(this.overlay);
    for (const el of this._hiddenScreens) {
      el.classList.remove('hidden');
    }
    this._hiddenScreens = [];
    this.game.customSceneOverride = null;
    sound.setMusicState({ mode: this.game.state === 'menu' ? 'home' : 'off' });
    this.disposeChestModel();
    this.clearParticles();
    this.overlay.classList.add('hidden');
    this.onFinished?.();
  }

  tick(dt) {
    this.phaseTime += dt;
    const low = this.game.graphicsQuality === 'low';
    const reduced = isReducedMotion();
    const noFlash = isReducedFlashes();

    if (this.phase === 'arrive') {
      // Caduta con 2 rimbalzi in 0,5 s
      const t = Math.min(1, this.phaseTime / 0.5);
      let y = 0;
      if (t < 0.55) {
        const u = t / 0.55;
        y = 3.8 * (1 - u * u);
      } else if (t < 0.8) {
        if (this.bounceCount === 0) {
          this.bounceCount = 1;
          sound.chestBounce();
          this.chestGroup.scale.set(1.22, 0.78, 1.22);
        }
        const u = (t - 0.55) / 0.25;
        y = Math.sin(u * Math.PI) * 0.65;
      } else {
        if (this.bounceCount === 1) {
          this.bounceCount = 2;
          sound.chestBounce();
          this.chestGroup.scale.set(1.12, 0.88, 1.12);
        }
        const u = (t - 0.8) / 0.2;
        y = Math.sin(u * Math.PI) * 0.2;
      }
      this.chestGroup.position.y = y;
      this.chestGroup.scale.lerp(this._unitScale, dt * 14);
      if (t >= 1) {
        this.chestGroup.position.y = 0;
        this.phase = 'wait';
        this.phaseTime = 0;
        this.promptEl.classList.remove('hidden');
      }
    } else if (this.phase === 'wait' || this.phase === 'charge') {
      if (!reduced) {
        this.chestGroup.rotation.z = Math.sin(this.phaseTime * 5) * 0.04;
      } else {
        this.chestGroup.rotation.z = 0;
      }
      this.chestGroup.scale.lerp(this._unitScale, dt * 12);
      if (!low && !reduced) {
        this.raysGroup.visible = this.tapsDone > 0 || this.phase === 'wait';
        this.raysGroup.rotation.z += dt * (0.4 + this.tapsDone * 0.5);
      }
    } else if (this.phase === 'open') {
      if (this.chestModel?.lidPivot) {
        this.chestModel.lidPivot.position.y += this.lidVelY * dt;
        this.chestModel.lidPivot.position.z += this.lidVelZ * dt;
        this.chestModel.lidPivot.rotation.x += this.lidRotVel * dt;
        this.lidVelY -= 12 * dt;
      }
      if (!low && !reduced) {
        this.raysGroup.visible = true;
        this.raysGroup.rotation.z += dt * 2.5;
      }
      if (this.phaseTime >= 0.42) {
        this.showCurrentReward();
      }
    } else if (this.phase === 'reward') {
      if (this.playerRig.root.visible && !reduced) {
        this.playerRig.root.rotation.y += dt * 1.4;
      }
      if (this.raysGroup.visible && !reduced) {
        this.raysGroup.rotation.z += dt * 0.8;
      }
    }

    // Aggiorna particelle burst
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.scoppio.vive -= 1;
        if (p.scoppio.vive <= 0) this.rilasciaRisorseScoppio(p.scoppio);
        this.particles.splice(i, 1);
      } else {
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.vy -= 9.5 * dt;
        p.mesh.scale.setScalar(Math.max(0.01, p.life));
      }
    }

    // Leggero scuotimento camera
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      this.camera.position.x = (Math.random() - 0.5) * 0.14;
      this.camera.position.y = 1.15 + (Math.random() - 0.5) * 0.14;
    } else {
      this.camera.position.set(0, 1.15, 3.6);
    }
  }
}
