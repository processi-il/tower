// Persistenza centralizzata con versione schema e migrazione automatica

const SAVE_KEY = 'tower_save_v1';
const SCHEMA_VERSION = 3;

function estimateDefaultQuality() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'high';
  const isTouch = 'ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 4;
  if (isTouch) {
    return cores <= 4 && mem <= 2 ? 'low' : 'medium';
  }
  return cores >= 4 && mem >= 4 ? 'high' : 'medium';
}

function defaultSaveData() {
  const prefersReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return {
    version: SCHEMA_VERSION,
    best: {
      normal: { meters: 0, score: 0 },
      suddendeath: { meters: 0, score: 0 },
      zen: { meters: 0, score: 0 },
    },
    settings: {
      dragSensitivity: 'medium',
      cornerKickMode: 'auto',
      muted: false,
      musicVolume: 0.4,
      sfxVolume: 0.8,
      uiSfxEnabled: true,
      vibration: true,
      vibrationLevel: 'high', // 'off' | 'low' | 'high'
      reducedMotion: prefersReducedMotion,
      reducedFlashes: prefersReducedMotion,
      largeText: false,
      gameSpeed: 1, // 1 | 0.85 | 0.7
      jumpAssist: false,
      colorblindMode: false,
      visualSoundCues: false,
      hudSize: 'normal', // 'normal' | 'large'
      graphicsQuality: estimateDefaultQuality(), // 'low' | 'medium' | 'high'
      autoDowngraded: false,
      tutorialDone: false,
      refugeTutorialSeen: false,
      lavaIntroVista: false,
      a2hsDismissed: false,
    },
    economy: {
      coins: 0,
      upgrades: {
        magnet: 0,
        heart: 0,
        coinBonus: 0,
        shield: 0,
      },
    },
    collection: {
      unlockedSkins: ['default'],
      equippedSkin: 'default',
      unlockedTrails: ['none'],
      equippedTrail: 'none',
      unlockedLandings: ['dust'],
      equippedLanding: 'dust',
    },
    missions: {
      lastDate: '',
      items: [],
      chestProgress: 0,
      chestClaimedDate: '',
      streak: 0,
      lastPlayDate: '',
      seenDate: '', // ultimo giorno in cui il giocatore ha visto le missioni (pallino novità)
      ultimoRitiroAutomatico: null, // { monete, baule } al cambio di giorno
    },
    dailyChallenge: {
      lastDate: '',
      officialPlayed: false,
      bestMetersToday: 0,
      bestScoreToday: 0,
      bestMetersYesterday: 0,
      bestScoreYesterday: 0,
    },
    achievements: {
      // id -> { tier: 0..3, progress: number }
    },
    stats: {
      gamesPlayed: 0,
      totalTimeSec: 0,
      totalMeters: 0,
      totalCoins: 0,
      maxCombo: 0,
      perfectLandings: 0,
      totalLandings: 0,
      cornerKicks: 0,
      noHitBestMeters: 0,
      visitedBiomes: [],
      biomeBest: {},
      chestsItemsFound: 0,
      chestsCoinsEarned: 0,
    },
    chests: {
      slots: [null, null, null, null], // { id, type, unlockedMeters, unlocking: bool, obtainedAt }
      queue: [], // max 4
      chestsSinceNewItem: 0,
      milestonesClaimed: { normal: [] },
      opened: { legno: 0, argento: 0, oro: 0, cristallo: 0 },
      nextId: 1,
      pendingBoosts: { shield: 0, magnet: 0 },
      sinceLegendary: 0, // Oro/Cristallo aperti senza leggendario (garanzia al 6°)
    },
    pendingRun: null, // partita interrotta da recuperare (usata da Game.js)
    leaderboard: {
      normal: [],
      suddendeath: [],
      zen: [],
    },
    telemetria: {
      attiva: true,
      primaApertura: '',
      ultimoGiornoAperto: '',
    },
  };
}

function mergeDeep(target, source) {
  if (!source || typeof source !== 'object') return target;
  for (const key of Object.keys(source)) {
    const val = source[key];
    if (Array.isArray(val)) {
      target[key] = val.slice();
    } else if (val && typeof val === 'object' && target[key] && typeof target[key] === 'object') {
      mergeDeep(target[key], val);
    } else if (val !== undefined) {
      target[key] = val;
    }
  }
  return target;
}

function migrateLegacyKeys(data) {
  try {
    const oldBestClassic = Number(localStorage.getItem('tower_climb_best_m') || 0);
    const oldBestOneThumb = Number(localStorage.getItem('tower_climb_best_m_onethumb') || 0);
    const oldSens = localStorage.getItem('tower_drag_sensitivity');
    const oldCorner = localStorage.getItem('tower_corner_kick_mode');
    const oldMuted = localStorage.getItem('tower_climb_muted');

    const bestOld = Math.max(oldBestClassic, oldBestOneThumb);
    if (bestOld > data.best.normal.meters) {
      data.best.normal.meters = bestOld;
    }
    if (oldSens) {
      data.settings.dragSensitivity = oldSens;
    }
    if (oldCorner) {
      data.settings.cornerKickMode = oldCorner === 'second_finger' ? 'auto' : oldCorner;
    }
    if (oldMuted !== null) {
      data.settings.muted = oldMuted === 'true';
    }
  } catch {
    // Ignora errori localStorage
  }
}

