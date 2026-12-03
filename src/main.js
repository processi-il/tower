import { Game } from './game/Game.js';
import { sound } from './game/audio.js';
import { saveManager } from './game/save.js';
import { getCoins } from './game/economy.js';
import { ensureDailyState, hasUnclaimedMissions, getTodayKey, dateToSeed } from './game/missions.js';
import { SKINS } from './game/skins.js';
import { BIOMES } from './game/biomes.js';
import { ModalManager } from './ui/modals.js';
import { TutorialOverlay } from './ui/tutorial.js';
import { initDebugPanel } from './ui/debugPanel.js';
import { shareRunResult } from './ui/share.js';
import { recordLocalLeaderboardEntry } from './ui/leaderboard.js';

const canvas = document.getElementById('game-canvas');
const ui = {
  gameShell: document.getElementById('game-shell'),
  speedLines: document.getElementById('speed-lines'),
  hud: document.getElementById('hud'),
  heightValue: document.getElementById('height-value'),
  bestValue: document.getElementById('best-value'),
  livesValue: document.getElementById('lives-value'),
  coinsHudValue: document.getElementById('coins-hud-value'),
  comboPill: document.getElementById('combo-pill'),
  comboValue: document.getElementById('combo-value'),
  zoneBadge: document.getElementById('zone-badge'),
  debugZoneBtn: document.getElementById('debug-zone-btn'),
  tutorialHelpBtn: document.getElementById('tutorial-help-btn'),
  muteBtn: document.getElementById('mute-btn'),
  pauseBtn: document.getElementById('pause-btn'),
  zoneBanner: document.getElementById('zone-banner'),
  zoneBannerTitle: document.getElementById('zone-banner-title'),
  zoneBannerHint: document.getElementById('zone-banner-hint'),
  windBadge: document.getElementById('wind-badge'),
  hazardEdgeBadge: document.getElementById('hazard-edge-badge'),
  restBadge: document.getElementById('rest-badge'),
  restBarFill: document.getElementById('rest-bar-fill'),
  powerupBadge: document.getElementById('powerup-badge'),
  countdownBadge: document.getElementById('countdown-badge'),
  thumbIndicator: document.getElementById('thumb-indicator'),
  thumbArrow: document.getElementById('thumb-arrow'),
  overlay: document.getElementById('overlay'),
  overlayTitle: document.getElementById('overlay-title'),
  overlayDesc: document.getElementById('overlay-desc'),
  menuCoinsPill: document.getElementById('menu-coins-pill'),
  welcomeBackBanner: document.getElementById('welcome-back-banner'),
  modeOneThumbBtn: document.getElementById('mode-onethumb-btn'),
  modeClassicBtn: document.getElementById('mode-classic-btn'),
  gameoverStats: document.getElementById('gameover-stats'),
  finalScore: document.getElementById('final-score'),
  finalRecordGap: document.getElementById('final-record-gap'),
  finalHeight: document.getElementById('final-height'),
  finalBest: document.getElementById('final-best'),
  finalCoins: document.getElementById('final-coins'),
  finalCombo: document.getElementById('final-combo'),
  finalMode: document.getElementById('final-mode'),
  startBtn: document.getElementById('start-btn'),
  shareBtn: document.getElementById('share-btn'),
  navWardrobeBtn: document.getElementById('nav-wardrobe-btn'),
  navMissionsBtn: document.getElementById('nav-missions-btn'),
  navProgressBtn: document.getElementById('nav-progress-btn'),
  navSettingsBtn: document.getElementById('nav-settings-btn'),
  missionsDot: document.getElementById('missions-dot'),
  controlsHint: document.getElementById('controls-hint'),
  controlsHintText: document.getElementById('controls-hint-text'),
  checkpointOverlay: document.getElementById('checkpoint-overlay'),
  checkpointTitle: document.getElementById('checkpoint-title'),
  checkpointCountdown: document.getElementById('checkpoint-countdown'),
  checkpointPayBtn: document.getElementById('checkpoint-pay-btn'),
  checkpointAdBtn: document.getElementById('checkpoint-ad-btn'),
  checkpointSkipBtn: document.getElementById('checkpoint-skip-btn'),
  pauseOverlay: document.getElementById('pause-overlay'),
  resumeBtn: document.getElementById('resume-btn'),
  pauseRestartBtn: document.getElementById('pause-restart-btn'),
  pauseMuteBtn: document.getElementById('pause-mute-btn'),
  pauseModeBtn: document.getElementById('pause-mode-btn'),
  pauseSensBtn: document.getElementById('pause-sens-btn'),
  pauseCornerBtn: document.getElementById('pause-corner-btn'),
  touchControls: document.getElementById('touch-controls'),
  btnLeft: document.getElementById('btn-left'),
  btnRight: document.getElementById('btn-right'),
  btnJump: document.getElementById('btn-jump'),
  tutorialOverlay: document.getElementById('tutorial-overlay'),
  tutorialSkipBtn: document.getElementById('tutorial-skip-btn'),
  toastBanner: document.getElementById('toast-banner'),
};

