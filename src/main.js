import { Game } from './game/Game.js';
import { sound } from './game/audio.js';
import { saveManager } from './game/save.js';
import { getCoins } from './game/economy.js';
import { ensureDailyState, hasUnclaimedMissions, getTodayKey, dateToSeed } from './game/missions.js';
import {
  CHEST_TYPES,
  RARITY_META,
  ensureChestState,
  isChestReady,
  hasAnyReadyChest,
  openChestSlot,
} from './game/chests.js';
import { SKINS } from './game/skins.js';
import { BIOMES } from './game/biomes.js';
import { TutorialOverlay } from './ui/tutorial.js';
import { icon } from './ui/icons.js';
import { traccia, svuota, aggiornaStatoAperture } from './game/telemetria.js';
import { varianti } from './game/varianti.js';

const canvas = document.getElementById('game-canvas');
const ui = {
  gameShell: document.getElementById('game-shell'),
  loadingScreen: document.getElementById('loading-screen'),
  loadingBarFill: document.getElementById('loading-bar-fill'),
  speedLines: document.getElementById('speed-lines'),
  minacciaBordo: document.getElementById('minaccia-bordo'),
  minacciaDistanza: document.getElementById('minaccia-distanza'),
  minacciaDistanzaIco: document.getElementById('minaccia-distanza-ico'),
  minacciaDistanzaTxt: document.getElementById('minaccia-distanza-txt'),
  confettiLayer: document.getElementById('confetti-layer'),
  hud: document.getElementById('hud'),
  heightValue: document.getElementById('height-value'),
  bestValue: document.getElementById('best-value'),
  furiaHud: document.getElementById('furia-hud'),
  furiaTacche: document.getElementById('furia-tacche'),
  furiaBarraWrap: document.getElementById('furia-barra-wrap'),
  furiaBarraFill: document.getElementById('furia-barra-fill'),
  livesValue: document.getElementById('lives-value'),
  coinsHudValue: document.getElementById('coins-hud-value'),
  hudCoinIco: document.getElementById('hud-coin-ico'),
  comboCallout: document.getElementById('combo-callout'),
  zoneBadge: document.getElementById('zone-badge'),
  debugZoneBtn: document.getElementById('debug-zone-btn'),
  pauseBtn: document.getElementById('pause-btn'),
  zoneBanner: document.getElementById('zone-banner'),
  zoneBannerTitle: document.getElementById('zone-banner-title'),
  zoneBannerHint: document.getElementById('zone-banner-hint'),
  windBadge: document.getElementById('wind-badge'),
  hazardEdgeBadge: document.getElementById('hazard-edge-badge'),
  refugeBadge: document.getElementById('refuge-badge'),
  refugeIco: document.getElementById('refuge-ico'),
  powerupBadge: document.getElementById('powerup-badge'),
  powerupIcon: document.getElementById('powerup-icon'),
  powerupRingFill: document.getElementById('powerup-ring-fill'),
  countdownBadge: document.getElementById('countdown-badge'),
  thumbIndicator: document.getElementById('thumb-indicator'),
  thumbArrow: document.getElementById('thumb-arrow'),
  homeScreen: document.getElementById('home-screen'),
  homeTapZone: document.getElementById('home-tap-zone'),
  homeBestLabel: document.getElementById('home-best-label'),
  homeSettingsBtn: document.getElementById('home-settings-btn'),
  menuCoinsPill: document.getElementById('menu-coins-pill'),
  welcomePopup: document.getElementById('welcome-popup'),
  a2hsCard: document.getElementById('a2hs-card'),
  a2hsInstallBtn: document.getElementById('a2hs-install-btn'),
  a2hsDismissBtn: document.getElementById('a2hs-dismiss-btn'),
  homeModePill: document.getElementById('home-mode-pill'),
  modePrevBtn: document.getElementById('mode-prev-btn'),
  modeNextBtn: document.getElementById('mode-next-btn'),
  homeModeLabel: document.getElementById('home-mode-label'),
  homeChestsRow: document.getElementById('home-chests-row'),
  startBtn: document.getElementById('start-btn'),
  navWardrobeBtn: document.getElementById('nav-wardrobe-btn'),
  navMissionsBtn: document.getElementById('nav-missions-btn'),
  navProgressBtn: document.getElementById('nav-progress-btn'),
  navShopBtn: document.getElementById('nav-shop-btn'),
  missionsDot: document.getElementById('missions-dot'),
  gameoverOverlay: document.getElementById('gameover-overlay'),
  overlayTitle: document.getElementById('overlay-title'),
  gameoverReason: document.getElementById('gameover-reason'),
  finalHeight: document.getElementById('final-height'),
  finalScore: document.getElementById('final-score'),
  finalRecordGap: document.getElementById('final-record-gap'),
  finalCoinsRow: document.getElementById('final-coins-row'),
  finalMissionsSummary: document.getElementById('final-missions-summary'),
  finalChestBox: document.getElementById('final-chest-box'),
  finalChestName: document.getElementById('final-chest-name'),
  finalChestMeters: document.getElementById('final-chest-meters'),
  finalChestFill: document.getElementById('final-chest-fill'),
  finalOpenChestBtn: document.getElementById('final-open-chest-btn'),
  gameoverDetailsToggle: document.getElementById('gameover-details-toggle'),
  gameoverDetailsBody: document.getElementById('gameover-details-body'),
  finalBest: document.getElementById('final-best'),
  finalCombo: document.getElementById('final-combo'),
  finalMode: document.getElementById('final-mode'),
  retryBtn: document.getElementById('retry-btn'),
  gameoverHomeBtn: document.getElementById('gameover-home-btn'),
  rapidaOverlay: document.getElementById('rapida-overlay'),
  rapidaHeight: document.getElementById('rapida-height'),
  rapidaRetryBtn: document.getElementById('rapida-retry-btn'),
  rapidaHomeBtn: document.getElementById('rapida-home-btn'),
  shareBtn: document.getElementById('share-btn'),
  checkpointOverlay: document.getElementById('checkpoint-overlay'),
  checkpointTitle: document.getElementById('checkpoint-title'),
  checkpointCostLabel: document.getElementById('checkpoint-cost-label'),
  checkpointPayBtn: document.getElementById('checkpoint-pay-btn'),
  checkpointAdBtn: document.getElementById('checkpoint-ad-btn'),
  checkpointSkipBtn: document.getElementById('checkpoint-skip-btn'),
  pauseOverlay: document.getElementById('pause-overlay'),
  resumeBtn: document.getElementById('resume-btn'),
  pauseRestartBtn: document.getElementById('pause-restart-btn'),
  pauseHomeBtn: document.getElementById('pause-home-btn'),
  pauseMuteBtn: document.getElementById('pause-mute-btn'),
  pauseSettingsBtn: document.getElementById('pause-settings-btn'),
  tutorialOverlay: document.getElementById('tutorial-overlay'),
  toastBanner: document.getElementById('toast-banner'),
};

