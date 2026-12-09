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

export function getChestThumb(type) {
  if (chestThumbCache[type]) return chestThumbCache[type];
  try {
    const renderer = getSharedOffscreenRenderer();
    impostaDimensioneRenderer(renderer, 96);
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
    chestThumbCache[type] = url;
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
    this.overlay?.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });

    // Trascina verso il basso per chiudere il bottom sheet
    let dragStartY = null;
    this.dragHandle?.addEventListener('pointerdown', (e) => {
      dragStartY = e.clientY;
      this.dragHandle.setPointerCapture(e.pointerId);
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
      this.sheet.style.transform = '';
      if (dy > 80) this.close();
    };
    this.dragHandle?.addEventListener('pointerup', endDrag);
    this.dragHandle?.addEventListener('pointercancel', endDrag);
  }

  open(type, subTab = null) {
    this.activeModal = type;
    this.updateCoinsHeader();
    this.overlay.classList.remove('hidden');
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
  }

  close() {
    this.stopPreview();
    this.activeModal = null;
    this.overlay.classList.add('hidden');
    closeDialogFocus(this.overlay);
    rilasciaRendererSecondario();
    this.onSyncMenu?.();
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
    this.titleEl.textContent = tab === 'upgrades' ? 'NEGOZIO' : 'ARMADIO';
    this.updateCoinsHeader();
    const col = saveManager.data.collection;

    const selSkin = SKINS.find((s) => s.id === this.selectedSkinId) || SKINS[0];
    const selUnlocked = col.unlockedSkins.includes(selSkin.id);
    const selEquipped = col.equippedSkin === selSkin.id;
    const selChestOnly = selSkin.source === 'baule';

    const heroBtnLabel = selEquipped
      ? `${icon('check')} Indossato`
      : selUnlocked
        ? `Indossa ${selSkin.name}`
        : selChestOnly
          ? `${icon('lock')} Solo nei bauli`
          : `Compra ${selSkin.name} per ${fmt(selSkin.cost)} monete`;
    const heroBtnDisabled = selEquipped || (!selUnlocked && selChestOnly);

    const heroHtml =
      tab === 'skins'
        ? `
      <div class="wardrobe-hero">
        <canvas id="wardrobe-preview-canvas" width="120" height="120" class="${!selUnlocked && selChestOnly ? 'silhouette' : ''}"></canvas>
        <div class="wardrobe-hero-info">
          <strong>${!selUnlocked && selChestOnly ? '???' : selSkin.name}</strong>
          <small>${selUnlocked ? (selEquipped ? 'Indossato ora' : 'Pronto da indossare') : selChestOnly ? selSkin.unlockText : `${fmt(selSkin.cost)} ${icon('coin')}`}</small>
          <button id="hero-skin-action" class="mini-btn ${heroBtnDisabled ? '' : 'primary'}" ${heroBtnDisabled ? 'disabled' : ''}>
            ${heroBtnLabel}
          </button>
        </div>
      </div>`
        : '';

    this.bodyEl.innerHTML = `
      ${heroHtml}
      <div class="modal-tabs" role="tablist" aria-label="Categorie armadio">
        <button class="tab-chip ${tab === 'skins' ? 'active' : ''}" data-tab="skins" role="tab" aria-selected="${tab === 'skins'}">Skin</button>
        <button class="tab-chip ${tab === 'trails' ? 'active' : ''}" data-tab="trails" role="tab" aria-selected="${tab === 'trails'}">Scie</button>
        <button class="tab-chip ${tab === 'landings' ? 'active' : ''}" data-tab="landings" role="tab" aria-selected="${tab === 'landings'}">Effetti</button>
        <button class="tab-chip ${tab === 'upgrades' ? 'active' : ''}" data-tab="upgrades" role="tab" aria-selected="${tab === 'upgrades'}">Potenziamenti</button>
      </div>
      <div id="wardrobe-grid"></div>
    `;

    if (tab === 'skins') {
      this.startPreview(this.bodyEl.querySelector('#wardrobe-preview-canvas'), selSkin.id);
      this.bodyEl.querySelector('#hero-skin-action')?.addEventListener('click', () => {
        if (equipOrBuySkin(selSkin.id)) {
          sound.equipSkin();
          this.game.vibrate?.(18);
          this.game.refreshPlayerSkin();
          this.renderWardrobe('skins');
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
        const thumb = getSkinThumb(s.id);
        const statusHtml = equipped
          ? `<span class="skin-card-status ok">${icon('check')} Indossato</span>`
          : unlocked
            ? `<span class="skin-card-status ok">Sbloccato</span>`
            : chestOnlyLocked
              ? `<span class="skin-card-status">${icon('lock')} Baule</span>`
              : `<span class="skin-card-status">${s.cost > 0 ? `${icon('coin')} ${fmt(s.cost)}` : `${icon('lock')} Bloccato`}</span>`;
        return `
          <button class="skin-card ${equipped ? 'equipped' : ''} ${selected ? 'selected' : ''}" data-id="${s.id}" type="button">
            ${
              thumb
                ? `<div class="skin-thumb-wrap"><img class="skin-thumb ${chestOnlyLocked ? 'silhouette' : ''}" src="${thumb}" alt="${chestOnlyLocked ? 'Skin segreta' : s.name}" />${chestOnlyLocked ? '<span class="skin-qmark">?</span>' : ''}</div>`
                : ''
            }
            <strong>${chestOnlyLocked ? '???' : s.name}</strong>
            ${selected ? '<span class="skin-selected-check" aria-hidden="true">✓</span>' : ''}
            ${statusHtml}
          </button>
        `;
      }).join('');
      grid.querySelectorAll('.skin-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.id;
          this.selectedSkinId = id;
          this.renderWardrobe('skins');
          this.bodyEl.querySelector(`.skin-card[data-id="${id}"]`)?.focus({ preventScroll: true });
        });
      });
    } else if (tab === 'trails') {
      grid.className = 'item-list';
      grid.innerHTML = TRAILS.map((t) => {
        const unlocked = col.unlockedTrails.includes(t.id);
        const equipped = col.equippedTrail === t.id;
        return `
          <div class="item-row ${equipped ? 'equipped' : ''}">
            <div><strong>${t.name}</strong><small>${unlocked ? 'Disponibile' : `${fmt(t.cost)} monete`}</small></div>
            <button class="mini-btn ${equipped ? '' : 'primary'}" data-id="${t.id}" ${equipped ? 'disabled' : ''} aria-label="${equipped ? `${t.name} indossata` : unlocked ? `Indossa ${t.name}` : `Compra ${t.name} per ${fmt(t.cost)} monete`}">
              ${equipped ? `${icon('check')} Indossato` : unlocked ? `Indossa` : `${icon('coin')} ${fmt(t.cost)}`}
            </button>
          </div>
        `;
      }).join('');
      grid.querySelectorAll('.mini-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (equipOrBuyTrail(btn.dataset.id)) {
            sound.shopBuy();
            this.game.vibrate?.(18);
            this.renderWardrobe('trails');
          } else {
            sound.shopFail();
            this.avvisaMonete(TRAILS.find((t) => t.id === btn.dataset.id)?.cost);
          }
        });
      });
    } else if (tab === 'landings') {
      grid.className = 'item-list';
      grid.innerHTML = LANDINGS.map((l) => {
        const unlocked = col.unlockedLandings.includes(l.id);
        const equipped = col.equippedLanding === l.id;
        return `
          <div class="item-row ${equipped ? 'equipped' : ''}">
            <div><strong>${l.name}</strong><small>${unlocked ? 'Disponibile' : `${fmt(l.cost)} monete`}</small></div>
            <button class="mini-btn ${equipped ? '' : 'primary'}" data-id="${l.id}" ${equipped ? 'disabled' : ''} aria-label="${equipped ? `${l.name} indossato` : unlocked ? `Indossa ${l.name}` : `Compra ${l.name} per ${fmt(l.cost)} monete`}">
              ${equipped ? `${icon('check')} Indossato` : unlocked ? `Indossa` : `${icon('coin')} ${fmt(l.cost)}`}
            </button>
          </div>
        `;
      }).join('');
      grid.querySelectorAll('.mini-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (equipOrBuyLanding(btn.dataset.id)) {
            sound.shopBuy();
            this.game.vibrate?.(18);
            this.renderWardrobe('landings');
          } else {
            sound.shopFail();
            this.avvisaMonete(LANDINGS.find((l) => l.id === btn.dataset.id)?.cost);
          }
        });
      });
    } else if (tab === 'upgrades') {
      grid.className = 'item-list';
      grid.innerHTML = UPGRADE_DEFS.map((u) => {
        const lvl = getUpgradeLevel(u.id);
        const cost = getUpgradeCost(u);
        return `
          <div class="item-row">
            <div>
              <strong>${u.name} (${lvl}/${u.maxLevel})</strong>
              <small>${u.desc}</small>
            </div>
            <button class="mini-btn ${cost !== null ? 'primary' : ''}" data-id="${u.id}" ${cost === null ? 'disabled' : ''} aria-label="${cost === null ? `${u.name} al massimo` : `Compra ${u.name} per ${fmt(cost)} monete`}">
              ${cost === null ? 'MAX' : `${icon('coin')} ${fmt(cost)}`}
            </button>
          </div>
        `;
      }).join('');
      grid.querySelectorAll('.mini-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (buyUpgrade(btn.dataset.id)) {
            sound.shopBuy();
            this.game.vibrate?.(18);
            this.renderWardrobe('upgrades');
          } else {
            sound.shopFail();
            const def = UPGRADE_DEFS.find((u) => u.id === btn.dataset.id);
            this.avvisaMonete(def ? getUpgradeCost(def) : null);
          }
        });
      });
    }
  }

  renderMissions() {
    this.stopPreview();
    ensureDailyState();
    this.titleEl.textContent = 'MISSIONI';
    this.updateCoinsHeader();
    const today = getTodayKey(0);
    const mData = saveManager.data.missions;
    const dc = saveManager.data.dailyChallenge;
    const chestReady = mData.chestProgress >= 3 && mData.chestClaimedDate !== today;
    const chestClaimed = mData.chestClaimedDate === today;
    const pieni = Boolean(bauli.bauliPieni?.());

    this.bodyEl.innerHTML = `
      <div class="chest-banner">
        <div>
          <strong>${icon('gift')} Baule giornaliero (${mData.chestProgress}/3 missioni)</strong>
          <small>Serie: ${(() => {
            const giorniSerie = mData.streak > 0 ? ((mData.streak - 1) % 7) + 1 : 0;
            return `${giorniSerie} ${giorniSerie === 1 ? 'giorno' : 'giorni'} su 7`;
          })()} (${mData.streak || 0} in totale) • Nuove missioni tra ${getTimeUntilMidnightText()}</small>
        </div>
        <button id="claim-chest-btn" class="mini-btn ${chestReady ? 'primary' : ''}" ${chestReady ? '' : 'disabled'}>
          ${chestClaimed ? 'Ritirato' : chestReady ? (pieni ? 'Libera uno slot' : 'Ritira baule') : `${mData.chestProgress}/3`}
        </button>
      </div>
      <div class="item-list" style="margin-bottom:10px;">
        ${mData.items
          .map((m) => {
            const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
            const ready = !m.claimed && m.progress >= m.target;
            return `
              <div class="item-row ${m.claimed ? 'equipped' : ''}">
                <div style="flex:1">
                  <strong>${m.title}</strong>
                  <small>${m.progress}/${m.target} • +${fmt(m.reward)} monete</small>
                  <div class="progress-bar-bg"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
                </div>
                <button class="mini-btn ${ready ? 'primary' : ''} claim-mission-btn" data-id="${m.id}" ${ready ? '' : 'disabled'}>
                  ${m.claimed ? 'Ritirata' : ready ? 'Ritira' : `${pct}%`}
                </button>
              </div>
            `;
          })
          .join('')}
      </div>
      <div class="daily-card">
        <div>
          <strong>Sfida del giorno</strong>
          <small>${dc.officialPlayed ? 'Tentativo ufficiale già usato: ora ti alleni • ' : 'Il primo tentativo è quello ufficiale • '}Oggi: ${dc.bestMetersToday} m • Ieri: ${dc.bestMetersYesterday} m</small>
        </div>
        <button id="play-daily-btn" class="mini-btn primary">${dc.officialPlayed ? 'Allenamento' : 'GIOCA'}</button>
      </div>
    `;

    this.bodyEl.querySelector('#claim-chest-btn')?.addEventListener('click', () => {
      if (bauli.bauliPieni?.()) {
        sound.shopFail();
        this.game.onShowToast?.('Gli slot dei bauli sono pieni: aprine uno e poi ritira');
        return;
      }
      const res = claimDailyChest();
      if (!res) {
        sound.shopFail();
        return;
      }
      if (res) {
        sound.dailyReward();
        this.game.vibrate?.(20);
        this.renderMissions();
        if (res.chestRes?.status === 'converted') {
          this.game.onShowToast?.(`Slot pieni: baule convertito in ${res.chestRes.coins} monete`);
        } else if (res.chestRes) {
          this.game.onShowToast?.(`${res.chestRes.name} ottenuto!`);
        }
      }
    });

    this.bodyEl.querySelectorAll('.claim-mission-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (claimMission(btn.dataset.id) > 0) {
          sound.missionComplete();
          this.game.vibrate?.(15);
          this.renderMissions();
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
    this.titleEl.textContent = 'RECORD';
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

      const medalIcons = ['', icon('medalBronze'), icon('medalSilver'), icon('medalGold')];
      content.innerHTML = sorted
        .map(
          (item) => `
          <div class="item-row">
            <div style="flex:1">
              <strong style="display:flex;align-items:center;gap:6px;">${medalIcons[item.tier]} ${item.def.title}</strong>
              <small>${item.def.desc}: ${item.val}/${item.nextGoal}</small>
              <div class="progress-bar-bg"><div class="progress-bar-fill" style="width:${Math.round(item.ratio * 100)}%"></div></div>
            </div>
            <span class="mini-btn">${item.tier === 3 ? 'ORO' : `+${item.def.rewards[item.tier]}`}</span>
          </div>
        `
        )
        .join('');
    } else if (tab === 'stats') {
      const st = saveManager.data.stats;
      const avgM = st.gamesPlayed > 0 ? Math.round(st.totalMeters / st.gamesPlayed) : 0;
      const perfPct = st.totalLandings > 0 ? Math.round((st.perfectLandings / st.totalLandings) * 100) : 0;
      const mins = Math.floor((st.totalTimeSec || 0) / 60);
      content.innerHTML = `
        <div class="item-row"><span>Partite giocate</span><strong>${st.gamesPlayed}</strong></div>
        <div class="item-row"><span>Tempo totale</span><strong>${mins} min</strong></div>
        <div class="item-row"><span>Altezza media</span><strong>${avgM} m</strong></div>
        <div class="item-row"><span>Combo massima</span><strong>×${Math.max(1, st.maxCombo)}</strong></div>
        <div class="item-row"><span>Atterraggi perfetti</span><strong>${perfPct}%</strong></div>
        <div class="item-row"><span>Biomi visitati</span><strong>${(st.visitedBiomes || []).length}</strong></div>
        <div class="item-row"><span>Bauli aperti (Legno / Argento / Oro / Cristallo)</span><strong>${saveManager.data.chests?.opened?.legno || 0} / ${saveManager.data.chests?.opened?.argento || 0} / ${saveManager.data.chests?.opened?.oro || 0} / ${saveManager.data.chests?.opened?.cristallo || 0}</strong></div>
        <div class="item-row"><span>Oggetti trovati nei bauli</span><strong>${st.chestsItemsFound || 0}</strong></div>
        <div class="item-row"><span>Monete dai bauli</span><strong>${fmt(st.chestsCoinsEarned)}</strong></div>
      `;
    } else if (tab === 'leaderboard') {
      const modeKey = this.game.getActiveBestKey();
      const entries = getLocalLeaderboard(modeKey);
      content.innerHTML = entries.length
        ? entries
            .map(
              (e, idx) => `
            <div class="item-row">
              <strong>#${idx + 1} — ${e.meters} m</strong>
              <small>${e.score.toLocaleString('it-IT')} pt • ${e.date}</small>
            </div>
          `
            )
            .join('')
        : '<p style="text-align:center;color:var(--text-muted);font-size:13px;">Nessuna partita registrata ancora.</p>';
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
    this.titleEl.textContent = 'IMPOSTAZIONI';
    this.updateCoinsHeader();
    const s = saveManager.data.settings;

    this.bodyEl.innerHTML = `
      <div class="settings-group-title">Controlli</div>
      <div class="settings-row">
        <span id="lbl-sens">Sensibilità</span>
        <div class="seg-group" id="seg-sens" role="group" aria-labelledby="lbl-sens">
          <button class="seg-btn ${s.dragSensitivity === 'low' ? 'active' : ''}" data-val="low" aria-pressed="${s.dragSensitivity === 'low'}">Bassa</button>
          <button class="seg-btn ${s.dragSensitivity === 'medium' ? 'active' : ''}" data-val="medium" aria-pressed="${s.dragSensitivity === 'medium'}">Media</button>
          <button class="seg-btn ${s.dragSensitivity === 'high' ? 'active' : ''}" data-val="high" aria-pressed="${s.dragSensitivity === 'high'}">Alta</button>
        </div>
      </div>
      <div class="settings-row">
        <span id="lbl-corner">Calcio spigolo</span>
        <div class="seg-group" id="seg-corner" role="group" aria-labelledby="lbl-corner">
          <button class="seg-btn ${s.cornerKickMode === 'auto' ? 'active' : ''}" data-val="auto" aria-pressed="${s.cornerKickMode === 'auto'}">Auto</button>
          <button class="seg-btn ${s.cornerKickMode === 'off' ? 'active' : ''}" data-val="off" aria-pressed="${s.cornerKickMode === 'off'}">Spento</button>
        </div>
      </div>

      <div class="settings-group-title">Audio e vibrazione</div>
      <div class="settings-row">
        <label for="set-music">Musica</label>
        <input id="set-music" type="range" min="0" max="100" value="${Math.round(s.musicVolume * 100)}" />
      </div>
      <div class="settings-row">
        <label for="set-sfx">Effetti</label>
        <input id="set-sfx" type="range" min="0" max="100" value="${Math.round(s.sfxVolume * 100)}" />
      </div>
      <div class="settings-row">
        <span id="lbl-ui-sfx">Suoni interfaccia</span>
        <div class="seg-group" id="seg-ui-sfx" role="group" aria-labelledby="lbl-ui-sfx">
          <button class="seg-btn ${s.uiSfxEnabled !== false ? 'active' : ''}" data-val="on" aria-pressed="${s.uiSfxEnabled !== false}">Attivi</button>
          <button class="seg-btn ${s.uiSfxEnabled === false ? 'active' : ''}" data-val="off" aria-pressed="${s.uiSfxEnabled === false}">Spenti</button>
        </div>
      </div>
      <div class="settings-row">
        <span>Prova volumi</span>
        <button id="btn-test-sfx" class="mini-btn" type="button">Prova suoni</button>
      </div>
      <div class="settings-row">
        <span id="lbl-vib">Vibrazione</span>
        <div class="seg-group" id="seg-vib" role="group" aria-labelledby="lbl-vib">
          <button class="seg-btn ${(s.vibrationLevel || 'high') === 'off' ? 'active' : ''}" data-val="off" aria-pressed="${(s.vibrationLevel || 'high') === 'off'}">Spenta</button>
          <button class="seg-btn ${s.vibrationLevel === 'low' ? 'active' : ''}" data-val="low" aria-pressed="${s.vibrationLevel === 'low'}">Bassa</button>
          <button class="seg-btn ${(s.vibrationLevel || 'high') === 'high' ? 'active' : ''}" data-val="high" aria-pressed="${(s.vibrationLevel || 'high') === 'high'}">Alta</button>
        </div>
      </div>

      <div class="settings-group-title">Grafica</div>
      <div class="settings-row">
        <span id="lbl-qual">Qualità</span>
        <div class="seg-group" id="seg-qual" role="group" aria-labelledby="lbl-qual">
          <button class="seg-btn ${s.graphicsQuality === 'low' ? 'active' : ''}" data-val="low" aria-pressed="${s.graphicsQuality === 'low'}">Bassa</button>
          <button class="seg-btn ${s.graphicsQuality === 'medium' ? 'active' : ''}" data-val="medium" aria-pressed="${s.graphicsQuality === 'medium'}">Media</button>
          <button class="seg-btn ${s.graphicsQuality === 'high' ? 'active' : ''}" data-val="high" aria-pressed="${s.graphicsQuality === 'high'}">Alta</button>
        </div>
      </div>

      <div class="settings-group-title">Accessibilità</div>
      <div class="settings-row">
        <span id="lbl-red-motion">Riduci movimento</span>
        <button id="set-red" class="toggle-switch ${s.reducedMotion ? 'on' : ''}" role="switch" aria-checked="${s.reducedMotion}" aria-labelledby="lbl-red-motion"></button>
      </div>
      <div class="settings-row">
        <span id="lbl-red-flash">Riduci lampeggi</span>
        <button id="set-flash" class="toggle-switch ${s.reducedFlashes ? 'on' : ''}" role="switch" aria-checked="${Boolean(s.reducedFlashes)}" aria-labelledby="lbl-red-flash"></button>
      </div>
      <div class="settings-row">
        <span id="lbl-large-text">Testo grande</span>
        <button id="set-largetext" class="toggle-switch ${s.largeText ? 'on' : ''}" role="switch" aria-checked="${Boolean(s.largeText)}" aria-labelledby="lbl-large-text"></button>
      </div>
      <div class="settings-row">
        <span id="lbl-hud-size">Dimensione HUD</span>
        <div class="seg-group" id="seg-hud" role="group" aria-labelledby="lbl-hud-size">
          <button class="seg-btn ${(s.hudSize || 'normal') === 'normal' ? 'active' : ''}" data-val="normal" aria-pressed="${(s.hudSize || 'normal') === 'normal'}">Normale</button>
          <button class="seg-btn ${s.hudSize === 'large' ? 'active' : ''}" data-val="large" aria-pressed="${s.hudSize === 'large'}">Grande</button>
        </div>
      </div>
      <div class="settings-row">
        <span id="lbl-speed">Velocità di gioco</span>
        <div class="seg-group" id="seg-speed" role="group" aria-labelledby="lbl-speed">
          <button class="seg-btn ${(s.gameSpeed || 1) === 1 ? 'active' : ''}" data-val="1" aria-pressed="${(s.gameSpeed || 1) === 1}">100%</button>
          <button class="seg-btn ${s.gameSpeed === 0.85 ? 'active' : ''}" data-val="0.85" aria-pressed="${s.gameSpeed === 0.85}">85%</button>
          <button class="seg-btn ${s.gameSpeed === 0.7 ? 'active' : ''}" data-val="0.7" aria-pressed="${s.gameSpeed === 0.7}">70%</button>
        </div>
      </div>
      <div class="settings-row">
        <span id="lbl-jump-assist">Aiuto nei salti</span>
        <button id="set-assist" class="toggle-switch ${s.jumpAssist ? 'on' : ''}" role="switch" aria-checked="${Boolean(s.jumpAssist)}" aria-labelledby="lbl-jump-assist"></button>
      </div>
      <div class="settings-row">
        <span id="lbl-colorblind">Colori distinguibili</span>
        <button id="set-colorblind" class="toggle-switch ${s.colorblindMode ? 'on' : ''}" role="switch" aria-checked="${Boolean(s.colorblindMode)}" aria-labelledby="lbl-colorblind"></button>
      </div>
      <div class="settings-row">
        <span id="lbl-vis-sound">Indicatori visivi suoni</span>
        <button id="set-vissound" class="toggle-switch ${s.visualSoundCues ? 'on' : ''}" role="switch" aria-checked="${Boolean(s.visualSoundCues)}" aria-labelledby="lbl-vis-sound"></button>
      </div>

      <div class="settings-group-title">Statistiche anonime</div>
      <div class="settings-row">
        <span>Invia statistiche anonime</span>
        <button id="set-telemetria" class="mini-btn ${(saveManager.data.telemetria?.attiva !== false) ? 'primary' : ''}" aria-pressed="${saveManager.data.telemetria?.attiva !== false}">${saveManager.data.telemetria?.attiva !== false ? 'Attive' : 'Spente'}</button>
      </div>
      <div class="settings-note" style="font-size:12px;color:var(--text-muted);line-height:1.4;margin:4px 0 8px;">
        <strong>Cosa raccogliamo:</strong> apertura app (fascia schermo, lingua, qualità, accessibilità), passi del tutorial, inizio e fine partita (metri, punteggio, durata, bioma, causa di morte, FPS medi), uso del checkpoint, riprova, apertura bauli, acquisti con monete, condivisione ed errori tecnici.<br />
        <strong>Cosa NON raccogliamo:</strong> nessun identificativo del dispositivo, nessun cookie, nessun dato personale, nome, email o posizione.
      </div>
      <div class="settings-row ${INFORMATIVA_URL ? '' : 'hidden'}">
        <span>Privacy</span>
        <a id="link-privacy" class="mini-btn" href="${INFORMATIVA_URL}" target="_blank" rel="noopener">Informativa privacy</a>
      </div>

      <div class="settings-group-title">Altro</div>
      <div class="settings-row">
        <span>Tutorial</span>
        <button id="set-tut" class="mini-btn">Rivedi</button>
      </div>
      <div class="settings-row">
        <span>Statistiche</span>
        <button id="set-stats" class="mini-btn">Apri</button>
      </div>
      <div class="settings-row">
        <span>Tower Climb — Three.js</span>
        <small style="color:var(--text-muted)">Versione ${typeof __VERSIONE__ !== 'undefined' ? __VERSIONE__ : '—'}</small>
      </div>
    `;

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
      s.musicVolume = Number(e.target.value) / 100;
      sound.setVolumes(s.sfxVolume, s.musicVolume);
      saveManager.save();
    });
    this.bodyEl.querySelector('#set-sfx')?.addEventListener('input', (e) => {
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
    const thumb = getChestThumb(slot.type);
    const pct = Math.min(100, Math.round((slot.unlockedMeters / cfg.meters) * 100));

    this.titleEl.textContent = cfg.name.toUpperCase();
    this.updateCoinsHeader();

    const probsHtml = cfg.probSummary
      .map((p) => {
        const pr = RARITY_META[p.rarity];
        return `<span class="chest-prob-pill" style="color:${pr.color};border-color:${pr.color}">${pr.label}: ${p.pct}%</span>`;
      })
      .join('');

    this.bodyEl.innerHTML = `
      <div class="chest-detail-hero">
        ${thumb ? `<img class="chest-detail-thumb" src="${thumb}" alt="${cfg.name}" />` : ''}
        <div class="chest-detail-info">
          <span class="reward-rar-pill" style="color:${rar.color};border-color:${rar.color}">${rar.label}</span>
          <p>${cfg.desc}</p>
          <div class="progress-bar-bg"><div class="progress-bar-fill" style="width:${pct}%"></div></div>
          <small>${ready ? 'Pronto da aprire!' : `${slot.unlockedMeters}/${cfg.meters} m (mancano ${remaining} m)`}</small>
        </div>
      </div>

      <div class="settings-group-title">Probabilità oggetti</div>
      <div class="chest-probs-row">${probsHtml}</div>
      <p class="chest-detail-note">Monete garantite: ${cfg.coinsRange[0]}–${cfg.coinsRange[1]}. Nessun doppione: gli oggetti già posseduti diventano monete.</p>

      <div class="chest-detail-actions">
        ${
          ready
            ? `<button id="chest-open-now-btn" class="primary-btn full-w" type="button">Apri</button>`
            : `
          ${
            !slot.unlocking
              ? `<button id="chest-start-unlock-btn" class="primary-btn full-w" type="button">Inizia a sbloccare</button>`
              : `<button class="mini-btn full-w" disabled>In sblocco con i metri…</button>`
          }
          <button id="chest-instant-btn" class="mini-btn full-w" type="button" ${getCoins() < instantCost ? 'disabled' : ''}>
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