function syncMuteUI() {
  ui.muteBtn.textContent = sound.muted ? '🔇' : '🔊';
  if (ui.pauseMuteBtn) {
    ui.pauseMuteBtn.textContent = sound.muted ? '🔇 AUDIO: OFF' : '🔊 AUDIO: ON';
  }
}

function toggleMute() {
  sound.setMuted(!sound.muted);
  saveManager.data.settings.muted = sound.muted;
  saveManager.save();
  syncMuteUI();
}

sound.setVolumes(saveManager.data.settings.sfxVolume, saveManager.data.settings.musicVolume);
sound.setMuted(saveManager.data.settings.muted);
syncMuteUI();

ensureDailyState();
const game = new Game(canvas, ui);
game.setGraphicsQuality(saveManager.data.settings.graphicsQuality);
ui.touchControls?.classList.toggle('left-handed', Boolean(saveManager.data.settings.leftHanded));

const tutorial = new TutorialOverlay(ui.tutorialOverlay);
ui.tutorialSkipBtn?.addEventListener('click', () => tutorial.skip());
ui.tutorialHelpBtn?.addEventListener('click', () => {
  ui.tutorialHelpBtn.blur();
  tutorial.maybeStart(game.controlMode, true);
});

let toastTimer = null;
function showToast(msg) {
  if (!ui.toastBanner) return;
  ui.toastBanner.textContent = msg;
  ui.toastBanner.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toastBanner.classList.add('hidden'), 3200);
}

let selectedGameMode = 'standard';
let lastRunSummary = null;

function syncMenuUI() {
  if (ui.menuCoinsPill) ui.menuCoinsPill.textContent = `🪙 ${getCoins()}`;
  if (ui.missionsDot) ui.missionsDot.classList.toggle('hidden', !hasUnclaimedMissions());
  if (ui.welcomeBackBanner) {
    const today = getTodayKey(0);
    const ready = hasUnclaimedMissions();
    const gamesPlayed = saveManager.data.stats.gamesPlayed;
    if (gamesPlayed > 0 && saveManager.data.missions.lastDate === today && ready) {
      ui.welcomeBackBanner.textContent = 'Bentornato! Hai premi o missioni pronte da ritirare.';
      ui.welcomeBackBanner.classList.remove('hidden');
    } else {
      ui.welcomeBackBanner.classList.add('hidden');
    }
  }
}