// Inietta icone SVG statiche nei pulsanti
function injectIcons() {
  document.querySelectorAll('[data-ico]').forEach((el) => {
    el.innerHTML = icon(el.dataset.ico);
  });
  if (ui.hudCoinIco) ui.hudCoinIco.innerHTML = icon('coin');
  if (ui.minacciaDistanzaIco) ui.minacciaDistanzaIco.innerHTML = icon('fiamma');
  if (ui.pauseBtn) ui.pauseBtn.innerHTML = icon('pause');
  if (ui.homeSettingsBtn) ui.homeSettingsBtn.innerHTML = icon('settings');
  if (ui.modePrevBtn) ui.modePrevBtn.innerHTML = icon('chevronLeft');
  if (ui.modeNextBtn) ui.modeNextBtn.innerHTML = icon('chevronRight');
  if (ui.gameoverHomeBtn) ui.gameoverHomeBtn.innerHTML = icon('home');
if (ui.rapidaHomeBtn) ui.rapidaHomeBtn.innerHTML = icon('home');
  if (ui.shareBtn) ui.shareBtn.innerHTML = icon('share');
  if (ui.pauseRestartBtn) ui.pauseRestartBtn.innerHTML = icon('retry');
  if (ui.resumeBtn) ui.resumeBtn.innerHTML = icon('play');
  if (ui.pauseHomeBtn) ui.pauseHomeBtn.innerHTML = icon('home');
  if (ui.pauseSettingsBtn) ui.pauseSettingsBtn.innerHTML = icon('settings');
  if (ui.refugeIco) ui.refugeIco.innerHTML = icon('shield');
}
injectIcons();

function syncMuteUI() {
  if (ui.pauseMuteBtn) {
    ui.pauseMuteBtn.innerHTML = sound.muted ? icon('soundOff') : icon('soundOn');
    ui.pauseMuteBtn.setAttribute('aria-pressed', String(!sound.muted));
    ui.pauseMuteBtn.setAttribute('aria-label', sound.muted ? 'Attiva audio' : 'Disattiva audio');
  }
}

function toggleMute() {
  sound.setMuted(!sound.muted);
  saveManager.data.settings.muted = sound.muted;
  saveManager.save();
  syncMuteUI();
}

