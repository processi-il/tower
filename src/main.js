import { Game } from './game/Game.js';
import { sound } from './game/audio.js';
import { saveManager } from './game/save.js';
import { getCoins, UPGRADE_DEFS, getUpgradeCost } from './game/economy.js';
import { ensureDailyState, hasUnclaimedMissions, getTodayKey, dateToSeed } from './game/missions.js';
import * as missioni from './game/missions.js';
import {
  CHEST_TYPES,
  RARITY_META,
  ensureChestState,
  isChestReady,
  openChestSlot,
  HEIGHT_MILESTONES,
} from './game/chests.js';
import { SKINS, TRAILS, LANDINGS } from './game/skins.js';
import { BIOMES } from './game/biomes.js';
import { TutorialOverlay } from './ui/tutorial.js';
import { icon } from './ui/icons.js';
import { adattaTesti } from './ui/adattaTesto.js';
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
  homeBestMode: document.getElementById('home-best-mode'),
  homeStreakBtn: document.getElementById('home-streak-btn'),
  homeStreakNum: document.getElementById('home-streak-num'),
  homeStreakLabel: document.getElementById('home-streak-label'),
  homeDailyBtn: document.getElementById('home-daily-btn'),
  homeDailyRibbon: document.getElementById('home-daily-ribbon'),
  homeGoalTitle: document.getElementById('home-goal-title'),
  homeGoalSub: document.getElementById('home-goal-sub'),
  homeGoalBar: document.getElementById('home-goal-bar'),
  homeGoalFill: document.getElementById('home-goal-fill'),
  homeModeHint: document.getElementById('home-mode-hint'),
  homeNextGoal: document.getElementById('home-next-goal'),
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
  finalRecordCard: document.getElementById('final-record-card'),
  finalRecordFill: document.getElementById('final-record-fill'),
  pauseSub: document.getElementById('pause-sub'),
  pauseMissione: document.getElementById('pause-missione'),
  pauseMissioneTitolo: document.getElementById('pause-missione-titolo'),
  pauseMissioneStato: document.getElementById('pause-missione-stato'),
  pauseMissioneFill: document.getElementById('pause-missione-fill'),
  checkpointRingFill: document.getElementById('checkpoint-ring-fill'),
  finalCoinsRow: document.getElementById('final-coins-row'),
  finalMissionsSummary: document.getElementById('final-missions-summary'),
  finalChestBox: document.getElementById('final-chest-box'),
  finalChestName: document.getElementById('final-chest-name'),
  finalChestMeters: document.getElementById('final-chest-meters'),
  finalChestFill: document.getElementById('final-chest-fill'),
  finalOpenChestBtn: document.getElementById('final-open-chest-btn'),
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
  if (ui.gameoverHomeBtn) ui.gameoverHomeBtn.innerHTML = icon('home');
if (ui.rapidaHomeBtn) ui.rapidaHomeBtn.innerHTML = icon('home');
  if (ui.shareBtn) ui.shareBtn.innerHTML = icon('share');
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

// Formatta un numero con i separatori italiani (es. 1.250)
const fmt = (n) => Number(n || 0).toLocaleString('it-IT');

let game = null;

// Coda degli avvisi: un messaggio alla volta, stessa durata, massimo 4 in attesa
const MAX_TOAST_IN_CODA = 4;
const DURATA_TOAST_MS = 2800;
const codaToast = [];
let toastAttivo = false;

function mostraProssimoToast() {
  const msg = codaToast.shift();
  if (msg === undefined || !ui.toastBanner) {
    toastAttivo = false;
    return;
  }
  toastAttivo = true;
  ui.toastBanner.textContent = msg;
  ui.toastBanner.classList.remove('hidden');
  setTimeout(() => {
    ui.toastBanner.classList.add('hidden');
    // piccola pausa per far percepire il cambio di messaggio
    setTimeout(mostraProssimoToast, 150);
  }, DURATA_TOAST_MS);
}