function syncModeAndSettingsUI() {
  const isOneThumb = game.controlMode === 'onethumb';
  ui.modeOneThumbBtn.classList.toggle('selected', isOneThumb);
  ui.modeClassicBtn.classList.toggle('selected', !isOneThumb);

  if (ui.controlsHintText) {
    ui.controlsHintText.textContent = isOneThumb
      ? 'Trascina il dito a destra e sinistra per muoverti'
      : 'Usa ◀ ▶ e SALTA (o Frecce / A-D + Spazio)';
  }
  const handEl = ui.controlsHint?.querySelector('.hand-anim');
  if (handEl) handEl.classList.toggle('hidden', !isOneThumb);

  if (ui.pauseModeBtn) {
    ui.pauseModeBtn.textContent = `🎮 MODALITÀ: ${isOneThumb ? 'UN POLLICE' : 'CLASSICO'}`;
  }
  if (ui.pauseSensBtn) {
    const sensLabel =
      game.dragSensitivity === 'low' ? 'BASSA' : game.dragSensitivity === 'high' ? 'ALTA' : 'MEDIA';
    ui.pauseSensBtn.textContent = `👆 SENSIBILITÀ: ${sensLabel}`;
    ui.pauseSensBtn.classList.toggle('hidden', !isOneThumb);
  }
  if (ui.pauseCornerBtn) {
    const cornerLabel =
      game.cornerKickMode === 'second_finger'
        ? 'SECONDO DITO'
        : game.cornerKickMode === 'off'
          ? 'SPENTO'
          : 'AUTO';
    ui.pauseCornerBtn.textContent = `⚡ SPIGOLO: ${cornerLabel}`;
    ui.pauseCornerBtn.classList.toggle('hidden', !isOneThumb);
  }
}

syncModeAndSettingsUI();
syncMenuUI();

const modals = new ModalManager(
  game,
  () => {
    const today = getTodayKey(0);
    const seed = dateToSeed('daily_' + today);
    game.start('daily', seed);
  },
  () => tutorial.maybeStart(game.controlMode, true),
  () => {
    syncMenuUI();
    syncModeAndSettingsUI();
  }
);

document.querySelectorAll('.gm-pill').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectedGameMode = btn.dataset.gm;
    document.querySelectorAll('.gm-pill').forEach((b) => b.classList.toggle('selected', b === btn));
  });
});

ui.navWardrobeBtn?.addEventListener('click', () => modals.open('wardrobe'));
ui.navMissionsBtn?.addEventListener('click', () => modals.open('missions'));
ui.navProgressBtn?.addEventListener('click', () => modals.open('progress'));
ui.navSettingsBtn?.addEventListener('click', () => modals.open('settings'));

ui.modeOneThumbBtn.addEventListener('click', () => {
  ui.modeOneThumbBtn.blur();
  game.setControlMode('onethumb');
  syncModeAndSettingsUI();
});

ui.modeClassicBtn.addEventListener('click', () => {
  ui.modeClassicBtn.blur();
  game.setControlMode('classic');
  syncModeAndSettingsUI();
});

ui.pauseModeBtn.addEventListener('click', () => {
  ui.pauseModeBtn.blur();
  game.setControlMode(game.controlMode === 'onethumb' ? 'classic' : 'onethumb');
  syncModeAndSettingsUI();
});

ui.pauseSensBtn.addEventListener('click', () => {
  ui.pauseSensBtn.blur();
  const order = ['low', 'medium', 'high'];
  const next = order[(order.indexOf(game.dragSensitivity) + 1) % order.length];
  game.setDragSensitivity(next);
  syncModeAndSettingsUI();
});

ui.pauseCornerBtn.addEventListener('click', () => {
  ui.pauseCornerBtn.blur();
  const order = ['auto', 'second_finger', 'off'];
  const next = order[(order.indexOf(game.cornerKickMode) + 1) % order.length];
  game.setCornerKickMode(next);
  syncModeAndSettingsUI();
});

const urlSeedParam = new URLSearchParams(window.location.search).get('seed');
const urlSeed = urlSeedParam ? Number(urlSeedParam) : null;

ui.startBtn.addEventListener('click', () => {
  ui.startBtn.blur();
  game.start(selectedGameMode, Number.isFinite(urlSeed) && urlSeed > 0 ? urlSeed : null);
  tutorial.maybeStart(game.controlMode);
});

ui.shareBtn?.addEventListener('click', () => {
  if (!lastRunSummary) return;
  const biome = BIOMES.find((b) => b.id === lastRunSummary.biomeId)?.name || 'Torre';
  const skin = SKINS.find((s) => s.id === saveManager.data.collection.equippedSkin)?.name || 'Scalatore';
  shareRunResult({
    meters: lastRunSummary.meters,
    score: lastRunSummary.score,
    biomeName: biome,
    skinName: skin,
    isDaily: lastRunSummary.gameMode === 'daily',
    seed: lastRunSummary.gameMode === 'daily' ? dateToSeed('daily_' + getTodayKey(0)) : null,
  });
});