sound.setVolumes(saveManager.data.settings.sfxVolume, saveManager.data.settings.musicVolume);
sound.setUiEnabled(saveManager.data.settings.uiSfxEnabled !== false);
sound.setMuted(saveManager.data.settings.muted);
syncMuteUI();

ensureDailyState();
const game = new Game(canvas, ui);
game.setGraphicsQuality(saveManager.data.settings.graphicsQuality, false);
game.onManualQualityChange = () => {
  pendingQualityApply = null;
  pendingQualityNotice = null;
};
document.body.classList.toggle('reduced-motion', Boolean(saveManager.data.settings.reducedMotion));
document.body.classList.toggle('large-text', Boolean(saveManager.data.settings.largeText));
document.body.classList.toggle('large-hud', saveManager.data.settings.hudSize === 'large');
document.body.classList.toggle('colorblind-mode', Boolean(saveManager.data.settings.colorblindMode));

const isTouchDevice = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
const tapPromptEl = document.getElementById('home-tap-prompt');
if (tapPromptEl && !isTouchDevice) {
  tapPromptEl.textContent = 'CLICCA PER GIOCARE';
}

const tutorial = new TutorialOverlay(ui.tutorialOverlay);

let toastTimer = null;
function showToast(msg) {
  if (
    varianti.avvisiCompatti &&
    (game.state === 'playing' || game.state === 'countdown' || game.state === 'dying')
  ) {
    game.accodaAvviso('Avviso', msg, 1, 'avviso');
    return;
  }
  if (!ui.toastBanner) return;
  ui.toastBanner.textContent = msg;
  ui.toastBanner.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toastBanner.classList.add('hidden'), 3200);
}

const GAME_MODES = [
  { id: 'standard', label: 'Normale' },
  { id: 'suddendeath', label: '1 Vita ×2' },
  { id: 'zen', label: 'Zen' },
];
let modeIndex = 0;
let selectedGameMode = 'standard';
let lastRunSummary = null;
let welcomeShownThisSession = false;
let missionsHighlightedOnce = false;

function syncModePill() {
  const m = GAME_MODES[modeIndex];
  selectedGameMode = m.id;
  game.gameMode = m.id;
  if (ui.homeModeLabel) ui.homeModeLabel.textContent = m.label;
  if (ui.homeBestLabel) {
    ui.homeBestLabel.textContent = `MIGLIORE ${game.getBestMeters()} m`;
  }
  game.updateRecordLine();
}

function cycleGameMode(dir) {
  modeIndex = (modeIndex + dir + GAME_MODES.length) % GAME_MODES.length;
  syncModePill();
  game.vibrate?.(10);
}

ui.modePrevBtn?.addEventListener('click', () => cycleGameMode(-1));
ui.modeNextBtn?.addEventListener('click', () => cycleGameMode(1));

// Swipe orizzontale sulla pillola modalità
let modeSwipeX = null;
ui.homeModePill?.addEventListener('pointerdown', (e) => {
  if (e.target.closest('button')) return;
  modeSwipeX = e.clientX;
});
ui.homeModePill?.addEventListener('pointerup', (e) => {
  if (modeSwipeX === null) return;
  const dx = e.clientX - modeSwipeX;
  modeSwipeX = null;
  if (Math.abs(dx) > 24) cycleGameMode(dx < 0 ? 1 : -1);
});

let cachedGetChestThumb = null;
function renderHomeChests() {
  const row = ui.homeChestsRow;
  if (!row) return;
  const ch = ensureChestState();
  row.innerHTML = ch.slots
    .map((slot, idx) => {
      if (!slot) {
        return `<div class="chest-slot empty" role="img" aria-label="Slot vuoto"><span>+</span></div>`;
      }
      const cfg = CHEST_TYPES[slot.type] || CHEST_TYPES.legno;
      const rar = RARITY_META[cfg.rarity] || RARITY_META.comune;
      const ready = isChestReady(slot);
      const pct = Math.min(100, Math.round((slot.unlockedMeters / cfg.meters) * 100));
      const thumb = cachedGetChestThumb ? cachedGetChestThumb(slot.type) : '';
      const media = thumb
        ? `<img class="chest-slot-img" src="${thumb}" alt="${cfg.shortName}" />`
        : `<span class="chest-slot-ico" style="color:${rar.color}">${icon('gift')}</span>`;
      const statusHtml = ready
        ? `<span class="chest-slot-ready">APRI!</span>`
        : slot.unlocking
          ? `<div class="chest-slot-bar"><div style="width:${pct}%;background:${rar.color}"></div></div><small>${slot.unlockedMeters}/${cfg.meters}m</small>`
          : `<small>${icon('lock')} ${cfg.meters}m</small>`;
      return `
        <button class="chest-slot ${ready ? 'ready' : ''} ${slot.unlocking ? 'unlocking' : ''}" data-slot="${idx}" style="border-color:${rar.color}55" type="button">
          ${media}
          <span class="chest-slot-name" style="color:${rar.color}">${cfg.shortName}</span>
          ${statusHtml}
        </button>
      `;
    })
    .join('');

  if (ch.queue.length > 0) {
    row.insertAdjacentHTML('beforeend', `<span class="chest-queue-pill">+${ch.queue.length}</span>`);
  }

  row.querySelectorAll('.chest-slot[data-slot]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.slot);
      const slot = ensureChestState().slots[idx];
      if (!slot) return;
      if (isChestReady(slot)) {
        openChestFlow(idx, false);
      } else {
        openModal('chest', idx);
      }
    });
  });

  if (!cachedGetChestThumb && ch.slots.some(Boolean)) {
    import('./ui/modals.js').then(({ getChestThumb }) => {
      cachedGetChestThumb = getChestThumb;
      renderHomeChests();
    });
  }
}