function showToast(msg) {
  if (
    game &&
    varianti.avvisiCompatti &&
    (game.state === 'playing' || game.state === 'countdown' || game.state === 'dying')
  ) {
    game.accodaAvviso('Avviso', msg, 1, 'avviso');
    return;
  }
  if (!ui.toastBanner) return;
  if (codaToast.includes(msg) || codaToast.length >= MAX_TOAST_IN_CODA) return;
  codaToast.push(msg);
  if (!toastAttivo) mostraProssimoToast();
}

// Carica un modulo con import(): se fallisce (offline o dopo un aggiornamento) avvisa l'utente
async function caricaModulo(fn, { silenzioso = false } = {}) {
  try {
    return await fn();
  } catch {
    if (!silenzioso) showToast('Contenuto non disponibile, controlla la connessione');
    return null;
  }
}

let salvataggioFallitoMostrato = false;
window.addEventListener('tower:salvataggio-fallito', () => {
  if (salvataggioFallitoMostrato) return;
  salvataggioFallitoMostrato = true;
  showToast('Impossibile salvare i progressi: memoria del browser piena');
});

ensureDailyState();
try {
  game = new Game(canvas, ui);
  game.setGraphicsQuality(saveManager.data.settings.graphicsQuality, false);
} catch (err) {
  console.error(err);
  ui.loadingScreen?.querySelector('.loading-bar')?.classList.add('hidden');
  document.getElementById('loading-error')?.classList.remove('hidden');
  const retry = document.getElementById('loading-retry-btn');
  retry?.classList.remove('hidden');
  retry?.addEventListener('click', () => window.location.reload());
  throw err;
}
// Partita interrotta dalla chiusura della pagina (se disponibile): avviso mostrato a fine caricamento
const partitaRecuperata = game.recuperaPartitaSospesa?.() || null;
game.onManualQualityChange = () => {
  pendingQualityApply = null;
  pendingQualityNotice = null;
};
document.body.classList.toggle('reduced-motion', Boolean(saveManager.data.settings.reducedMotion));
document.body.classList.toggle('large-text', Boolean(saveManager.data.settings.largeText));
document.body.classList.toggle('large-hud', saveManager.data.settings.hudSize === 'large');
document.body.classList.toggle('colorblind-mode', Boolean(saveManager.data.settings.colorblindMode));

const tutorial = new TutorialOverlay(ui.tutorialOverlay);

const GAME_MODES = [
  { id: 'standard', label: 'Normale', hint: '' },
  { id: 'suddendeath', label: '1 Vita ×2', hint: 'Una sola vita, punteggio doppio' },
  { id: 'zen', label: 'Zen', hint: 'Vite infinite, senza lava; non conta per le missioni' },
];
const CHIAVE_MODALITA = 'tower_modalita_v1';
function leggiModalitaSalvata() {
  try {
    const id = localStorage.getItem(CHIAVE_MODALITA);
    const idx = GAME_MODES.findIndex((m) => m.id === id);
    return idx >= 0 ? idx : 0;
  } catch {
    return 0;
  }
}
let modeIndex = leggiModalitaSalvata();
let selectedGameMode = 'standard';
let lastRunSummary = null;
let welcomeShownThisSession = false;
let missionsHighlightedOnce = false;

// Tre opzioni sempre visibili: il markup si crea una volta, poi cambia solo la classe
if (ui.homeModePill) {
  ui.homeModePill.innerHTML = GAME_MODES.map(
    (m, i) => `<button type="button" class="mode-seg-btn" role="radio" data-mode-idx="${i}">${m.label}</button>`
  ).join('');
}

function aggiornaRecordHome() {
  if (ui.homeBestMode) ui.homeBestMode.textContent = `Record · ${GAME_MODES[modeIndex].label}`;
  if (ui.homeBestLabel) ui.homeBestLabel.innerHTML = `${fmt(game.getBestMeters())}<span> m</span>`;
}

