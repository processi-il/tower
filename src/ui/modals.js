import * as THREE from 'three';
import { createVoxelPlayer } from '../game/playerModel.js';
import { saveManager } from '../game/save.js';
import { sound } from '../game/audio.js';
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
  dateToSeed,
  getTimeUntilMidnightText,
  claimMission,
  claimDailyChest,
  ACHIEVEMENT_DEFS,
  getAchievementProgress,
} from '../game/missions.js';
import { getLocalLeaderboard } from './leaderboard.js';
import { shareRunResult } from './share.js';

export class ModalManager {
  constructor(game, onStartDaily, onReplayTutorial, onSyncMenu) {
    this.game = game;
    this.onStartDaily = onStartDaily;
    this.onReplayTutorial = onReplayTutorial;
    this.onSyncMenu = onSyncMenu;

    this.overlay = document.getElementById('modal-overlay');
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

    this.closeBtn?.addEventListener('click', () => this.close());
    this.overlay?.addEventListener('click', (e) => {
      if (e.target === this.overlay) this.close();
    });
  }

  open(type) {
    this.activeModal = type;
    this.updateCoinsHeader();
    this.overlay.classList.remove('hidden');
    if (type === 'wardrobe') this.renderWardrobe('skins');
    else if (type === 'missions') this.renderMissions();
    else if (type === 'progress') this.renderProgress('achievements');
    else if (type === 'settings') this.renderSettings();
  }

  close() {
    this.stopPreview();
    this.activeModal = null;
    this.overlay.classList.add('hidden');
    this.onSyncMenu?.();
  }

  updateCoinsHeader() {
    if (this.coinsEl) this.coinsEl.textContent = `🪙 ${getCoins()}`;
  }

  stopPreview() {
    if (this.previewRaf) {
      cancelAnimationFrame(this.previewRaf);
      this.previewRaf = null;
    }
    if (this.previewRenderer) {
      this.previewRenderer.dispose();
      this.previewRenderer = null;
    }
    this.previewScene = null;
    this.previewCamera = null;
    this.previewRig = null;
  }

  startPreview(canvas) {
    this.stopPreview();
    if (!canvas) return;
    this.previewRenderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    this.previewRenderer.setSize(150, 150, false);
    this.previewRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    this.previewScene = new THREE.Scene();
    this.previewCamera = new THREE.PerspectiveCamera(36, 1, 0.1, 20);
    this.previewCamera.position.set(0, 0.72, 2.25);
    this.previewCamera.lookAt(0, 0.48, 0);

    const hemi = new THREE.HemisphereLight(0xffffff, 0x334155, 1.1);
    const dir = new THREE.DirectionalLight(0xffffff, 1.0);
    dir.position.set(2, 3, 2);
    this.previewScene.add(hemi, dir);

    this.previewRig = createVoxelPlayer();
    applySkinToRig(this.previewRig, saveManager.data.collection.equippedSkin);
    this.previewScene.add(this.previewRig.root);

    const tick = () => {
      if (!this.previewRenderer || !this.previewScene) return;
      if (this.previewRig) {
        this.previewRig.root.rotation.y += 0.025;
      }
      this.previewRenderer.render(this.previewScene, this.previewCamera);
      this.previewRaf = requestAnimationFrame(tick);
    };
    tick();
  }