function syncMenuUI() {
  if (ui.menuCoinsPill) {
    ui.menuCoinsPill.innerHTML = `${icon('coin')} <span>${getCoins()}</span>`;
  }
  const unclaimed = hasUnclaimedMissions();
  const readyChest = hasAnyReadyChest();
  if (ui.missionsDot) {
    ui.missionsDot.classList.toggle('hidden', !(unclaimed || readyChest));
  }
  if (ui.homeBestLabel) {
    ui.homeBestLabel.textContent = `MIGLIORE ${game.getBestMeters()} m`;
  }
  renderHomeChests();

  // Popup di ritorno (una sola volta per sessione)
  if (ui.welcomePopup) {
    const today = getTodayKey(0);
    const gamesPlayed = saveManager.data.stats.gamesPlayed;
    if (!welcomeShownThisSession && gamesPlayed > 0 && saveManager.data.missions.lastDate === today && unclaimed) {
      welcomeShownThisSession = true;
      ui.welcomePopup.innerHTML = `${icon('gift')} <span>Hai premi pronti da ritirare!</span>`;
      ui.welcomePopup.classList.remove('hidden');
    } else if (!unclaimed) {
      ui.welcomePopup.classList.add('hidden');
    }
  }
}

ui.welcomePopup?.addEventListener('click', () => {
  ui.welcomePopup.classList.add('hidden');
  openModal('missions');
});

syncModePill();
syncMenuUI();

let chestOpenerInstance = null;
async function openChestFlow(slotIndex, useCoins = false) {
  const loot = openChestSlot(slotIndex, useCoins);
  if (!loot) return;
  traccia('baule_aperto', { tipo: loot.chestType });
  if (!chestOpenerInstance) {
    const { ChestOpener } = await import('./ui/chestOpener.js');
    chestOpenerInstance = new ChestOpener(game, () => {
      syncMenuUI();
      if (ui.finalOpenChestBtn && !ui.gameoverOverlay?.classList.contains('hidden')) {
        ui.finalOpenChestBtn.classList.add('hidden');
      }
    });
  }
  chestOpenerInstance.open(loot);
}

let modalsInstance = null;
async function openModal(tab, subTab = null) {
  if (!modalsInstance) {
    const { ModalManager } = await import('./ui/modals.js');
    modalsInstance = new ModalManager(
      game,
      () => {
        const today = getTodayKey(0);
        const seed = dateToSeed('daily_' + today);
        game.start('daily', seed);
      },
      () => {
        startPlay(true);
      },
      () => {
        syncMenuUI();
        syncModePill();
      },
      (slotIndex, useCoins) => {
        openChestFlow(slotIndex, useCoins);
      }
    );
  }
  modalsInstance.open(tab, subTab);
}

ui.navWardrobeBtn?.addEventListener('click', () => openModal('wardrobe'));
ui.navMissionsBtn?.addEventListener('click', () => {
  ui.navMissionsBtn.classList.remove('highlight');
  openModal('missions');
});
ui.navProgressBtn?.addEventListener('click', () => openModal('progress'));
ui.navShopBtn?.addEventListener('click', () => openModal('shop'));
ui.homeSettingsBtn?.addEventListener('click', () => openModal('settings'));

const urlSeedParam = new URLSearchParams(window.location.search).get('seed');
const urlSeed = urlSeedParam ? Number(urlSeedParam) : null;