function syncModePill() {
  const m = GAME_MODES[modeIndex];
  selectedGameMode = m.id;
  game.gameMode = m.id;
  ui.homeModePill?.querySelectorAll('.mode-seg-btn').forEach((btn, i) => {
    const on = i === modeIndex;
    btn.classList.toggle('on', on);
    btn.setAttribute('aria-checked', String(on));
  });
  if (ui.homeModeHint && ui.homeModeHint.textContent !== m.hint) ui.homeModeHint.textContent = m.hint;
  aggiornaRecordHome();
  aggiornaObiettivoHome();
  game.updateRecordLine();
  requestAnimationFrame(() => adattaTesti(ui.homeScreen));
}

// Cambiando dimensione o orientamento, le etichette visibili si riadattano
let timerAdattaResize = null;
window.addEventListener('resize', () => {
  clearTimeout(timerAdattaResize);
  timerAdattaResize = setTimeout(() => adattaTesti(ui.gameShell), 150);
});

function cycleGameMode(dir) {
  scegliModalita((modeIndex + dir + GAME_MODES.length) % GAME_MODES.length);
}

function scegliModalita(idx) {
  if (idx === modeIndex) return;
  modeIndex = idx;
  try {
    localStorage.setItem(CHIAVE_MODALITA, GAME_MODES[modeIndex].id);
  } catch {
    // memoria piena o non disponibile: la scelta vale solo per questa sessione
  }
  syncModePill();
  game.vibrate?.(10);
}

ui.homeModePill?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-mode-idx]');
  if (btn) scegliModalita(Number(btn.dataset.modeIdx));
});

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
let miniatureBauliTentate = false;

// Cosa serve per riempire uno slot vuoto: metro della prossima soglia, se c'è
function suggerimentoSlotVuoto() {
  const ch = ensureChestState();
  const presi = ch.milestonesClaimed?.normal || [];
  const prossima = HEIGHT_MILESTONES.find((m) => !presi.includes(m.meters));
  return prossima ? `Sali a ${prossima.meters} m` : 'Sali per trovarne';
}