  renderWardrobe(tab = 'skins') {
    this.titleEl.textContent = 'ARMADIO & NEGOZIO';
    this.updateCoinsHeader();
    const col = saveManager.data.collection;

    this.bodyEl.innerHTML = `
      <div class="wardrobe-preview-wrap">
        <canvas id="wardrobe-preview-canvas" width="150" height="150"></canvas>
      </div>
      <div class="modal-tabs">
        <button class="tab-btn ${tab === 'skins' ? 'active' : ''}" data-tab="skins">Skin</button>
        <button class="tab-btn ${tab === 'trails' ? 'active' : ''}" data-tab="trails">Scie</button>
        <button class="tab-btn ${tab === 'landings' ? 'active' : ''}" data-tab="landings">Effetti</button>
        <button class="tab-btn ${tab === 'upgrades' ? 'active' : ''}" data-tab="upgrades">Potenzia</button>
      </div>
      <div id="wardrobe-grid" class="modal-list"></div>
    `;

    this.startPreview(this.bodyEl.querySelector('#wardrobe-preview-canvas'));

    this.bodyEl.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.renderWardrobe(btn.dataset.tab));
    });

    const grid = this.bodyEl.querySelector('#wardrobe-grid');

    if (tab === 'skins') {
      grid.innerHTML = SKINS.map((s) => {
        const unlocked = col.unlockedSkins.includes(s.id);
        const equipped = col.equippedSkin === s.id;
        return `
          <div class="item-row ${equipped ? 'equipped' : ''}">
            <div>
              <strong>${s.name}</strong>
              <small>${unlocked ? (equipped ? 'Equipaggiata' : 'Sbloccata') : s.unlockText}</small>
            </div>
            <button class="mini-btn" data-id="${s.id}" ${equipped ? 'disabled' : ''}>
              ${equipped ? 'IN USO' : unlocked ? 'USA' : `🪙 ${s.cost}`}
            </button>
          </div>
        `;
      }).join('');
      grid.querySelectorAll('.mini-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (equipOrBuySkin(btn.dataset.id)) {
            sound.coin();
            this.game.refreshPlayerSkin();
            if (this.previewRig) applySkinToRig(this.previewRig, saveManager.data.collection.equippedSkin);
            this.renderWardrobe('skins');
          }
        });
      });
    } else if (tab === 'trails') {
      grid.innerHTML = TRAILS.map((t) => {
        const unlocked = col.unlockedTrails.includes(t.id);
        const equipped = col.equippedTrail === t.id;
        return `
          <div class="item-row ${equipped ? 'equipped' : ''}">
            <div><strong>${t.name}</strong><small>${unlocked ? 'Disponibile' : `${t.cost} 🪙`}</small></div>
            <button class="mini-btn" data-id="${t.id}" ${equipped ? 'disabled' : ''}>
              ${equipped ? 'IN USO' : unlocked ? 'USA' : `🪙 ${t.cost}`}
            </button>
          </div>
        `;
      }).join('');
      grid.querySelectorAll('.mini-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (equipOrBuyTrail(btn.dataset.id)) {
            sound.coin();
            this.renderWardrobe('trails');
          }
        });
      });
    } else if (tab === 'landings') {
      grid.innerHTML = LANDINGS.map((l) => {
        const unlocked = col.unlockedLandings.includes(l.id);
        const equipped = col.equippedLanding === l.id;
        return `
          <div class="item-row ${equipped ? 'equipped' : ''}">
            <div><strong>${l.name}</strong><small>${unlocked ? 'Disponibile' : `${l.cost} 🪙`}</small></div>
            <button class="mini-btn" data-id="${l.id}" ${equipped ? 'disabled' : ''}>
              ${equipped ? 'IN USO' : unlocked ? 'USA' : `🪙 ${l.cost}`}
            </button>
          </div>
        `;
      }).join('');
      grid.querySelectorAll('.mini-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (equipOrBuyLanding(btn.dataset.id)) {
            sound.coin();
            this.renderWardrobe('landings');
          }
        });
      });
    } else if (tab === 'upgrades') {
      grid.innerHTML = UPGRADE_DEFS.map((u) => {
        const lvl = getUpgradeLevel(u.id);
        const cost = getUpgradeCost(u);
        return `
          <div class="item-row">
            <div>
              <strong>${u.icon} ${u.name} (Lv.${lvl}/${u.maxLevel})</strong>
              <small>${u.desc}</small>
            </div>
            <button class="mini-btn" data-id="${u.id}" ${cost === null ? 'disabled' : ''}>
              ${cost === null ? 'MAX' : `🪙 ${cost}`}
            </button>
          </div>
        `;
      }).join('');
      grid.querySelectorAll('.mini-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (buyUpgrade(btn.dataset.id)) {
            sound.powerup();
            this.renderWardrobe('upgrades');
          }
        });
      });
    }
  }

  renderMissions() {
    this.stopPreview();
    ensureDailyState();
    this.titleEl.textContent = 'MISSIONI & SFIDA';
    this.updateCoinsHeader();
    const today = getTodayKey(0);
    const mData = saveManager.data.missions;
    const dc = saveManager.data.dailyChallenge;
    const chestReady = mData.chestProgress >= 3 && mData.chestClaimedDate !== today;
    const chestClaimed = mData.chestClaimedDate === today;

    this.bodyEl.innerHTML = `
      <div class="mission-header-info">
        <span>🔥 Serie: <strong>${mData.streak || 0}/7 giorni</strong></span>
        <span>⏳ Nuove tra ${getTimeUntilMidnightText()}</span>
      </div>
      <div class="chest-card">
        <div>
          <strong>🎁 Baule Giornaliero (${mData.chestProgress}/3)</strong>
          <small>Completa tutte e 3 le missioni per +120 🪙</small>
        </div>
        <button id="claim-chest-btn" class="mini-btn" ${chestReady ? '' : 'disabled'}>
          ${chestClaimed ? 'APERTO' : chestReady ? 'APRI!' : `${mData.chestProgress}/3`}
        </button>
      </div>
      <div class="modal-list">
        ${mData.items
          .map((m) => {
            const pct = Math.min(100, Math.round((m.progress / m.target) * 100));
            const ready = !m.claimed && m.progress >= m.target;
            return `
              <div class="item-row ${m.claimed ? 'equipped' : ''}">
                <div style="flex:1">
                  <strong>${m.title}</strong>
                  <div class="prog-bar"><div class="prog-fill" style="width:${pct}%"></div></div>
                  <small>${m.progress}/${m.target} • Premio: +${m.reward} 🪙</small>
                </div>
                <button class="mini-btn claim-mission-btn" data-id="${m.id}" ${ready ? '' : 'disabled'}>
                  ${m.claimed ? 'FATTO' : ready ? 'RITIRA' : `${pct}%`}
                </button>
              </div>
            `;
          })
          .join('')}
      </div>
      <div class="daily-card">
        <div>
          <strong>📅 Sfida del Giorno</strong>
          <small>Oggi: ${dc.bestMetersToday} m • Ieri: ${dc.bestMetersYesterday} m</small>
        </div>
        <div style="display:flex;gap:6px;">
          <button id="play-daily-btn" class="mini-btn">${dc.officialPlayed ? 'ALLENATI' : 'GIOCA!'}</button>
          <button id="share-daily-btn" class="mini-btn">INVITA</button>
        </div>
      </div>
    `;

    this.bodyEl.querySelector('#claim-chest-btn')?.addEventListener('click', () => {
      if (claimDailyChest()) {
        sound.newRecord();
        this.renderMissions();
      }
    });

    this.bodyEl.querySelectorAll('.claim-mission-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (claimMission(btn.dataset.id) > 0) {
          sound.coin();
          this.renderMissions();
        }
      });
    });

    this.bodyEl.querySelector('#play-daily-btn')?.addEventListener('click', () => {
      this.close();
      this.onStartDaily?.();
    });

    this.bodyEl.querySelector('#share-daily-btn')?.addEventListener('click', () => {
      const seed = dateToSeed('daily_' + today);
      shareRunResult({
        meters: dc.bestMetersToday,
        score: dc.bestScoreToday,
        biomeName: 'Sfida del Giorno',
        skinName: 'Tower Climb',
        isDaily: true,
        seed,
      });
    });
  }

  renderProgress(tab = 'achievements') {
    this.stopPreview();
    this.titleEl.textContent = 'TRAGUARDI & RECORD';
    this.updateCoinsHeader();

    this.bodyEl.innerHTML = `
      <div class="modal-tabs">
        <button class="tab-btn ${tab === 'achievements' ? 'active' : ''}" data-tab="achievements">Traguardi</button>
        <button class="tab-btn ${tab === 'stats' ? 'active' : ''}" data-tab="stats">Statistiche</button>
        <button class="tab-btn ${tab === 'leaderboard' ? 'active' : ''}" data-tab="leaderboard">Classifica</button>
      </div>
      <div id="progress-content" class="modal-list"></div>
    `;

    this.bodyEl.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.renderProgress(btn.dataset.tab));
    });

    const content = this.bodyEl.querySelector('#progress-content');

    if (tab === 'achievements') {
      const sorted = ACHIEVEMENT_DEFS.map((def) => {
        const { val, tier } = getAchievementProgress(def);
        const nextGoal = tier < 3 ? def.tiers[tier] : def.tiers[2];
        const ratio = Math.min(1, val / Math.max(1, nextGoal));
        return { def, val, tier, nextGoal, ratio };
      }).sort((a, b) => (a.tier === 3 ? -1 : 1) - (b.tier === 3 ? -1 : 1) || b.ratio - a.ratio);

      const medals = ['⚪', '🥉', '🥈', '🥇'];
      content.innerHTML = sorted
        .map(
          (item) => `
          <div class="item-row">
            <div style="flex:1">
              <strong>${medals[item.tier]} ${item.def.title}</strong>
              <small>${item.def.desc}: ${item.val}/${item.nextGoal}</small>
              <div class="prog-bar"><div class="prog-fill" style="width:${Math.round(item.ratio * 100)}%"></div></div>
            </div>
            <span class="tier-tag">${item.tier === 3 ? 'ORO' : `+${item.def.rewards[item.tier]} 🪙`}</span>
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
        <div class="stats-grid">
          <div class="stat-box"><span>Partite giocate</span><strong>${st.gamesPlayed}</strong></div>
          <div class="stat-box"><span>Tempo totale</span><strong>${mins} min</strong></div>
          <div class="stat-box"><span>Altezza media</span><strong>${avgM} m</strong></div>
          <div class="stat-box"><span>Combo massima</span><strong>×${Math.max(1, st.maxCombo)}</strong></div>
          <div class="stat-box"><span>Atterraggi perfetti</span><strong>${perfPct}%</strong></div>
          <div class="stat-box"><span>Biomi visitati</span><strong>${(st.visitedBiomes || []).length}</strong></div>
        </div>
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
              <span>${e.score.toLocaleString('it-IT')} pt • ${e.date}</span>
            </div>
          `
            )
            .join('')
        : '<p class="empty-msg">Nessuna partita registrata ancora in questa modalità.</p>';
    }
  }

  renderSettings() {
    this.stopPreview();
    this.titleEl.textContent = 'IMPOSTAZIONI';
    this.updateCoinsHeader();
    const s = saveManager.data.settings;

    this.bodyEl.innerHTML = `
      <div class="modal-list">
        <div class="item-row">
          <label for="set-music">🎵 Musica</label>
          <input id="set-music" type="range" min="0" max="100" value="${Math.round(s.musicVolume * 100)}" />
        </div>
        <div class="item-row">
          <label for="set-sfx">🔊 Effetti</label>
          <input id="set-sfx" type="range" min="0" max="100" value="${Math.round(s.sfxVolume * 100)}" />
        </div>
        <div class="item-row">
          <span>📳 Vibrazione</span>
          <button id="set-vib" class="mini-btn">${s.vibration ? 'ON' : 'OFF'}</button>
        </div>
        <div class="item-row">
          <span>✨ Riduzione effetti (Accessibilità)</span>
          <button id="set-red" class="mini-btn">${s.reducedMotion ? 'ON' : 'OFF'}</button>
        </div>
        <div class="item-row">
          <span>✋ Controlli mancini</span>
          <button id="set-left" class="mini-btn">${s.leftHanded ? 'ON' : 'OFF'}</button>
        </div>
        <div class="item-row">
          <span>🎨 Qualità grafica</span>
          <button id="set-qual" class="mini-btn">${s.graphicsQuality.toUpperCase()}</button>
        </div>
        <div class="item-row">
          <span>❓ Tutorial iniziale</span>
          <button id="set-tut" class="mini-btn">RIVEDI</button>
        </div>
      </div>
    `;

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
    this.bodyEl.querySelector('#set-vib')?.addEventListener('click', () => {
      s.vibration = !s.vibration;
      saveManager.save();
      this.renderSettings();
    });
    this.bodyEl.querySelector('#set-red')?.addEventListener('click', () => {
      s.reducedMotion = !s.reducedMotion;
      saveManager.save();
      this.renderSettings();
    });
    this.bodyEl.querySelector('#set-left')?.addEventListener('click', () => {
      s.leftHanded = !s.leftHanded;
      saveManager.save();
      document.getElementById('touch-controls')?.classList.toggle('left-handed', s.leftHanded);
      this.renderSettings();
    });
    this.bodyEl.querySelector('#set-qual')?.addEventListener('click', () => {
      const order = ['low', 'medium', 'high'];
      const next = order[(order.indexOf(s.graphicsQuality) + 1) % order.length];
      this.game.setGraphicsQuality(next);
      this.renderSettings();
    });
    this.bodyEl.querySelector('#set-tut')?.addEventListener('click', () => {
      this.close();
      this.onReplayTutorial?.();
    });
  }
}