function startPlay(forceTutorial = false) {
  game.vibrate?.(10);
  game.start(selectedGameMode, Number.isFinite(urlSeed) && urlSeed > 0 ? urlSeed : null);
  tutorial.maybeStart(forceTutorial);
}

ui.startBtn?.addEventListener('click', () => {
  startPlay(false);
});
ui.homeTapZone?.addEventListener('click', () => startPlay(false));
ui.homeTapZone?.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' || e.code === 'Space') {
    e.preventDefault();
    startPlay(false);
  }
});

ui.retryBtn?.addEventListener('click', () => {
  if (performance.now() - game.gameOverTimestamp < 600) return;
  traccia('riprova', {
    da: 'scheda',
    msDallaMorte: Math.max(0, Math.round(performance.now() - (game.gameOverTimestamp || performance.now()))),
  });
  if (lastRunSummary?.gameMode === 'daily' || game.gameMode === 'daily') {
    const today = getTodayKey(0);
    const seed = dateToSeed('daily_' + today);
    game.start('daily', seed);
    tutorial.maybeStart(false);
    return;
  }
  startPlay(false);
});

ui.gameoverHomeBtn?.addEventListener('click', () => {
  game.goToHome();
});

function riprovaRapida() {
  if (game.state !== 'gameover') return;
  if (performance.now() - (game.rapidaShownAt || 0) < 250) return;
  traccia('riprova', {
    da: 'rapida',
    msDallaMorte: Math.max(0, Math.round(performance.now() - (game.gameOverTimestamp || performance.now()))),
  });
  startPlay(false);
}

ui.rapidaHomeBtn?.addEventListener('pointerdown', (e) => {
  e.stopPropagation();
});
ui.rapidaHomeBtn?.addEventListener('click', (e) => {
  e.stopPropagation();
  game.goToHome();
});
ui.rapidaOverlay?.addEventListener('pointerdown', (e) => {
  if (e.target.closest('#rapida-home-btn')) return;
  e.preventDefault();
  riprovaRapida();
});
ui.rapidaRetryBtn?.addEventListener('keydown', (e) => {
  if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyR') {
    e.preventDefault();
    riprovaRapida();
  }
});

ui.gameoverDetailsToggle?.addEventListener('click', () => {
  const body = ui.gameoverDetailsBody;
  if (!body) return;
  const hidden = body.classList.toggle('hidden');
  ui.gameoverDetailsToggle.textContent = hidden ? 'Dettagli ▾' : 'Dettagli ▴';
  ui.gameoverDetailsToggle.setAttribute('aria-expanded', String(!hidden));
});

ui.shareBtn?.addEventListener('click', async () => {
  if (!lastRunSummary) return;
  const { shareRunResult } = await import('./ui/share.js');
  const biome = BIOMES.find((b) => b.id === lastRunSummary.biomeId)?.name || 'Torre';
  const skin = SKINS.find((s) => s.id === saveManager.data.collection.equippedSkin)?.name || 'Scalatore';
  const esito = await shareRunResult({
    meters: lastRunSummary.meters,
    score: lastRunSummary.score,
    biomeName: biome,
    skinName: skin,
    isDaily: lastRunSummary.gameMode === 'daily',
    seed: lastRunSummary.gameMode === 'daily' ? dateToSeed('daily_' + getTodayKey(0)) : null,
  });
  if (esito) traccia('condivisione', { esito });
});

ui.pauseBtn?.addEventListener('click', () => {
  game.pause();
});
ui.resumeBtn?.addEventListener('click', () => {
  game.resume();
});
ui.pauseRestartBtn?.addEventListener('click', () => {
  game.finalizeAbandonedRun();
  startPlay(false);
});
ui.pauseHomeBtn?.addEventListener('click', () => {
  game.goToHome();
});
ui.pauseMuteBtn?.addEventListener('click', () => {
  toggleMute();
});
ui.pauseSettingsBtn?.addEventListener('click', () => {
  openModal('settings');
});

if (import.meta.env.DEV) {
  ui.debugZoneBtn?.addEventListener('click', () => {
    game.cycleDebugBiome();
  });
} else {
  ui.debugZoneBtn?.remove();
}

ui.checkpointPayBtn?.addEventListener('click', () => {
  game.acceptCheckpointContinue();
});
ui.checkpointSkipBtn?.addEventListener('click', () => {
  game.declineCheckpointContinue();
});