ui.pauseBtn.addEventListener('click', () => {
  ui.pauseBtn.blur();
  game.pause();
});

ui.resumeBtn.addEventListener('click', () => {
  ui.resumeBtn.blur();
  game.resume();
});

ui.pauseRestartBtn.addEventListener('click', () => {
  ui.pauseRestartBtn.blur();
  game.start(selectedGameMode);
});

ui.pauseMuteBtn.addEventListener('click', () => {
  ui.pauseMuteBtn.blur();
  toggleMute();
});

ui.muteBtn.addEventListener('click', () => {
  ui.muteBtn.blur();
  toggleMute();
});

ui.debugZoneBtn.addEventListener('click', () => {
  ui.debugZoneBtn.blur();
  game.cycleDebugBiome();
});

ui.checkpointPayBtn?.addEventListener('click', () => {
  ui.checkpointPayBtn.blur();
  game.acceptCheckpointContinue();
});

ui.checkpointSkipBtn?.addEventListener('click', () => {
  ui.checkpointSkipBtn.blur();
  game.declineCheckpointContinue();
});

// Fine partita: salva classifica locale, sfida giornaliera, toast e invito PWA
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
});

game.onRunFinished = (summary) => {
  lastRunSummary = summary;
  if (ui.shareBtn) ui.shareBtn.classList.remove('hidden');

  recordLocalLeaderboardEntry({
    mode: summary.mode,
    meters: summary.meters,
    score: summary.score,
  });

  if (summary.gameMode === 'daily') {
    const dc = saveManager.data.dailyChallenge;
    dc.officialPlayed = true;
    if (summary.meters > dc.bestMetersToday) dc.bestMetersToday = summary.meters;
    if (summary.score > dc.bestScoreToday) dc.bestScoreToday = summary.score;
    saveManager.save();
  }

  const { completedMissions, unlockedAchievements } = summary.progressRes || {};
  if (unlockedAchievements && unlockedAchievements.length > 0) {
    const a = unlockedAchievements[0];
    showToast(`🏆 ${a.title} (+${a.reward} 🪙)`);
  } else if (completedMissions && completedMissions.length > 0) {
    showToast(`🎯 Missione completata: ${completedMissions[0].title}`);
  }

  // Invito installazione PWA dopo la 3a partita (una sola volta)
  if (
    deferredInstallPrompt &&
    saveManager.data.stats.gamesPlayed >= 3 &&
    !saveManager.data.settings.a2hsDismissed
  ) {
    saveManager.data.settings.a2hsDismissed = true;
    saveManager.save();
    deferredInstallPrompt.prompt().catch(() => {});
    deferredInstallPrompt = null;
  }

  syncMenuUI();
};

// Debug panel (?debug=1) + monitor qualità automatica (< 45 FPS per 3s -> abbassa qualità) + tutorial tick
const debugPanel = initDebugPanel(game);
let lowFpsTimer = 0;
let fpsFrames = 0;
let fpsClock = performance.now();

game.onFrameTick = (now, dt) => {
  debugPanel?.tick(now);

  if (game.state === 'playing') {
    tutorial.update(dt, {
      moved: Math.abs(game.player.vs) > 0.5,
      jumped: !game.player.grounded && game.player.vy > 4,
      nearCorner: game.isNearCorner(game.player.s),
      controlMode: game.controlMode,
    });

    fpsFrames += 1;
    if (now - fpsClock >= 1000) {
      const fps = (fpsFrames * 1000) / (now - fpsClock);
      fpsFrames = 0;
      fpsClock = now;
      if (fps < 45 && !saveManager.data.settings.autoDowngraded && saveManager.data.settings.graphicsQuality !== 'low') {
        lowFpsTimer += 1;
        if (lowFpsTimer >= 3) {
          saveManager.data.settings.autoDowngraded = true;
          game.setGraphicsQuality('low');
          showToast('⚡ Qualità grafica adattata per fluidità');
        }
      } else {
        lowFpsTimer = 0;
      }
    }
  }
};

// Registrazione Service Worker PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
