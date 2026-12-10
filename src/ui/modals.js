import * as THREE from 'three';
import { createVoxelPlayer } from '../game/playerModel.js';
import { saveManager, isReducedMotion } from '../game/save.js';
import { sound } from '../game/audio.js';
import { svuotaBufferTelemetria } from '../game/telemetria.js';

const INFORMATIVA_URL = '';

// Formatta un numero con i separatori italiani (es. 1.250)
const fmt = (n) => Number(n || 0).toLocaleString('it-IT');
import { getCoins, UPGRADE_DEFS, getUpgradeLevel, getUpgradeCost, buyUpgrade } from '../game/economy.js';
import {
  SKINS,
  TRAILS,
  LANDINGS,
  applySkinToRig,
  equipOrBuySkin,
  equipOrBuyTrail,
  equipOrBuyLanding,
} from '../game/skins.js';
import {
  ensureDailyState,
  getTodayKey,
  getTimeUntilMidnightText,
  claimMission,
  claimDailyChest,
  ACHIEVEMENT_DEFS,
  getAchievementProgress,
} from '../game/missions.js';
import {
  CHEST_TYPES,
  RARITY_META,
  ensureChestState,
  isChestReady,
  getInstantOpenCost,
  startUnlockChest,
} from '../game/chests.js';
import * as missioni from '../game/missions.js';
import * as bauli from '../game/chests.js';
import { createVoxelChest } from '../game/chestModel.js';
import { getLocalLeaderboard } from './leaderboard.js';
import { icon } from './icons.js';
import { adattaTesti } from './adattaTesto.js';
import { openDialogFocus, closeDialogFocus } from './a11yDialog.js';

const skinThumbCache = {};
const chestThumbCache = {};
let sharedOffscreenRenderer = null;
let sharedThumbCtx = null;

let rendererSecondarioDimensione = 0;

function getSharedOffscreenRenderer() {
  if (!sharedOffscreenRenderer) {
    sharedOffscreenRenderer = new THREE.WebGLRenderer({
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
    });
    sharedOffscreenRenderer.setPixelRatio(1);
    rendererSecondarioDimensione = 0;
  }
  return sharedOffscreenRenderer;
}

// Imposta la dimensione solo se cambia: setSize azzera il canvas
function impostaDimensioneRenderer(renderer, px) {
  if (rendererSecondarioDimensione === px) return;
  renderer.setSize(px, px, false);
  rendererSecondarioDimensione = px;
}

let anteprimaInCorso = false;

// Libera il renderer secondario (contesto WebGL incluso); verrà ricreato alla prossima apertura
export function rilasciaRendererSecondario() {
  if (!sharedOffscreenRenderer || anteprimaInCorso) return;
  try {
    sharedOffscreenRenderer.dispose();
    sharedOffscreenRenderer.forceContextLoss();
  } catch {
    // ignorato: il contesto potrebbe essere già perso
  }
  sharedOffscreenRenderer = null;
  rendererSecondarioDimensione = 0;
}

// Una miniatura vuota (tutta trasparente) non va messa in cache
function miniaturaValida(url) {
  return typeof url === 'string' && url.length > 400;
}

function getSharedThumbCtx() {
  if (!sharedThumbCtx) {
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(36, 1, 0.1, 20);
    cam.position.set(0.3, 0.72, 2.2);
    cam.lookAt(0, 0.48, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.1));
    const dir = new THREE.DirectionalLight(0xffffff, 1.0);
    dir.position.set(2, 3, 2);
    scene.add(dir);
    const rig = createVoxelPlayer();
    rig.root.rotation.y = 0.35;
    scene.add(rig.root);
    sharedThumbCtx = { scene, cam, rig };
  }
  return sharedThumbCtx;
}

function getSkinThumb(skinId) {
  if (skinThumbCache[skinId]) return skinThumbCache[skinId];
  try {
    const renderer = getSharedOffscreenRenderer();
    impostaDimensioneRenderer(renderer, 96);
    const { scene, cam, rig } = getSharedThumbCtx();
    applySkinToRig(rig, skinId);
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL('image/png');
    if (!miniaturaValida(url)) return '';
    skinThumbCache[skinId] = url;
    return url;
  } catch {
    return '';
  }
}

export function getChestThumb(type, dimensione = 96) {
  const chiave = dimensione === 96 ? type : `${type}@${dimensione}`;
  if (chestThumbCache[chiave]) return chestThumbCache[chiave];
  try {
    const renderer = getSharedOffscreenRenderer();
    impostaDimensioneRenderer(renderer, dimensione);
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(38, 1, 0.1, 20);
    cam.position.set(0.65, 0.95, 1.95);
    cam.lookAt(0, 0.25, 0);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334155, 1.2));
    const dir = new THREE.DirectionalLight(0xffffff, 1.05);
    dir.position.set(2, 3, 2);
    scene.add(dir);
    const model = createVoxelChest(type, 1.0);
    scene.add(model.root);
    renderer.render(scene, cam);
    const url = renderer.domElement.toDataURL('image/png');
    model.root.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });
    if (!miniaturaValida(url)) return '';
    chestThumbCache[chiave] = url;
    return url;
  } catch {
    return '';
  }
}