window.addEventListener('keydown', (e) => {
  if (e.repeat || e.code !== 'KeyR') return;
  if (game.state === 'gameover' && ui.rapidaOverlay && !ui.rapidaOverlay.classList.contains('hidden')) {
    e.preventDefault();
    riprovaRapida();
  }
});
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || e.repeat) return;
  const modalOverlay = document.getElementById('modal-overlay');
  if (modalsInstance && modalOverlay && !modalOverlay.classList.contains('hidden')) {
    e.preventDefault();
    modalsInstance.close();
    return;
  }
  if (chestOpenerInstance?.active) {
    e.preventDefault();
    if (chestOpenerInstance.phase === 'summary') {
      chestOpenerInstance.close();
    } else {
      chestOpenerInstance.jumpToSummary();
    }
    return;
  }
  if (game.state === 'gameover' && ui.rapidaOverlay && !ui.rapidaOverlay.classList.contains('hidden')) {
    e.preventDefault();
    game.goToHome();
    return;
  }
  if (game.state === 'playing') {
    e.preventDefault();
    game.pause();
  } else if (game.state === 'paused') {
    e.preventDefault();
    game.resume();
  }
});

// Invito "Aggiungi alla Home" dopo la 3a partita
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

ui.a2hsInstallBtn?.addEventListener('click', () => {
  ui.a2hsCard?.classList.add('hidden');
  saveManager.data.settings.a2hsDismissed = true;
  saveManager.save();
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt().catch(() => {});
    deferredInstallPrompt = null;
  }
});

ui.a2hsDismissBtn?.addEventListener('click', () => {
  ui.a2hsCard?.classList.add('hidden');
  saveManager.data.settings.a2hsDismissed = true;
  saveManager.save();
});

game.onReturnHome = () => {
  syncMenuUI();
  syncModePill();
  if (!missionsHighlightedOnce && saveManager.data.stats.gamesPlayed >= 1) {
    missionsHighlightedOnce = true;
    ui.navMissionsBtn?.classList.add('highlight');
  }
  if (
    deferredInstallPrompt &&
    saveManager.data.stats.gamesPlayed >= 3 &&
    !saveManager.data.settings.a2hsDismissed
  ) {
    ui.a2hsCard?.classList.remove('hidden');
  }
};

game.onShowToast = showToast;
game.onTowerChestCollected = (_type, shortName) => {
  showToast(`Baule ${shortName} trovato!`, 1500);
};

game.onRunFinished = (summary) => {
  lastRunSummary = summary;
  if (!summary.isDebugRun && (summary.gameSpeed || 1) >= 1) {
    import('./ui/leaderboard.js').then(({ recordLocalLeaderboardEntry }) => {
      recordLocalLeaderboardEntry({
        mode: summary.mode,
        meters: summary.meters,
        score: summary.score,
      });
    });
  }

  if (summary.gameMode === 'daily') {
    const dc = saveManager.data.dailyChallenge;
    if (!dc.officialPlayed && (!summary.abandoned || (summary.runElapsed || 0) >= 5)) {
      dc.officialPlayed = true;
      if (!summary.abandoned) {
        if (summary.meters > dc.bestMetersToday) dc.bestMetersToday = summary.meters;
        if (summary.score > dc.bestScoreToday) dc.bestScoreToday = summary.score;
      }
      saveManager.save();
    }
  }

  if (pendingQualityApply) {
    game.setGraphicsQuality(pendingQualityApply, false);
    pendingQualityApply = null;
  }

  if (summary.abandoned) return;

  // Progresso baule in sblocco a fine partita
  if (ui.finalChestBox) {
    const cp = summary.chestProgress;
    if (cp) {
      const cfg = CHEST_TYPES[cp.type] || CHEST_TYPES.legno;
      ui.finalChestBox.classList.remove('hidden');
      ui.finalChestName.textContent = cp.justCompleted ? `${cfg.name} — Baule pronto!` : cfg.name;
      ui.finalChestMeters.textContent = `${cp.newMeters}/${cp.targetMeters} m`;
      const prevPct = Math.min(100, Math.round((cp.prevMeters / cp.targetMeters) * 100));
      const newPct = Math.min(100, Math.round((cp.newMeters / cp.targetMeters) * 100));
      ui.finalChestFill.style.width = `${prevPct}%`;
      requestAnimationFrame(() => {
        ui.finalChestFill.style.width = `${newPct}%`;
      });
      if (cp.justCompleted && ui.finalOpenChestBtn) {
        ui.finalOpenChestBtn.classList.remove('hidden');
        ui.finalOpenChestBtn.onclick = () => openChestFlow(cp.slotIndex, false);
      } else {
        ui.finalOpenChestBtn?.classList.add('hidden');
      }
    } else {
      ui.finalChestBox.classList.add('hidden');
      ui.finalOpenChestBtn?.classList.add('hidden');
    }
  }

  const awarded = summary.awardedChests || [];
  const { completedMissions, unlockedAchievements } = summary.progressRes || {};
  if (awarded.length > 0) {
    const first = awarded[0];
    if (first.status === 'converted') {
      showToast(`Slot pieni: baule convertito in ${first.coins} monete`);
    } else {
      showToast(`${first.name} ottenuto!`);
    }
  } else if (unlockedAchievements && unlockedAchievements.length > 0) {
    const a = unlockedAchievements[0];
    showToast(a.chestRes ? `Traguardo ${a.title}: Baule d'Oro!` : `Traguardo ${a.title} (+${a.reward})`);
  } else if (completedMissions && completedMissions.length > 0) {
    showToast(`Missione completata: ${completedMissions[0].title}`);
  } else if (pendingQualityNotice) {
    showToast(pendingQualityNotice);
    pendingQualityNotice = null;
  } else if (pendingQualityUpgrade) {
    pendingQualityUpgrade = false;
    upgradeProposedThisSession = true;
    showToast('Il dispositivo regge 60 FPS: puoi alzare la qualità nelle Impostazioni');
  }

  downgradedThisRun = false;
  lowFpsTimer = 0;
  highFpsTimer = 0;
  syncMenuUI();
};