function migrateV2ToV3(base, parsed) {
  const bestNormalM = Math.max(
    base.best.normal?.meters || 0,
    parsed?.best?.normal?.meters || 0,
    parsed?.best?.classic?.meters || 0,
    parsed?.best?.onethumb?.meters || 0
  );
  const bestNormalS = Math.max(
    base.best.normal?.score || 0,
    parsed?.best?.normal?.score || 0,
    parsed?.best?.classic?.score || 0,
    parsed?.best?.onethumb?.score || 0
  );
  base.best.normal = { meters: bestNormalM, score: bestNormalS };

  const lbClassic = Array.isArray(parsed?.leaderboard?.classic) ? parsed.leaderboard.classic : [];
  const lbOne = Array.isArray(parsed?.leaderboard?.onethumb) ? parsed.leaderboard.onethumb : [];
  const lbNormal = Array.isArray(parsed?.leaderboard?.normal) ? parsed.leaderboard.normal : [];
  if (lbClassic.length > 0 || lbOne.length > 0) {
    base.leaderboard.normal = [...lbNormal, ...lbClassic, ...lbOne]
      .sort((a, b) => (b.score || 0) - (a.score || 0) || (b.meters || 0) - (a.meters || 0))
      .slice(0, 10);
  }

  const msNormal = Array.isArray(parsed?.chests?.milestonesClaimed?.normal)
    ? parsed.chests.milestonesClaimed.normal
    : [];
  const msOne = Array.isArray(parsed?.chests?.milestonesClaimed?.onethumb)
    ? parsed.chests.milestonesClaimed.onethumb
    : [];
  base.chests.milestonesClaimed = {
    normal: Array.from(new Set([...msNormal, ...msOne])),
  };

  if (base.settings.cornerKickMode === 'second_finger') {
    base.settings.cornerKickMode = 'auto';
  }

  // Rimuove le chiavi non più usate
  delete base.best.classic;
  delete base.best.onethumb;
  delete base.settings.controlMode;
  if (base.leaderboard) {
    delete base.leaderboard.classic;
    delete base.leaderboard.onethumb;
  }
}

class SaveManager {
  constructor() {
    this.data = this.load();
  }

  load() {
    const base = defaultSaveData();
    let needsPersist = false;
    let parsedVibrationOff = false;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const prevVersion = parsed?.version || 1;
        if (parsed?.settings?.vibrationLevel === undefined && parsed?.settings?.vibration === false) {
          parsedVibrationOff = true;
        }
        mergeDeep(base, parsed);
        if (prevVersion < SCHEMA_VERSION) {
          migrateV2ToV3(base, parsed);
          needsPersist = true;
        }
      } else {
        migrateLegacyKeys(base);
        needsPersist = true;
      }
    } catch {
      // Salvataggio illeggibile o migrazione fallita: conserva la copia grezza prima di riscrivere
      try {
        const grezzo = localStorage.getItem(SAVE_KEY);
        if (grezzo) localStorage.setItem(SAVE_KEY + '_corrotto', grezzo);
      } catch {
        // Ignora errori localStorage
      }
      migrateLegacyKeys(base);
      needsPersist = true;
    }
    if (!Array.isArray(base.chests?.slots) || base.chests.slots.length !== 4) {
      const fixed = [null, null, null, null];
      if (Array.isArray(base.chests?.slots)) {
        for (let i = 0; i < 4; i++) fixed[i] = base.chests.slots[i] || null;
      }
      base.chests.slots = fixed;
    }
    base.version = SCHEMA_VERSION;
    if (parsedVibrationOff || (base.settings.vibration === false && !base.settings.vibrationLevel)) {
      base.settings.vibrationLevel = 'off';
    }
    if ('leftHanded' in base.settings) {
      delete base.settings.leftHanded;
      needsPersist = true;
    }
    if (needsPersist) {
      this.saveRaw(base);
    }
    return base;
  }

  saveRaw(obj) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(obj));
      return true;
    } catch {
      // Quota esaurita o storage non disponibile: avvisa una sola volta per sessione
      if (!this.salvataggioFallitoNotificato) {
        this.salvataggioFallitoNotificato = true;
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('tower:salvataggio-fallito'));
        }
      }
      return false;
    }
  }

  save() {
    return this.saveRaw(this.data);
  }
}

export const saveManager = new SaveManager();

export function isReducedMotion() {
  return Boolean(saveManager.data.settings.reducedMotion);
}

export function isReducedFlashes() {
  return Boolean(saveManager.data.settings.reducedFlashes);
}

export function isColorblindMode() {
  return Boolean(saveManager.data.settings.colorblindMode);
}