export class ModalManager {
  constructor(game, onStartDaily, onReplayTutorial, onSyncMenu, onOpenChest) {
    this.game = game;
    this.onStartDaily = onStartDaily;
    this.onReplayTutorial = onReplayTutorial;
    this.onSyncMenu = onSyncMenu;
    this.onOpenChest = onOpenChest;

    this.overlay = document.getElementById('modal-overlay');
    this.sheet = document.getElementById('modal-sheet');
    this.dragHandle = document.getElementById('modal-drag-handle');
    this.titleEl = document.getElementById('modal-title');
    this.coinsEl = document.getElementById('modal-coins');
    this.bodyEl = document.getElementById('modal-body');
    this.closeBtn = document.getElementById('modal-close-btn');

    this.previewRenderer = null;
    this.previewScene = null;
    this.previewCamera = null;
    this.previewRig = null;
    this.previewRaf = null;
    this.activeModal = null;
    this.selectedSkinId = saveManager.data.collection.equippedSkin;

    this.closeBtn?.addEventListener('click', () => this.close());

    // Ogni volta che il corpo del pannello cambia, le etichette si riadattano su una riga
    this._adattaInCoda = false;
    new window.MutationObserver(() => {
      if (this._adattaInCoda) return;
      this._adattaInCoda = true;
      requestAnimationFrame(() => {
        this._adattaInCoda = false;
        this.adatta();
      });
    }).observe(this.bodyEl, { childList: true });
    this.overlay?.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });

    // Trascina verso il basso per chiudere il bottom sheet
    let dragStartY = null;
    this.dragHandle?.addEventListener('pointerdown', (e) => {
      dragStartY = e.clientY;
      this.dragHandle.setPointerCapture(e.pointerId);
      if (this.sheet) this.sheet.style.transition = 'none';
    });
    this.dragHandle?.addEventListener('pointermove', (e) => {
      if (dragStartY === null || !this.sheet) return;
      const dy = Math.max(0, e.clientY - dragStartY);
      this.sheet.style.transform = `translateY(${dy}px)`;
    });
    const endDrag = (e) => {
      if (dragStartY === null || !this.sheet) return;
      const dy = e.clientY - dragStartY;
      dragStartY = null;
      this.sheet.style.transition = '';
      if (dy > 80) {
        this.close();
      } else {
        this.sheet.style.transform = '';
      }
    };
    this.dragHandle?.addEventListener('pointerup', endDrag);
    this.dragHandle?.addEventListener('pointercancel', endDrag);
  }

  open(type, subTab = null) {
    // Se il pannello si stava chiudendo, la chiusura si annulla
    if (this.timerChiusura) {
      clearTimeout(this.timerChiusura);
      this.timerChiusura = null;
    }
    this.overlay.classList.remove('closing');
    this.activeModal = type;
    this.updateCoinsHeader();
    this.overlay.classList.remove('hidden');
    this.bodyEl.scrollTop = 0;
    openDialogFocus(this.overlay, this.titleEl);
    if (type === 'wardrobe') {
      this.selectedSkinId = saveManager.data.collection.equippedSkin;
      this.renderWardrobe(subTab || 'skins');
    } else if (type === 'shop') {
      this.renderWardrobe('upgrades');
    } else if (type === 'missions') {
      missioni.segnaMissioniViste?.();
      this.renderMissions();
      if (subTab === 'sfida') {
        // Aperto dal pulsante "Sfida" della Home: porta subito alla card della sfida
        requestAnimationFrame(() => {
          const card = this.bodyEl.querySelector('.daily-card');
          if (card) this.bodyEl.scrollTop = Math.max(0, card.offsetTop - this.bodyEl.offsetTop - 16);
        });
      }
    } else if (type === 'progress') {
      this.renderProgress(subTab || 'achievements');
    } else if (type === 'settings') {
      this.renderSettings();
    } else if (type === 'chest') {
      this.renderChestDetail(Number(subTab || 0));
    }
    this.adatta();
  }

  // Le etichette restano su una riga: si adattano dopo ogni disegno del pannello
  adatta() {
    adattaTesti(this.bodyEl);
  }

  close() {
    if (!this.activeModal) return;
    this.stopPreview();
    this.activeModal = null;
    closeDialogFocus(this.overlay);
    rilasciaRendererSecondario();
    this.onSyncMenu?.();
    // Uscita animata (solo transform e opacity); con "Riduci movimento" si chiude subito
    if (isReducedMotion()) {
      this.overlay.classList.add('hidden');
      return;
    }
    this.overlay.classList.add('closing');
    this.timerChiusura = setTimeout(() => {
      this.timerChiusura = null;
      this.overlay.classList.remove('closing');
      this.overlay.classList.add('hidden');
      if (this.sheet) this.sheet.style.transform = '';
    }, 220);
  }

  // Il contatore delle monete nella testata riparte dal valore di prima, sale fino al nuovo e fa un salto
  contaMonete(iniziale) {
    const pill = this.coinsEl;
    if (!pill) return;
    const finale = getCoins();
    this.updateCoinsHeader();
    if (isReducedMotion() || finale <= iniziale) return;
    const scrivi = (v) => {
      const span = pill.querySelector('span');
      if (span) span.textContent = fmt(v);
    };
    scrivi(iniziale);
    setTimeout(() => {
      const t0 = performance.now();
      const passo = (ora) => {
        const k = Math.min(1, (ora - t0) / 650);
        scrivi(Math.round(iniziale + (finale - iniziale) * k));
        if (k < 1) requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
      pill.classList.remove('bump');
      void pill.offsetWidth;
      pill.classList.add('bump');
    }, 450);
  }

  // Poche monete che volano dal pulsante al contatore (elementi temporanei, solo nei menu)
  lanciaMonete(da, a) {
    const shell = document.getElementById('game-shell');
    if (!shell) return;
    const rs = shell.getBoundingClientRect();
    const ra = da.getBoundingClientRect();
    const rb = a.getBoundingClientRect();
    const x0 = ra.left + ra.width / 2 - rs.left - 11;
    const y0 = ra.top + ra.height / 2 - rs.top - 11;
    const x1 = rb.left + 20 - rs.left - 11;
    const y1 = rb.top + rb.height / 2 - rs.top - 11;
    for (let i = 0; i < 7; i++) {
      const c = document.createElement('span');
      c.className = 'moneta-volante';
      c.innerHTML = icon('coin');
      c.style.left = `${x0}px`;
      c.style.top = `${y0}px`;
      shell.appendChild(c);
      const dx = (Math.random() - 0.5) * 80;
      const dy = (Math.random() - 0.5) * 50;
      c.animate(
        [
          { transform: 'translate(0,0) scale(0.6)', opacity: 0 },
          { transform: `translate(${dx}px,${dy}px) scale(1.1)`, opacity: 1, offset: 0.3 },
          { transform: `translate(${x1 - x0}px,${y1 - y0}px) scale(0.7)`, opacity: 1 },
        ],
        { duration: 650 + i * 40, delay: i * 25, easing: 'cubic-bezier(.5,0,.6,1)' }
      ).onfinish = () => c.remove();
    }
  }

  updateCoinsHeader() {
    if (this.coinsEl) this.coinsEl.innerHTML = `${icon('coin')} <span>${fmt(getCoins())}</span>`;
  }

  // Se le monete non bastano, dice quante ne mancano (oltre al suono di errore)
  avvisaMonete(costo) {
    if (typeof costo !== 'number') return;
    const mancano = costo - getCoins();
    if (mancano > 0) this.game.onShowToast?.(`Ti mancano ${fmt(mancano)} monete`);
  }

  stopPreview() {
    anteprimaInCorso = false;
    if (this.previewRaf) {
      cancelAnimationFrame(this.previewRaf);
      this.previewRaf = null;
    }
  }

  startPreview(canvas, skinId) {
    this.stopPreview();
    if (!canvas) return;
    const ctx2d = canvas.getContext('2d');
    if (!ctx2d) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxSize = Math.round(120 * dpr);
    canvas.width = pxSize;
    canvas.height = pxSize;

    const renderer = getSharedOffscreenRenderer();
    anteprimaInCorso = true;

    if (!this.previewScene) {
      this.previewScene = new THREE.Scene();
      this.previewCamera = new THREE.PerspectiveCamera(36, 1, 0.1, 20);
      this.previewCamera.position.set(0, 0.72, 2.25);
      this.previewCamera.lookAt(0, 0.48, 0);

      const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 1.1);
      const dir = new THREE.DirectionalLight(0xffffff, 1.0);
      dir.position.set(2, 3, 2);
      this.previewScene.add(hemi, dir);

      this.previewRig = createVoxelPlayer();
      this.previewScene.add(this.previewRig.root);
    }

    applySkinToRig(this.previewRig, skinId || saveManager.data.collection.equippedSkin);
    this.previewRig.root.rotation.y = 0;

    const tick = () => {
      if (!this.previewScene || !this.previewRig) return;
      if (!isReducedMotion()) {
        this.previewRig.root.rotation.y += 0.025;
      }
      impostaDimensioneRenderer(renderer, pxSize);
      renderer.render(this.previewScene, this.previewCamera);
      ctx2d.clearRect(0, 0, pxSize, pxSize);
      ctx2d.drawImage(renderer.domElement, 0, 0, pxSize, pxSize);
      this.previewRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  renderWardrobe(tab = 'skins') {
    // Il Negozio è diventato "Potenzia": contiene solo i potenziamenti. Le skin si prendono nell'Armadio.
    if (tab === 'upgrades') {
      this.renderPotenzia();
      return;
    }
    this.titleEl.textContent = 'Armadio';
    this.updateCoinsHeader();
    const col = saveManager.data.collection;

    const selSkin = SKINS.find((s) => s.id === this.selectedSkinId) || SKINS[0];
    const selUnlocked = col.unlockedSkins.includes(selSkin.id);
    const selEquipped = col.equippedSkin === selSkin.id;
    const selChestOnly = selSkin.source === 'baule';
    const selSegreta = !selUnlocked && selChestOnly;
    const selRar = RARITY_META[selSkin.rarity] || RARITY_META.comune;

    let heroBtn;
    if (selEquipped) {
      heroBtn = `<button id="hero-skin-action" class="sh-btn ghost" disabled>${icon('check')} Indossato</button>`;
    } else if (selUnlocked) {
      heroBtn = `<button id="hero-skin-action" class="sh-btn mint">INDOSSA</button>`;
    } else if (selChestOnly) {
      heroBtn = `<button id="hero-skin-action" class="sh-btn ghost" disabled>${icon('lock')} Solo nei bauli</button>`;
    } else {
      heroBtn = `<button id="hero-skin-action" class="sh-btn gold" aria-label="Compra ${selSkin.name} per ${fmt(selSkin.cost)} monete">COMPRA ${icon('coin')} ${fmt(selSkin.cost)}</button>`;
    }
    const heroSub = selEquipped
      ? 'Lo stai indossando'
      : selUnlocked
        ? 'È tuo: tocca Indossa o la sua card'
        : selChestOnly
          ? selSkin.unlockText || 'Si trova solo nei bauli'
          : 'Prendilo con le monete';

    const possedute = SKINS.filter((s) => col.unlockedSkins.includes(s.id)).length;
    const heroHtml =
      tab === 'skins'
        ? `
      <div class="wardrobe-hero" style="--rc:${selRar.color}">
        <div class="wardrobe-stage"><canvas id="wardrobe-preview-canvas" width="120" height="120" class="${selSegreta ? 'silhouette' : ''}"></canvas></div>
        <div class="wardrobe-hero-info">
          <span class="rar-pill" style="--rc:${selRar.color}">${selRar.label}</span>
          <strong>${selSegreta ? '???' : selSkin.name}</strong>
          <small>${heroSub}</small>
          ${heroBtn}
        </div>
      </div>`
        : '';

    this.bodyEl.innerHTML = `
      ${heroHtml}
      <div class="modal-tabs" role="tablist" aria-label="Categorie armadio">
        <button class="tab-chip ${tab === 'skins' ? 'active' : ''}" data-tab="skins" role="tab" aria-selected="${tab === 'skins'}">Skin</button>
        <button class="tab-chip ${tab === 'trails' ? 'active' : ''}" data-tab="trails" role="tab" aria-selected="${tab === 'trails'}">Scie</button>
        <button class="tab-chip ${tab === 'landings' ? 'active' : ''}" data-tab="landings" role="tab" aria-selected="${tab === 'landings'}">Atterraggi</button>
      </div>
      ${
        tab === 'skins'
          ? `<div class="collezione"><span>Collezione ${possedute}/${SKINS.length}</span><span class="sh-bar"><i style="width:${Math.round((possedute / SKINS.length) * 100)}%"></i></span></div>`
          : ''
      }
      <div id="wardrobe-grid"></div>
    `;

    const indossaSkin = (id) => {
      if (!equipOrBuySkin(id)) return false;
      sound.equipSkin();
      this.game.vibrate?.(18);
      this.game.refreshPlayerSkin();
      return true;
    };

    if (tab === 'skins') {
      this.startPreview(this.bodyEl.querySelector('#wardrobe-preview-canvas'), selSkin.id);
      this.bodyEl.querySelector('#hero-skin-action')?.addEventListener('click', () => {
        const eraNuova = !selUnlocked;
        if (indossaSkin(selSkin.id)) {
          this.renderWardrobe('skins');
          if (eraNuova) this.game.onShowToast?.(`${selSkin.name} è tuo!`);
          this.bodyEl.querySelector(`.skin-card[data-id="${selSkin.id}"]`)?.classList.add('pop');
          this.bodyEl.querySelector('#hero-skin-action')?.focus({ preventScroll: true });
        } else {
          sound.shopFail();
          if (!selUnlocked) this.avvisaMonete(selSkin.cost);
        }
      });
    } else {
      this.stopPreview();
    }

    this.bodyEl.querySelectorAll('.tab-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.dataset.tab;
        sound.uiTab();
        this.renderWardrobe(nextTab);
        this.bodyEl.querySelector(`.tab-chip[data-tab="${nextTab}"]`)?.focus({ preventScroll: true });
      });
    });

    const grid = this.bodyEl.querySelector('#wardrobe-grid');

    if (tab === 'skins') {
      grid.className = 'wardrobe-grid-3';
      grid.innerHTML = SKINS.map((s) => {
        const unlocked = col.unlockedSkins.includes(s.id);
        const equipped = col.equippedSkin === s.id;
        const selected = this.selectedSkinId === s.id;
        const chestOnlyLocked = !unlocked && s.source === 'baule';
        const rar = RARITY_META[s.rarity] || RARITY_META.comune;
        const thumb = getSkinThumb(s.id);
        const statusHtml = equipped
          ? `<span class="skin-card-status ok">Indossato</span>`
          : unlocked
            ? `<span class="skin-card-status ok">Tuo</span>`
            : chestOnlyLocked
              ? `<span class="skin-card-status">${icon('lock')} Baule</span>`
              : `<span class="skin-card-status prezzo">${icon('coin')} ${fmt(s.cost)}</span>`;
        return `
          <button class="skin-card ${equipped ? 'equipped' : ''} ${selected ? 'selected' : ''}" data-id="${s.id}" type="button" style="--rc:${rar.color}" aria-label="${chestOnlyLocked ? 'Skin segreta' : s.name}${equipped ? ', indossato' : unlocked ? ', tocca per indossare' : ''}">
            ${
              thumb
                ? `<div class="skin-thumb-wrap"><img class="skin-thumb ${chestOnlyLocked ? 'silhouette' : ''}" src="${thumb}" alt="" />${chestOnlyLocked ? '<span class="skin-qmark">?</span>' : ''}</div>`
                : ''
            }
            <strong>${chestOnlyLocked ? '???' : s.name}</strong>
            ${equipped ? `<span class="skin-selected-check" aria-hidden="true">${icon('check')}</span>` : ''}
            ${statusHtml}
          </button>
        `;
      }).join('');
      grid.querySelectorAll('.skin-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.id;
          this.selectedSkinId = id;
          // Un tocco per indossare una skin già tua; le altre si guardano nell'anteprima
          const giaTua = saveManager.data.collection.unlockedSkins.includes(id);
          const giaIndossata = saveManager.data.collection.equippedSkin === id;
          if (giaTua && !giaIndossata) indossaSkin(id);
          else sound.uiTab?.();
          this.renderWardrobe('skins');
          const card = this.bodyEl.querySelector(`.skin-card[data-id="${id}"]`);
          card?.classList.add('pop');
          card?.focus({ preventScroll: true });
        });
      });
    } else {
      const lista = tab === 'trails' ? TRAILS : LANDINGS;
      const sbloccati = tab === 'trails' ? col.unlockedTrails : col.unlockedLandings;
      const inUso = tab === 'trails' ? col.equippedTrail : col.equippedLanding;
      const compraOIndossa = tab === 'trails' ? equipOrBuyTrail : equipOrBuyLanding;
      grid.className = 'item-list';
      grid.innerHTML = lista
        .map((t) => {
          const unlocked = sbloccati.includes(t.id);
          const equipped = inUso === t.id;
          const rar = RARITY_META[t.rarity] || RARITY_META.comune;
          const azione = equipped
            ? `${icon('check')} In uso`
            : unlocked
              ? 'Usa'
              : `${icon('coin')} ${fmt(t.cost)}`;
          const etichetta = equipped ? `${t.name} in uso` : unlocked ? `Usa ${t.name}` : `Compra ${t.name} per ${fmt(t.cost)} monete`;
          return `
          <div class="item-row effetto-row ${equipped ? 'equipped' : ''}" style="--rc:${rar.color}">
            <span class="effetto-swatch" aria-hidden="true"></span>
            <div><strong>${t.name}</strong><small>${rar.label}${unlocked ? ' · tuo' : ''}</small></div>
            <button class="sh-btn ${equipped ? 'ghost' : unlocked ? 'mint' : 'gold'} sm" data-id="${t.id}" ${equipped ? 'disabled' : ''} aria-label="${etichetta}">${azione}</button>
          </div>`;
        })
        .join('');
      grid.querySelectorAll('.sh-btn[data-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const voce = lista.find((t) => t.id === btn.dataset.id);
          const eraNuova = !sbloccati.includes(btn.dataset.id);
          if (compraOIndossa(btn.dataset.id)) {
            sound.shopBuy();
            this.game.vibrate?.(18);
            this.renderWardrobe(tab);
            if (eraNuova && voce) this.game.onShowToast?.(`${voce.name} è tuo!`);
          } else {
            sound.shopFail();
            this.avvisaMonete(voce?.cost);
          }
        });
      });
    }
  }

  renderPotenzia() {
    this.stopPreview();
    this.titleEl.textContent = 'Potenzia';
    this.updateCoinsHeader();
    const monete = getCoins();
    const ASPETTO = {
      magnet: { colore: '#3fa9ff', icona: 'magnet' },
      heart: { colore: '#ff4d6d', icona: 'heart' },
      coinBonus: { colore: '#e0a21a', icona: 'coin' },
      shield: { colore: '#22c977', icona: 'shield' },
    };
    this.bodyEl.innerHTML = `
      <p class="sh-intro">Restano per sempre e valgono in ogni partita.</p>
      <div class="item-list">
        ${UPGRADE_DEFS.map((u) => {
          const lvl = getUpgradeLevel(u.id);
          const cost = getUpgradeCost(u);
          const aspetto = ASPETTO[u.id] || { colore: '#b06cff', icona: 'zap' };
          const colore = aspetto.colore;
          const tacche = Array.from({ length: u.maxLevel }, (_, k) => `<i class="${k < lvl ? 'on' : ''}"></i>`).join('');
          let btn;
          if (cost === null) {
            btn = `<span class="sh-btn ghost upg-btn" aria-label="${u.name} al massimo">MAX</span>`;
          } else if (monete >= cost) {
            btn = `<button class="sh-btn gold upg-btn" data-id="${u.id}" aria-label="Compra ${u.name} livello ${lvl + 1} per ${fmt(cost)} monete"><span>${icon('coin')} ${fmt(cost)}</span><small>liv. ${lvl + 1}</small></button>`;
          } else {
            btn = `<button class="sh-btn upg-btn scarso" data-id="${u.id}" aria-label="${u.name}: mancano ${fmt(cost - monete)} monete"><span>${icon('coin')} ${fmt(cost)}</span><small>mancano ${fmt(cost - monete)}</small></button>`;
          }
          return `
          <div class="item-row upg-row" data-row="${u.id}">
            <span class="upg-ico" style="--uc:${colore}">${icon(aspetto.icona)}</span>
            <div class="upg-testa">
              <strong>${u.name}</strong>
              <span class="upg-tacche" aria-label="Livello ${lvl} di ${u.maxLevel}">${tacche}</span>
            </div>
            ${btn}
            <small class="upg-desc">${u.desc}</small>
          </div>`;
        }).join('')}
      </div>`;
    this.bodyEl.querySelectorAll('.upg-btn[data-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const def = UPGRADE_DEFS.find((u) => u.id === btn.dataset.id);
        if (buyUpgrade(btn.dataset.id)) {
          sound.shopBuy();
          this.game.vibrate?.(18);
          this.renderPotenzia();
          this.bodyEl.querySelector(`[data-row="${def?.id}"]`)?.classList.add('pop');
          if (def) this.game.onShowToast?.(`${def.name}: livello ${getUpgradeLevel(def.id)}`);
        } else {
          sound.shopFail();
          this.avvisaMonete(def ? getUpgradeCost(def) : null);
        }
      });
    });
  }

  renderMissions() {
    this.stopPreview();
    ensureDailyState();
    this.titleEl.textContent = 'Missioni';
    this.updateCoinsHeader();
    const today = getTodayKey(0);
    const mData = saveManager.data.missions;
    const dc = saveManager.data.dailyChallenge;
    const chestReady = mData.chestProgress >= 3 && mData.chestClaimedDate !== today;
    const chestClaimed = mData.chestClaimedDate === today;
    const pieni = Boolean(bauli.bauliPieni?.());

    // Serie: posizione nel ciclo di 7 giorni e premio del prossimo giorno
    const serie = mData.streak || 0;
    const giocatoOggi = mData.lastPlayDate === today;
    const posCiclo = serie > 0 ? ((serie - 1) % 7) + 1 : 0;
    const fatti = giocatoOggi ? posCiclo : posCiclo === 7 ? 0 : posCiclo;
    const giornoOggi = giocatoOggi ? posCiclo : (posCiclo % 7) + 1;
    const premioDomani = missioni.getStreakRewardForDay?.(serie + 1) || 0;
    const premioOggi = missioni.getStreakRewardForDay?.(serie + 1) || 0;
    const giorni = Array.from({ length: 7 }, (_, i) => {
      const g = i + 1;
      const fatto = g <= fatti;
      const oggi = g === giornoOggi;
      const premio = missioni.getStreakRewardForDay?.(g) || 0;
      const contenuto = g === 7 ? icon('gift') : fatto ? icon('check') : premio;
      return `<div class="serie-giorno ${fatto ? 'fatto' : ''} ${oggi ? 'oggi' : ''} ${g === 7 ? 'settimo' : ''}">G${g}<span>${contenuto}</span></div>`;
    }).join('');
    const serieTitolo = serie === 0 ? 'Inizia la serie' : `Serie di ${serie} ${serie === 1 ? 'giorno' : 'giorni'}`;
    const serieSub = giocatoOggi
      ? `<small>Torna domani: +${fmt(premioDomani)} monete</small><small>Al 7° giorno il baule è d'Oro</small>`
      : `<small>Gioca oggi: +${fmt(premioOggi)} monete</small><small>Al 7° giorno il baule è d'Oro</small>`;

    // Missioni in ordine di urgenza: da ritirare, in corso, ritirate
    const stato = (m) => (m.claimed ? 2 : m.progress >= m.target ? 0 : 1);
    const ordinate = [...mData.items].sort((a, b) => stato(a) - stato(b));
    const ICONE_MISSIONE = {
      reach_m: 'trophy',
      perfect_total: 'zap',
      collect_coins: 'coin',
      corner_kicks: 'wind',
      no_hit: 'shield',
      play_games: 'gamepad',
    };
    const tipoBaule = serie > 0 && serie % 7 === 0 ? 'oro' : 'argento';
    const thumbBaule = getChestThumb(tipoBaule);

    this.bodyEl.innerHTML = `
      <div class="serie-card">
        <div class="serie-head">
          <span class="serie-fiamma">${icon('fiamma')}</span>
          <div class="serie-testo"><strong>${serieTitolo}</strong>${serieSub}</div>
        </div>
        <div class="serie-giorni">${giorni}</div>
      </div>

      <div class="sh-sect"><h3>Missioni di oggi</h3><small>Nuove tra ${getTimeUntilMidnightText()}</small></div>
      <div class="baule-giornaliero ${chestReady ? 'pronto' : ''}">
        <div class="bg-testo">
          <strong>Baule giornaliero</strong>
          <small>${chestClaimed ? 'Ritirato: domani ce n\'è un altro' : `${Math.min(3, mData.chestProgress)}/3 missioni completate`}</small>
          <span class="bg-tacche">${[0, 1, 2].map((i) => `<i class="${i < mData.chestProgress ? 'on' : ''}"></i>`).join('')}</span>
        </div>
        ${thumbBaule ? `<img class="bg-baule" src="${thumbBaule}" alt="" />` : `<span class="bg-baule">${icon('gift')}</span>`}
        ${chestReady ? `<button id="claim-chest-btn" class="sh-btn mint sm">${pieni ? 'Libera uno slot' : 'RITIRA'}</button>` : ''}
      </div>
      <div class="item-list">
        ${ordinate
          .map((m) => {
            const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
            const ready = !m.claimed && m.progress >= m.target;
            const cls = m.claimed ? 'ritirata' : ready ? 'pronta' : '';
            return `
              <div class="missione-card ${cls}">
                <span class="missione-ico">${m.claimed ? icon('check') : icon(ICONE_MISSIONE[m.type] || 'missions')}</span>
                <div class="missione-testo">
                  <strong>${m.title}</strong>
                  <small>${m.claimed ? 'Ritirata' : `${fmt(m.progress)} / ${fmt(m.target)}`}</small>
                  ${!m.claimed && !ready ? `<span class="sh-bar"><i style="width:${pct}%"></i></span>` : ''}
                </div>
                ${
                  ready
                    ? `<button class="sh-btn mint sm claim-mission-btn" data-id="${m.id}" aria-label="Ritira ${fmt(m.reward)} monete">RITIRA</button>`
                    : `<span class="missione-premio">${icon('coin')} ${fmt(m.reward)}</span>`
                }
              </div>`;
          })
          .join('')}
      </div>

      <div class="sh-sect"><h3>Sfida del giorno</h3><small>Stessa torre per tutti</small></div>
      <div class="daily-card">
        <span class="daily-badge ${dc.officialPlayed ? 'usato' : ''}">${dc.officialPlayed ? 'TENTATIVO UFFICIALE USATO' : 'TENTATIVO UFFICIALE DISPONIBILE'}</span>
        <strong class="daily-titolo">Sfida del giorno</strong>
        ${dc.officialPlayed ? '<small>Ora puoi allenarti quanto vuoi.</small>' : '<small>Conta solo il primo tentativo.</small><small>Sopra i 60 m vinci un baule d\'Argento.</small>'}
        <div class="daily-stats">
          <div><small>Oggi</small><b>${dc.bestMetersToday ? `${fmt(dc.bestMetersToday)} m` : '—'}</b></div>
          <div><small>Ieri</small><b>${dc.bestMetersYesterday ? `${fmt(dc.bestMetersYesterday)} m` : '—'}</b></div>
        </div>
        <button id="play-daily-btn" class="sh-btn play full">${dc.officialPlayed ? 'ALLENATI' : 'GIOCA LA SFIDA'}</button>
      </div>
    `;

    this.bodyEl.querySelector('#claim-chest-btn')?.addEventListener('click', () => {
      if (bauli.bauliPieni?.()) {
        sound.shopFail();
        this.game.onShowToast?.('Gli slot dei bauli sono pieni: aprine uno e poi ritira');
        return;
      }
      const prima = getCoins();
      const res = claimDailyChest();
      if (!res) {
        sound.shopFail();
        return;
      }
      sound.dailyReward();
      this.game.vibrate?.(20);
      this.renderMissions();
      this.contaMonete(prima);
      if (res.chestRes?.status === 'converted') {
        this.game.onShowToast?.(`Slot pieni: baule convertito in ${res.chestRes.coins} monete`);
      } else if (res.chestRes) {
        this.game.onShowToast?.(`${res.chestRes.name} ottenuto!`);
      }
    });

    this.bodyEl.querySelectorAll('.claim-mission-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const scroll = this.bodyEl.scrollTop;
        const prima = getCoins();
        if (claimMission(btn.dataset.id) > 0) {
          sound.missionComplete();
          this.game.vibrate?.(15);
          // Le monete partono dal pulsante prima che il pannello venga ridisegnato
          if (!isReducedMotion() && this.coinsEl) this.lanciaMonete(btn, this.coinsEl);
          this.renderMissions();
          this.contaMonete(prima);
          this.bodyEl.scrollTop = scroll;
        }
      });
    });

    this.bodyEl.querySelector('#play-daily-btn')?.addEventListener('click', () => {
      this.close();
      this.onStartDaily?.();
    });
  }

  renderProgress(tab = 'achievements') {
    this.stopPreview();
    this.titleEl.textContent = 'Record';
    this.updateCoinsHeader();

    this.bodyEl.innerHTML = `
      <div class="modal-tabs" role="tablist" aria-label="Categorie record">
        <button class="tab-chip ${tab === 'achievements' ? 'active' : ''}" data-tab="achievements" role="tab" aria-selected="${tab === 'achievements'}">Traguardi</button>
        <button class="tab-chip ${tab === 'stats' ? 'active' : ''}" data-tab="stats" role="tab" aria-selected="${tab === 'stats'}">Statistiche</button>
        <button class="tab-chip ${tab === 'leaderboard' ? 'active' : ''}" data-tab="leaderboard" role="tab" aria-selected="${tab === 'leaderboard'}">Classifica</button>
      </div>
      <div id="progress-content" class="item-list"></div>
    `;

    this.bodyEl.querySelectorAll('.tab-chip').forEach((btn) => {
      btn.addEventListener('click', () => this.renderProgress(btn.dataset.tab));
    });

    const content = this.bodyEl.querySelector('#progress-content');

    if (tab === 'achievements') {
      const sorted = ACHIEVEMENT_DEFS.map((def) => {
        const { val, tier } = getAchievementProgress(def);
        const nextGoal = tier < 3 ? def.tiers[tier] : def.tiers[2];
        const ratio = Math.min(1, val / Math.max(1, nextGoal));
        return { def, val, tier, nextGoal, ratio };
      }).sort((a, b) => (a.tier === 3 ? 1 : 0) - (b.tier === 3 ? 1 : 0) || b.ratio - a.ratio);

      const classiMedaglia = ['none', 'bronzo', 'argento', 'oro'];
      content.innerHTML = sorted
        .map((item) => {
          const tacche = [0, 1, 2]
            .map((i) => {
              const riempimento = i < item.tier ? 100 : i === item.tier ? Math.round(item.ratio * 100) : 0;
              return `<i><b style="width:${riempimento}%"></b></i>`;
            })
            .join('');
          return `
          <div class="item-row traguardo">
            <span class="medaglia ${classiMedaglia[item.tier]}" aria-hidden="true">${item.tier > 0 ? item.tier : ''}</span>
            <div class="traguardo-testo">
              <strong>${item.def.title}</strong>
              <small>${item.def.desc}</small>
              <div class="traguardo-riga"><div class="tacche-livello" aria-hidden="true">${tacche}</div><span class="traguardo-valore">${fmt(item.val)} / ${fmt(item.nextGoal)}</span></div>
            </div>
            ${
              item.tier === 3
                ? '<span class="missione-premio traguardo-oro">ORO</span>'
                : `<span class="missione-premio">${icon('coin')} ${fmt(item.def.rewards[item.tier])}</span>`
            }
          </div>
        `;
        })
        .join('');
    } else if (tab === 'stats') {
      const st = saveManager.data.stats;
      const avgM = st.gamesPlayed > 0 ? Math.round(st.totalMeters / st.gamesPlayed) : 0;
      const perfPct = st.totalLandings > 0 ? Math.round((st.perfectLandings / st.totalLandings) * 100) : 0;
      const mins = Math.floor((st.totalTimeSec || 0) / 60);
      content.innerHTML = `
        <div class="gruppo-righe">
          <div class="riga-stat"><span>Partite giocate</span><strong>${st.gamesPlayed}</strong></div>
          <div class="riga-stat"><span>Tempo totale</span><strong>${mins} min</strong></div>
          <div class="riga-stat"><span>Altezza media</span><strong>${avgM} m</strong></div>
          <div class="riga-stat"><span>Combo massima</span><strong>×${Math.max(1, st.maxCombo)}</strong></div>
          <div class="riga-stat"><span>Atterraggi perfetti</span><strong>${perfPct}%</strong></div>
          <div class="riga-stat"><span>Biomi visitati</span><strong>${(st.visitedBiomes || []).length}</strong></div>
          <div class="riga-stat"><span>Bauli di Legno aperti</span><strong>${saveManager.data.chests?.opened?.legno || 0}</strong></div>
          <div class="riga-stat"><span>Bauli d'Argento aperti</span><strong>${saveManager.data.chests?.opened?.argento || 0}</strong></div>
          <div class="riga-stat"><span>Bauli d'Oro aperti</span><strong>${saveManager.data.chests?.opened?.oro || 0}</strong></div>
          <div class="riga-stat"><span>Bauli di Cristallo aperti</span><strong>${saveManager.data.chests?.opened?.cristallo || 0}</strong></div>
          <div class="riga-stat"><span>Oggetti trovati nei bauli</span><strong>${st.chestsItemsFound || 0}</strong></div>
          <div class="riga-stat"><span>Monete dai bauli</span><strong>${fmt(st.chestsCoinsEarned)}</strong></div>
        </div>
      `;
    } else if (tab === 'leaderboard') {
      const modeKey = this.game.getActiveBestKey();
      const entries = getLocalLeaderboard(modeKey);
      content.innerHTML = entries.length
        ? entries
            .map(
              (e, idx) => `
            <div class="item-row classifica-riga">
              <span class="posizione pos-${idx < 3 ? idx + 1 : 'altra'}" aria-label="Posizione ${idx + 1}">${idx + 1}</span>
              <strong class="classifica-metri">${e.meters} m</strong>
              <small class="classifica-dettaglio">${e.score.toLocaleString('it-IT')} pt<br />${e.date}</small>
            </div>
          `
            )
            .join('')
        : '<p class="sh-intro" style="text-align:center;">Nessuna partita registrata ancora.</p>';
    }
  }

  // Ridisegna le Impostazioni conservando il focus e la posizione di scorrimento
  renderSettings() {
    const attivo = document.activeElement;
    let focus = null;
    if (attivo && this.bodyEl.contains(attivo)) {
      const gruppo = attivo.closest('.seg-group');
      focus = attivo.id
        ? { selettore: `#${attivo.id}` }
        : gruppo?.id && attivo.dataset?.val !== undefined
          ? { selettore: `#${gruppo.id} .seg-btn[data-val="${attivo.dataset.val}"]` }
          : null;
    }
    const scorrimento = this.bodyEl.scrollTop;
    this.disegnaImpostazioni();
    this.bodyEl.scrollTop = scorrimento;
    if (focus) this.bodyEl.querySelector(focus.selettore)?.focus({ preventScroll: true });
  }

  disegnaImpostazioni() {
    this.stopPreview();
    this.titleEl.textContent = 'Impostazioni';
    this.updateCoinsHeader();
    const s = saveManager.data.settings;

    // Piccoli costruttori di markup per righe, segmented e interruttori
    const seg = (id, lblId, attivo, opzioni) => `
      <div class="seg-group" id="${id}" role="group" aria-labelledby="${lblId}">
        ${opzioni
          .map(([val, testo]) => `<button class="seg-btn ${String(attivo) === val ? 'active' : ''}" data-val="${val}" aria-pressed="${String(attivo) === val}">${testo}</button>`)
          .join('')}
      </div>`;
    const tog = (id, lblId, on) =>
      `<button id="${id}" class="toggle-switch ${on ? 'on' : ''}" role="switch" aria-checked="${Boolean(on)}" aria-labelledby="${lblId}"></button>`;
    const riga = (ico, colore, etichetta, controllo) => `
      <div class="imp-riga">
        <span class="ri" style="--ic:${colore}">${icon(ico)}</span>
        ${etichetta}
        ${controllo}
      </div>`;
    const gruppo = (titolo, righe) => `
      <div class="sh-sect"><h3>${titolo}</h3></div>
      <div class="imp-gruppo">${righe}</div>`;
    const lbl = (id, testo) => `<span class="rl" id="${id}">${testo}</span>`;
    const vibr = s.vibrationLevel || 'high';
    const telAttiva = saveManager.data.telemetria?.attiva !== false;

    this.bodyEl.innerHTML =
      gruppo(
        'Controlli',
        riga('hand', '#3fd0ff', lbl('lbl-sens', 'Sensibilità'), seg('seg-sens', 'lbl-sens', s.dragSensitivity, [['low', 'Bassa'], ['medium', 'Media'], ['high', 'Alta']])) +
          riga('zap', '#3fd0ff', lbl('lbl-corner', 'Calcio spigolo'), seg('seg-corner', 'lbl-corner', s.cornerKickMode, [['auto', 'Auto'], ['off', 'Spento']]))
      ) +
      gruppo(
        'Audio e vibrazione',
        riga('soundOn', '#b06cff', '<label class="rl" for="set-music">Musica</label>', `<input id="set-music" type="range" min="0" max="100" value="${Math.round(s.musicVolume * 100)}" style="--v:${Math.round(s.musicVolume * 100)}%" />`) +
          riga('zap', '#b06cff', '<label class="rl" for="set-sfx">Effetti</label>', `<input id="set-sfx" type="range" min="0" max="100" value="${Math.round(s.sfxVolume * 100)}" style="--v:${Math.round(s.sfxVolume * 100)}%" />`) +
          riga('hand', '#b06cff', lbl('lbl-ui-sfx', 'Suoni menu'), seg('seg-ui-sfx', 'lbl-ui-sfx', s.uiSfxEnabled !== false ? 'on' : 'off', [['on', 'Attivi'], ['off', 'Spenti']])) +
          riga('play', '#b06cff', '<span class="rl">Prova volumi</span>', '<button id="btn-test-sfx" class="sh-btn sm ghost" type="button">Prova suoni</button>') +
          riga('wind', '#b06cff', lbl('lbl-vib', 'Vibrazione'), seg('seg-vib', 'lbl-vib', vibr, [['off', 'Spenta'], ['low', 'Bassa'], ['high', 'Alta']]))
      ) +
      gruppo(
        'Grafica',
        riga('settings', '#ffc93c', lbl('lbl-qual', 'Qualità'), seg('seg-qual', 'lbl-qual', s.graphicsQuality, [['low', 'Bassa'], ['medium', 'Media'], ['high', 'Alta']]))
      ) +
      gruppo(
        'Accessibilità',
        riga('wind', '#22c977', lbl('lbl-red-motion', 'Riduci movimento'), tog('set-red', 'lbl-red-motion', s.reducedMotion)) +
          riga('zap', '#22c977', lbl('lbl-red-flash', 'Riduci lampeggi'), tog('set-flash', 'lbl-red-flash', s.reducedFlashes)) +
          riga('missions', '#22c977', lbl('lbl-large-text', 'Testo grande'), tog('set-largetext', 'lbl-large-text', s.largeText)) +
          riga('gamepad', '#22c977', lbl('lbl-hud-size', 'HUD'), seg('seg-hud', 'lbl-hud-size', s.hudSize || 'normal', [['normal', 'Normale'], ['large', 'Grande']])) +
          riga('play', '#22c977', lbl('lbl-speed', 'Velocità'), seg('seg-speed', 'lbl-speed', s.gameSpeed || 1, [['1', '100%'], ['0.85', '85%'], ['0.7', '70%']])) +
          riga('hand', '#22c977', lbl('lbl-jump-assist', 'Aiuto nei salti'), tog('set-assist', 'lbl-jump-assist', s.jumpAssist)) +
          riga('target', '#22c977', lbl('lbl-colorblind', 'Colori distinguibili'), tog('set-colorblind', 'lbl-colorblind', s.colorblindMode)) +
          riga('soundOn', '#22c977', lbl('lbl-vis-sound', 'Indicatori visivi suoni'), tog('set-vissound', 'lbl-vis-sound', s.visualSoundCues))
      ) +
      gruppo(
        'Statistiche anonime',
        riga('shield', '#ff7a1a', '<span class="rl">Invio anonimo</span>', `<button id="set-telemetria" class="sh-btn sm ${telAttiva ? 'mint' : 'ghost'}" aria-pressed="${telAttiva}">${telAttiva ? 'Attive' : 'Spente'}</button>`) +
          `<div class="imp-nota">
            <strong>Cosa raccogliamo</strong>
            <ul class="imp-elenco">
              <li>Apertura app: fascia schermo, lingua</li>
              <li>Qualità grafica e accessibilità scelte</li>
              <li>Passi del tutorial</li>
              <li>Partite: metri, punteggio, durata</li>
              <li>Bioma, causa di morte, FPS medi</li>
              <li>Checkpoint, riprova, apertura bauli</li>
              <li>Acquisti con monete, condivisione</li>
              <li>Errori tecnici</li>
            </ul>
            <strong>Cosa NON raccogliamo</strong>
            <ul class="imp-elenco">
              <li>Identificativi del dispositivo, cookie</li>
              <li>Dati personali: nome, email, posizione</li>
            </ul>
          </div>` +
          (INFORMATIVA_URL
            ? riga('lock', '#ff7a1a', '<span class="rl">Privacy</span>', `<a id="link-privacy" class="sh-btn sm ghost" href="${INFORMATIVA_URL}" target="_blank" rel="noopener">Informativa privacy</a>`)
            : '')
      ) +
      gruppo(
        'Altro',
        riga('play', '#aab1d8', '<span class="rl">Tutorial</span>', '<button id="set-tut" class="sh-btn sm ghost" type="button">Rivedi</button>') +
          riga('trophy', '#aab1d8', '<span class="rl">Statistiche</span>', '<button id="set-stats" class="sh-btn sm ghost" type="button">Apri</button>') +
          riga('settings', '#aab1d8', '<span class="rl">Tower Climb</span>', `<small class="imp-versione">Versione ${typeof __VERSIONE__ !== 'undefined' ? __VERSIONE__ : '—'}</small>`)
      );

    this.bodyEl.querySelectorAll('#seg-sens .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.val;
        this.game.setDragSensitivity(val);
        this.renderSettings();
        this.bodyEl.querySelector(`#seg-sens .seg-btn[data-val="${val}"]`)?.focus({ preventScroll: true });
      });
    });
    this.bodyEl.querySelectorAll('#seg-corner .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.val;
        this.game.setCornerKickMode(val);
        this.renderSettings();
        this.bodyEl.querySelector(`#seg-corner .seg-btn[data-val="${val}"]`)?.focus({ preventScroll: true });
      });
    });
    this.bodyEl.querySelectorAll('#seg-qual .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.val;
        this.game.setGraphicsQuality(val);
        this.renderSettings();
        this.bodyEl.querySelector(`#seg-qual .seg-btn[data-val="${val}"]`)?.focus({ preventScroll: true });
      });
    });

    this.bodyEl.querySelector('#set-music')?.addEventListener('input', (e) => {
      e.target.style.setProperty('--v', e.target.value + '%');
      s.musicVolume = Number(e.target.value) / 100;
      sound.setVolumes(s.sfxVolume, s.musicVolume);
      saveManager.save();
    });
    this.bodyEl.querySelector('#set-sfx')?.addEventListener('input', (e) => {
      e.target.style.setProperty('--v', e.target.value + '%');
      s.sfxVolume = Number(e.target.value) / 100;
      sound.setVolumes(s.sfxVolume, s.musicVolume);
      saveManager.save();
    });
    this.bodyEl.querySelectorAll('#seg-ui-sfx .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.dataset.val;
        s.uiSfxEnabled = val === 'on';
        sound.setUiEnabled(s.uiSfxEnabled);
        saveManager.save();
        if (s.uiSfxEnabled) sound.uiToggle();
        this.renderSettings();
        this.bodyEl.querySelector(`#seg-ui-sfx .seg-btn[data-val="${val}"]`)?.focus({ preventScroll: true });
      });
    });
    this.bodyEl.querySelector('#btn-test-sfx')?.addEventListener('click', () => {
      sound.ensureContext();
      sound.effetti.ready().then(() => {
        sound.jump(false);
        setTimeout(() => sound.coin(), 220);
        setTimeout(() => sound.hit(), 460);
      });
    });
    this.bodyEl.querySelectorAll('#seg-vib .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        s.vibrationLevel = btn.dataset.val;
        s.vibration = s.vibrationLevel !== 'off';
        saveManager.save();
        this.renderSettings();
      });
    });
    this.bodyEl.querySelectorAll('#seg-hud .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        s.hudSize = btn.dataset.val;
        document.body.classList.toggle('large-hud', s.hudSize === 'large');
        saveManager.save();
        this.renderSettings();
      });
    });
    this.bodyEl.querySelectorAll('#seg-speed .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        s.gameSpeed = Number(btn.dataset.val) || 1;
        saveManager.save();
        this.renderSettings();
      });
    });
    this.bodyEl.querySelector('#set-red')?.addEventListener('click', () => {
      s.reducedMotion = !s.reducedMotion;
      document.body.classList.toggle('reduced-motion', s.reducedMotion);
      saveManager.save();
      this.renderSettings();
    });
    this.bodyEl.querySelector('#set-flash')?.addEventListener('click', () => {
      s.reducedFlashes = !s.reducedFlashes;
      saveManager.save();
      this.renderSettings();
    });
    this.bodyEl.querySelector('#set-largetext')?.addEventListener('click', () => {
      s.largeText = !s.largeText;
      document.body.classList.toggle('large-text', s.largeText);
      saveManager.save();
      this.renderSettings();
    });
    this.bodyEl.querySelector('#set-assist')?.addEventListener('click', () => {
      s.jumpAssist = !s.jumpAssist;
      saveManager.save();
      this.renderSettings();
    });
    this.bodyEl.querySelector('#set-colorblind')?.addEventListener('click', () => {
      s.colorblindMode = !s.colorblindMode;
      document.body.classList.toggle('colorblind-mode', s.colorblindMode);
      saveManager.save();
      this.renderSettings();
    });
    this.bodyEl.querySelector('#set-vissound')?.addEventListener('click', () => {
      s.visualSoundCues = !s.visualSoundCues;
      saveManager.save();
      this.renderSettings();
    });
    this.bodyEl.querySelector('#set-telemetria')?.addEventListener('click', () => {
      if (!saveManager.data.telemetria) {
        saveManager.data.telemetria = { attiva: true, primaApertura: '', ultimoGiornoAperto: '' };
      }
      const next = saveManager.data.telemetria.attiva === false;
      saveManager.data.telemetria.attiva = next;
      if (!next) svuotaBufferTelemetria();
      saveManager.save();
      this.renderSettings();
      this.bodyEl.querySelector('#set-telemetria')?.focus({ preventScroll: true });
    });
    this.bodyEl.querySelector('#set-tut')?.addEventListener('click', () => {
      this.close();
      this.onReplayTutorial?.();
    });
    this.bodyEl.querySelector('#set-stats')?.addEventListener('click', () => {
      this.renderProgress('stats');
    });
  }

  renderChestDetail(slotIndex) {
    this.stopPreview();
    const ch = ensureChestState();
    const slot = ch.slots[slotIndex];
    if (!slot) {
      this.close();
      return;
    }
    const cfg = CHEST_TYPES[slot.type] || CHEST_TYPES.legno;
    const rar = RARITY_META[cfg.rarity] || RARITY_META.comune;
    const ready = isChestReady(slot);
    const remaining = Math.max(0, cfg.meters - slot.unlockedMeters);
    const instantCost = getInstantOpenCost(slot);
    const thumb = getChestThumb(slot.type, 256);
    const pct = Math.min(100, Math.round((slot.unlockedMeters / cfg.meters) * 100));

    this.titleEl.textContent = cfg.name;
    this.updateCoinsHeader();

    const probsHtml = cfg.probSummary
      .map((p) => {
        const pr = RARITY_META[p.rarity];
        return `<div class="prob-cella" style="--rc:${pr.color}"><span>${pr.label}</span><b>${p.pct}%</b></div>`;
      })
      .join('');

    this.bodyEl.innerHTML = `
      <div class="chest-hero" style="--rc:${rar.color}">
        ${thumb ? `<img class="chest-hero-img" src="${thumb}" alt="${cfg.name}" />` : ''}
        <span class="rar-pill" style="--rc:${rar.color}">${rar.label}</span>
        <p class="chest-hero-desc">${cfg.desc}</p>
        <div class="chest-hero-metri">
          <div class="chest-hero-riga"><span>${ready ? 'Pronto da aprire!' : `Mancano ${remaining} m`}</span><b>${slot.unlockedMeters} / ${cfg.meters} m</b></div>
          <div class="sh-bar oro"><i style="width:${pct}%"></i></div>
        </div>
      </div>

      <div class="sh-sect"><h3>Probabilità oggetti</h3></div>
      <div class="probs">${probsHtml}</div>
      <p class="chest-detail-note">Monete garantite: ${cfg.coinsRange[0]}–${cfg.coinsRange[1]}. Nessun doppione: gli oggetti già posseduti diventano monete.</p>

      <div class="chest-detail-actions">
        ${
          ready
            ? `<button id="chest-open-now-btn" class="sh-btn gold full" type="button">Apri</button>`
            : `
          ${
            !slot.unlocking
              ? `<button id="chest-start-unlock-btn" class="sh-btn play full" type="button">Inizia a sbloccare</button>`
              : `<button class="sh-btn ghost full" disabled>In sblocco con i metri…</button>`
          }
          <button id="chest-instant-btn" class="sh-btn ${getCoins() < instantCost ? 'ghost' : 'gold'} full" type="button" ${getCoins() < instantCost ? 'disabled' : ''}>
            Apri ora — ${fmt(instantCost)} ${icon('coin')}
          </button>
        `
        }
      </div>
    `;

    this.bodyEl.querySelector('#chest-start-unlock-btn')?.addEventListener('click', () => {
      startUnlockChest(slotIndex);
      sound.uiClick();
      this.renderChestDetail(slotIndex);
      this.onSyncMenu?.();
    });

    this.bodyEl.querySelector('#chest-instant-btn')?.addEventListener('click', () => {
      this.close();
      this.onOpenChest?.(slotIndex, true);
    });

    this.bodyEl.querySelector('#chest-open-now-btn')?.addEventListener('click', () => {
      this.close();
      this.onOpenChest?.(slotIndex, false);
    });
  }
}