// Primo avvio (C8): logo <= 1.5s -> direttamente in partita con tutorial
const isFirstRun = !saveManager.data.settings.tutorialDone && saveManager.data.stats.gamesPlayed === 0;

// Telemetria: evento apertura, errori (max 5/sessione) e invio su pagina nascosta
{
  const ap = aggiornaStatoAperture();
  const s = saveManager.data.settings;
  const w = window.innerWidth || 375;
  const fasciaSchermo = w < 360 ? '<360' : w <= 413 ? '360-413' : w <= 767 ? '414-767' : '>=768';
  traccia('apertura', {
    primaApertura: ap.primaApertura,
    giorniDallaPrimaApertura: ap.giorniDallaPrimaApertura,
    primaAperturaDelGiorno: ap.primaAperturaDelGiorno,
    qualita: s.graphicsQuality || 'medium',
    touch: 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0,
    pwa: Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone),
    lingua: (navigator.language || 'it').slice(0, 2).toLowerCase(),
    larghezzaSchermo: fasciaSchermo,
    riduciMovimento: Boolean(s.reducedMotion),
    riduciLampeggi: Boolean(s.reducedFlashes),
    testoGrande: Boolean(s.largeText),
    hudGrande: s.hudSize === 'large',
    aiutoSalto: Boolean(s.jumpAssist),
    daltonismo: Boolean(s.colorblindMode),
    segnaliVisiviSuoni: Boolean(s.visualSoundCues),
    gameSpeed: s.gameSpeed || 1,
  });
}

let erroriTracciati = 0;
function estraiOrigineErrore(err, filename, lineno) {
  if (filename) {
    const file = String(filename).split('/').pop().split('?')[0];
    return `${file}:${lineno || 0}`.slice(0, 80);
  }
  const stack = err?.stack;
  if (typeof stack === 'string') {
    const m = stack.match(/([^/\s()]+\.js[^:\s)]*):(\d+)/);
    if (m) return `${m[1]}:${m[2]}`.slice(0, 80);
  }
  return 'sconosciuta';
}
window.addEventListener('error', (e) => {
  if (erroriTracciati >= 5) return;
  erroriTracciati += 1;
  traccia('errore', {
    messaggio: String(e.message || e.error?.message || 'Errore').slice(0, 200),
    origine: estraiOrigineErrore(e.error, e.filename, e.lineno),
  });
});
window.addEventListener('unhandledrejection', (e) => {
  if (erroriTracciati >= 5) return;
  erroriTracciati += 1;
  const r = e.reason;
  traccia('errore', {
    messaggio: String(r?.message || r || 'Promise rifiutata').slice(0, 200),
    origine: estraiOrigineErrore(r, '', 0),
  });
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) svuota();
});

if (ui.loadingBarFill) ui.loadingBarFill.style.width = '55%';
await game.precompileShaders();
if (ui.loadingBarFill) ui.loadingBarFill.style.width = '100%';
setTimeout(() => {
  ui.loadingScreen?.classList.add('hidden');
  if (isFirstRun) {
    startPlay(true);
  } else {
    ui.homeScreen?.classList.remove('hidden');
  }
}, 200);

// Debug panel (?debug=1) + contatore pubblico leggero (?fps=1) + monitor qualità automatica + tutorial tick
let debugPanel = null;
if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('debug') === '1') {
  import('./ui/debugPanel.js').then(({ initDebugPanel }) => {
    debugPanel = initDebugPanel(game);
  });
}