function renderHomeChests() {
  const row = ui.homeChestsRow;
  if (!row) return;
  const ch = ensureChestState();
  row.innerHTML = ch.slots
    .map((slot, idx) => {
      if (!slot) {
        const hint = suggerimentoSlotVuoto();
        return `<div class="chest-slot empty" role="img" aria-label="Slot vuoto: ${hint}"><span>Libero</span><small>${hint}</small></div>`;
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
          ? `<div class="chest-slot-bar"><div style="width:${pct}%;background:${rar.color}"></div></div><small>${fmt(slot.unlockedMeters)}/${fmt(cfg.meters)} m</small>`
          : `<small>${icon('lock')} ${fmt(cfg.meters)} m</small>`;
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

  if (!cachedGetChestThumb && !miniatureBauliTentate && ch.slots.some(Boolean)) {
    miniatureBauliTentate = true;
    caricaModulo(() => import('./ui/modals.js'), { silenzioso: true }).then((mod) => {
      if (!mod) return;
      cachedGetChestThumb = mod.getChestThumb;
      renderHomeChests();
      // Le miniature sono in cache: il renderer secondario non serve più
      mod.rilasciaRendererSecondario?.();
    });
  }
}

// Card "prossimo obiettivo": baule pronto o in sblocco, poi missione più vicina, poi oggetto più economico.
// Restituisce { titolo, dettaglio, pct (0-100 o null), azione } oppure null.
function calcolaProssimoObiettivo() {
  const ch = ensureChestState();
  const idxPronto = ch.slots.findIndex((sl) => sl && isChestReady(sl));
  if (idxPronto >= 0) {
    const cfg = CHEST_TYPES[ch.slots[idxPronto].type] || CHEST_TYPES.legno;
    return { titolo: `Baule ${cfg.shortName} pronto: aprilo!`, dettaglio: 'Un tocco e si apre', pct: null, azione: { tipo: 'apri', slot: idxPronto } };
  }
  // In Zen i metri non sbloccano bauli e le missioni non avanzano: non sono obiettivi
  const zen = selectedGameMode === 'zen';
  const idxSblocco = zen ? -1 : ch.slots.findIndex((sl) => sl && sl.unlocking);
  if (idxSblocco >= 0) {
    const sl = ch.slots[idxSblocco];
    const cfg = CHEST_TYPES[sl.type] || CHEST_TYPES.legno;
    const mancano = Math.max(0, cfg.meters - sl.unlockedMeters);
    return {
      titolo: `Baule ${cfg.shortName}: mancano ${fmt(mancano)} m`,
      dettaglio: `${fmt(sl.unlockedMeters)} / ${fmt(cfg.meters)} m · si sblocca giocando`,
      pct: Math.min(100, Math.round((sl.unlockedMeters / cfg.meters) * 100)),
      azione: { tipo: 'baule', slot: idxSblocco },
    };
  }
  const missioniAperte = (saveManager.data.missions?.items || []).filter(
    (m) => !m.claimed && m.progress < m.target
  );
  if (!zen && missioniAperte.length > 0) {
    const m = missioniAperte.reduce((a, b) => (b.progress / b.target > a.progress / a.target ? b : a));
    return {
      titolo: m.title,
      dettaglio: `Missione · ${fmt(m.progress)} / ${fmt(m.target)}`,
      pct: Math.min(100, Math.round((m.progress / m.target) * 100)),
      azione: { tipo: 'missioni' },
    };
  }
  const col = saveManager.data.collection;
  const candidati = [];
  for (const sk of SKINS) {
    if (sk.cost > 0 && sk.source !== 'baule' && !col.unlockedSkins.includes(sk.id)) {
      candidati.push({ nome: sk.name, costo: sk.cost });
    }
  }
  for (const t of TRAILS) {
    if (t.cost > 0 && !col.unlockedTrails.includes(t.id)) candidati.push({ nome: t.name, costo: t.cost });
  }
  for (const l of LANDINGS) {
    if (l.cost > 0 && !col.unlockedLandings.includes(l.id)) candidati.push({ nome: l.name, costo: l.cost });
  }
  for (const u of UPGRADE_DEFS) {
    const c = getUpgradeCost(u);
    if (c !== null && c !== undefined) candidati.push({ nome: u.name, costo: c });
  }
  if (candidati.length === 0) return null;
  const piuEconomico = candidati.reduce((a, b) => (b.costo < a.costo ? b : a));
  const monete = getCoins();
  return monete >= piuEconomico.costo
    ? { titolo: `Puoi comprare ${piuEconomico.nome}`, dettaglio: `${fmt(piuEconomico.costo)} monete`, pct: null, azione: { tipo: 'armadio' } }
    : {
        titolo: `Ti mancano ${fmt(piuEconomico.costo - monete)} monete`,
        dettaglio: `per ${piuEconomico.nome}`,
        pct: Math.min(100, Math.round((monete / piuEconomico.costo) * 100)),
        azione: { tipo: 'armadio' },
      };
}

let azioneObiettivo = null;
function aggiornaObiettivoHome() {
  if (!ui.homeNextGoal) return;
  const ob = calcolaProssimoObiettivo();
  azioneObiettivo = ob?.azione || null;
  ui.homeNextGoal.classList.toggle('hidden', !ob);
  if (!ob) return;
  if (ui.homeGoalTitle.textContent !== ob.titolo) ui.homeGoalTitle.textContent = ob.titolo;
  if (ui.homeGoalSub.textContent !== ob.dettaglio) ui.homeGoalSub.textContent = ob.dettaglio;
  ui.homeGoalBar.classList.toggle('hidden', ob.pct === null);
  if (ob.pct !== null) ui.homeGoalFill.style.width = `${ob.pct}%`;
}

ui.homeNextGoal?.addEventListener('click', () => {
  const az = azioneObiettivo;
  if (!az) return;
  if (az.tipo === 'apri') openChestFlow(az.slot, false);
  else if (az.tipo === 'baule') openModal('chest', az.slot);
  else if (az.tipo === 'missioni') openModal('missions');
  else if (az.tipo === 'armadio') openModal('wardrobe');
});

// Serie dei giorni: numero e invito a giocare se oggi non si è ancora giocato
function aggiornaSerieHome() {
  if (!ui.homeStreakBtn) return;
  const mData = saveManager.data.missions;
  const serie = mData.streak || 0;
  const giocatoOggi = mData.lastPlayDate === getTodayKey(0);
  const etichetta = serie === 0 ? 'inizia la serie' : giocatoOggi ? (serie === 1 ? 'giorno di fila' : 'giorni di fila') : 'gioca oggi!';
  if (ui.homeStreakNum.textContent !== String(serie)) ui.homeStreakNum.textContent = String(serie);
  if (ui.homeStreakLabel.textContent !== etichetta) ui.homeStreakLabel.textContent = etichetta;
  ui.homeStreakBtn.classList.toggle('da-giocare', serie > 0 && !giocatoOggi);
  ui.homeStreakBtn.setAttribute('aria-label', `Serie di ${serie} ${serie === 1 ? 'giorno' : 'giorni'}: apri le missioni`);
}

// Sfida del giorno: nastro "NUOVA" finché il tentativo ufficiale non è stato giocato
function aggiornaSfidaHome() {
  const nuova = !saveManager.data.dailyChallenge?.officialPlayed;
  ui.homeDailyRibbon?.classList.toggle('hidden', !nuova);
  ui.homeDailyBtn?.setAttribute('aria-label', nuova ? 'Sfida del giorno: nuova' : 'Sfida del giorno');
}

ui.homeStreakBtn?.addEventListener('click', () => openModal('missions'));
ui.homeDailyBtn?.addEventListener('click', () => openModal('missions', 'sfida'));
ui.menuCoinsPill?.addEventListener('click', () => openModal('shop'));

// Mostra gli avvisi di ritiro automatico e di recupero partita (una sola volta ciascuno)
function mostraAvvisiDiAvvio() {
  const ritiro = missioni.prendiRitiroAutomatico?.();
  if (ritiro) {
    if (ritiro.monete > 0) showToast(`Premi di ieri ritirati: +${fmt(ritiro.monete)} monete`);
    if (ritiro.baule) showToast('Baule giornaliero aggiunto');
  }
}

function syncMenuUI() {
  if (ui.menuCoinsPill) {
    ui.menuCoinsPill.innerHTML = `${icon('coin')} <span>${fmt(getCoins())}</span>`;
  }
  const unclaimed = hasUnclaimedMissions();
  if (ui.missionsDot) {
    // Solo missioni: il baule pronto ha già il suo indicatore nello slot
    const nuove = Boolean(missioni.ciSonoMissioniNuove?.());
    ui.missionsDot.classList.toggle('hidden', !(unclaimed || nuove));
  }
  aggiornaRecordHome();
  aggiornaObiettivoHome();
  aggiornaSerieHome();
  aggiornaSfidaHome();
  renderHomeChests();
  requestAnimationFrame(() => adattaTesti(ui.homeScreen));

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
let bonusCristalloDaAvvisare = false;
async function openChestFlow(slotIndex, useCoins = false) {
  // Prima si carica il modulo, poi si consuma il baule: se il caricamento fallisce non si perde nulla
  let ChestOpenerClasse = null;
  if (!chestOpenerInstance) {
    const mod = await caricaModulo(() => import('./ui/chestOpener.js'));
    if (!mod) return;
    ChestOpenerClasse = mod.ChestOpener;
  }
  const loot = openChestSlot(slotIndex, useCoins);
  if (!loot) return;
  traccia('baule_aperto', { tipo: loot.chestType });
  if (!chestOpenerInstance) {
    chestOpenerInstance = new ChestOpenerClasse(game, () => {
      syncMenuUI();
      if (ui.finalOpenChestBtn && !ui.gameoverOverlay?.classList.contains('hidden')) {
        ui.finalOpenChestBtn.classList.add('hidden');
      }
      if (bonusCristalloDaAvvisare) {
        bonusCristalloDaAvvisare = false;
        showToast('Baule Cristallo in regalo!');
      }
    });
  }
  if (loot.bonusChest) bonusCristalloDaAvvisare = true;
  chestOpenerInstance.open(loot);
}

let modalsInstance = null;
async function openModal(tab, subTab = null) {
  if (!modalsInstance) {
    const mod = await caricaModulo(() => import('./ui/modals.js'));
    if (!mod) return;
    modalsInstance = new mod.ModalManager(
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
  if (performance.now() - (game.schedaFinePartitaTs || 0) < 300) return;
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

ui.shareBtn?.addEventListener('click', async () => {
  if (!lastRunSummary) return;
  const mod = await caricaModulo(() => import('./ui/share.js'));
  if (!mod) return;
  const { shareRunResult } = mod;
  const biome = BIOMES.find((b) => b.id === lastRunSummary.biomeId)?.name || 'Torre';
  const skin = SKINS.find((s) => s.id === saveManager.data.collection.equippedSkin)?.name || 'Scalatore';
  const esito = await shareRunResult({
    meters: lastRunSummary.meters,
    score: lastRunSummary.score,
    biomeName: biome,
    skinName: skin,
    isDaily: lastRunSummary.gameMode === 'daily',
    seed: lastRunSummary.gameMode === 'daily' ? dateToSeed('daily_' + getTodayKey(0)) : null,
    avvisa: showToast,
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
  mostraAvvisiDiAvvio();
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

// Accoda tutti gli avvisi di bauli, traguardi e missioni ottenuti (anche per le partite abbandonate)
function mostraAvvisiFinePartita(summary) {
  for (const premio of summary.awardedChests || []) {
    if (premio.status === 'converted') {
      showToast(`Slot pieni: baule convertito in ${fmt(premio.coins)} monete`);
    } else {
      showToast(`${premio.name} ottenuto!`);
    }
  }
  const { completedMissions, unlockedAchievements } = summary.progressRes || {};
  for (const a of unlockedAchievements || []) {
    showToast(a.chestRes ? `Traguardo ${a.title}: Baule d'Oro!` : `Traguardo ${a.title} (+${fmt(a.reward)})`);
  }
  for (const m of completedMissions || []) {
    showToast(`Missione completata: ${m.title}`);
  }
}

// La riduzione automatica della qualità vale solo per la sessione: non sovrascrive la scelta salvata
function applicaQualitaSoloSessione(q) {
  const impostazioni = saveManager.data.settings;
  const salvata = impostazioni.graphicsQuality;
  game.setGraphicsQuality(q, false);
  impostazioni.graphicsQuality = salvata;
  saveManager.save();
}

game.onRunFinished = (summary) => {
  lastRunSummary = summary;
  if (!summary.isDebugRun && (summary.gameSpeed || 1) >= 1) {
    caricaModulo(() => import('./ui/leaderboard.js'), { silenzioso: true }).then((mod) => {
      mod?.recordLocalLeaderboardEntry({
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
    applicaQualitaSoloSessione(pendingQualityApply);
    pendingQualityApply = null;
  }

  mostraAvvisiFinePartita(summary);

  if (summary.abandoned) {
    downgradedThisRun = false;
    lowFpsTimer = 0;
    highFpsTimer = 0;
    syncMenuUI();
    return;
  }

  // Progresso baule in sblocco a fine partita
  if (ui.finalChestBox) {
    const cp = summary.chestProgress;
    if (cp) {
      const cfg = CHEST_TYPES[cp.type] || CHEST_TYPES.legno;
      ui.finalChestBox.classList.remove('hidden');
      ui.finalChestName.textContent = cp.justCompleted ? `${cfg.shortName} pronto!` : cfg.shortName;
      ui.finalChestBox.classList.toggle('pronto', Boolean(cp.justCompleted));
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

  if (pendingQualityNotice) {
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
try {
  await game.precompileShaders();
} catch (err) {
  // Il riscaldamento degli shader è solo un'ottimizzazione: si prosegue comunque
  console.warn('Riscaldamento shader non riuscito', err);
}
if (ui.loadingBarFill) ui.loadingBarFill.style.width = '100%';
setTimeout(() => {
  ui.loadingScreen?.classList.add('hidden');
  if (isFirstRun) {
    startPlay(true);
  } else {
    ui.homeScreen?.classList.remove('hidden');
  }
  mostraAvvisiDiAvvio();
  if (partitaRecuperata) showToast(`Partita recuperata: ${fmt(partitaRecuperata.meters)} m`);
  precaricaModuli();
}, 200);

// Precarica i moduli caricati a richiesta, così il service worker li mette in cache per l'uso offline
function precaricaModuli() {
  const avvia = () => {
    caricaModulo(() => import('./ui/modals.js'), { silenzioso: true });
    caricaModulo(() => import('./ui/chestOpener.js'), { silenzioso: true });
    caricaModulo(() => import('./ui/share.js'), { silenzioso: true });
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(avvia, { timeout: 5000 });
  } else {
    setTimeout(avvia, 2500);
  }
}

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

// Tempi di frame dell'ultimo secondo, per riconoscere un telefono limitato a 30 FPS (risparmio energetico)
const tempiFrame = new Float32Array(256);
let tempiFrameN = 0;
let ultimoFrameMs = 0;

// true se il tempo di frame mediano è stabile vicino a 33 ms
function limitatoA30Fps() {
  if (tempiFrameN < 20) return false;
  const vista = tempiFrame.subarray(0, tempiFrameN);
  vista.sort();
  const mediana = vista[tempiFrameN >> 1];
  const dispersione = vista[Math.floor(tempiFrameN * 0.9)] - vista[Math.floor(tempiFrameN * 0.1)];
  return mediana >= 29 && mediana <= 37 && dispersione <= 8;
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
  calcioPossibile: false,
  calci: 0,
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
    tutorialTickState.calcioPossibile = game.calcioSpigoloPossibile?.() ?? false;
    tutorialTickState.calci = game.cornerKicksCount ?? 0;
    tutorial.update(dt, tutorialTickState);
    game.tutorialActive = tutorial.active;

    // Ignora i primi 8 secondi di partita
    if (game.runElapsed < 8) {
      fpsFrames = 0;
      fpsClock = now;
      lowFpsTimer = 0;
      highFpsTimer = 0;
      tempiFrameN = 0;
      ultimoFrameMs = 0;
      return;
    }

    fpsFrames += 1;
    if (ultimoFrameMs > 0 && tempiFrameN < tempiFrame.length) {
      tempiFrame[tempiFrameN++] = now - ultimoFrameMs;
    }
    ultimoFrameMs = now;
    if (now - fpsClock >= 1000) {
      const fps = (fpsFrames * 1000) / (now - fpsClock);
      fpsFrames = 0;
      fpsClock = now;
      const q = game.graphicsQuality;
      const limitato30 = limitatoA30Fps();
      tempiFrameN = 0;

      if (fps < 50 && !limitato30 && !downgradedThisRun && q !== 'low') {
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
    tempiFrameN = 0;
    ultimoFrameMs = 0;
  }
};

// Registrazione Service Worker PWA (solo in produzione; in dev rimuove eventuali SW precedenti)
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      // La versione cambia a ogni build: il browser reinstalla il SW e svuota le cache vecchie
      navigator.serviceWorker.register(`./sw.js?v=${__VERSIONE__}-${__BUILD__}`).catch(() => {});
    });
  } else {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => r.unregister());
    });
  }
}