let fpsCounterTick = null;
if (new URLSearchParams(window.location.search).get('fps') === '1') {
  const fpsEl = document.createElement('div');
  fpsEl.style.cssText =
    'position:absolute;top:calc(8px + env(safe-area-inset-top, 0px));left:8px;z-index:90;pointer-events:none;background:rgba(15,23,42,0.75);color:#e2e8f0;font:700 11px/1.3 monospace;padding:4px 7px;border-radius:6px;';
  fpsEl.textContent = 'FPS -- | 1% -- | >50ms: 0';
  ui.gameShell?.appendChild(fpsEl);
  const samples = [];
  let lastNow = performance.now();
  let lastPrint = lastNow;
  fpsCounterTick = (now) => {
    const dtMs = Math.max(0.1, now - lastNow);
    lastNow = now;
    samples.push({ t: now, dtMs });
    while (samples.length > 0 && now - samples[0].t > 10000) {
      samples.shift();
    }
    if (now - lastPrint >= 500 && samples.length > 0) {
      lastPrint = now;
      let sum = 0;
      let over50 = 0;
      const dts = new Array(samples.length);
      for (let i = 0; i < samples.length; i++) {
        const d = samples[i].dtMs;
        sum += d;
        if (d > 50) over50++;
        dts[i] = d;
      }
      dts.sort((a, b) => b - a);
      const avgFps = Math.round(1000 / (sum / samples.length));
      const p1Idx = Math.max(0, Math.floor(dts.length * 0.01));
      const p1Fps = Math.round(1000 / dts[p1Idx]);
      fpsEl.textContent = `FPS ${avgFps} | 1% ${p1Fps} | >50ms: ${over50}`;
    }
  };
}

let lowFpsTimer = 0;
let highFpsTimer = 0;
let fpsFrames = 0;
let fpsClock = performance.now();
let downgradedThisRun = false;
let pendingQualityApply = null;
let pendingQualityNotice = null;
let pendingQualityUpgrade = false;
let upgradeProposedThisSession = false;
const tutorialTickState = {
  moved: false,
  s: 0,
  landings: 0,
  vy: 0,
  nearCorner: false,
};

game.onFrameTick = (now, dt) => {
  debugPanel?.tick(now);
  fpsCounterTick?.(now);

  if (game.state === 'playing' && !document.hidden) {
    tutorialTickState.moved = Math.abs(game.player.vs) > 0.5;
    tutorialTickState.s = game.player.s;
    tutorialTickState.landings = game.totalLandings;
    tutorialTickState.vy = game.player.vy;
    tutorialTickState.nearCorner = game.isNearCorner(game.player.s);
    tutorial.update(dt, tutorialTickState);
    game.tutorialActive = tutorial.active;

    // Ignora i primi 8 secondi di partita
    if (game.runElapsed < 8) {
      fpsFrames = 0;
      fpsClock = now;
      lowFpsTimer = 0;
      highFpsTimer = 0;
      return;
    }

    fpsFrames += 1;
    if (now - fpsClock >= 1000) {
      const fps = (fpsFrames * 1000) / (now - fpsClock);
      fpsFrames = 0;
      fpsClock = now;
      const q = saveManager.data.settings.graphicsQuality;

      if (fps < 50 && !downgradedThisRun && q !== 'low') {
        lowFpsTimer += 1;
        highFpsTimer = 0;
        if (lowFpsTimer >= 4) {
          const nextQ = q === 'high' ? 'medium' : 'low';
          downgradedThisRun = true;
          lowFpsTimer = 0;
          pendingQualityApply = nextQ;
          pendingQualityNotice = `Qualità portata a ${nextQ === 'medium' ? 'Media' : 'Bassa'} per fluidità`;
        }
      } else {
        lowFpsTimer = 0;
        if (
          game.runElapsed >= 60 &&
          fps >= 58 &&
          q !== 'high' &&
          !upgradeProposedThisSession &&
          !pendingQualityUpgrade
        ) {
          highFpsTimer += 1;
          if (highFpsTimer >= 5) {
            pendingQualityUpgrade = true;
          }
        } else {
          highFpsTimer = 0;
        }
      }
    }
  } else {
    fpsFrames = 0;
    fpsClock = now;
    lowFpsTimer = 0;
    highFpsTimer = 0;
  }
};

// Registrazione Service Worker PWA (solo in produzione; in dev rimuove eventuali SW precedenti)
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  } else {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => r.unregister());
    });
  }
}
