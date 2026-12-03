// Persistenza centralizzata con versione schema e migrazione automatica

const SAVE_KEY = 'tower_save_v1';
const SCHEMA_VERSION = 2;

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
      classic: { meters: 0, score: 0 },
      onethumb: { meters: 0, score: 0 },
      suddendeath: { meters: 0, score: 0 },
      zen: { meters: 0, score: 0 },
    },
    settings: {
      controlMode: null, // null -> auto-detect touch/desktop
      dragSensitivity: 'medium',
      cornerKickMode: 'auto',
      muted: false,
      musicVolume: 0.5,
      sfxVolume: 0.8,
      vibration: true,
      reducedMotion: prefersReducedMotion,
      leftHanded: false,
      graphicsQuality: estimateDefaultQuality(), // 'low' | 'medium' | 'high'
      autoDowngraded: false,
      tutorialDone: false,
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
      tempSkin: null, // { id, expiresAt }
    },
    missions: {
      lastDate: '',
      items: [],
      chestProgress: 0,
      chestClaimedDate: '',
      streak: 0,
      lastPlayDate: '',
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
      milestonesClaimed: { normal: [], onethumb: [] },
      opened: { legno: 0, argento: 0, oro: 0, cristallo: 0 },
      nextId: 1,
      pendingBoosts: { shield: 0, magnet: 0 },
    },
    leaderboard: {
      classic: [],
      onethumb: [],
      suddendeath: [],
      zen: [],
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
    const oldMode = localStorage.getItem('tower_control_mode');
    const oldSens = localStorage.getItem('tower_drag_sensitivity');
    const oldCorner = localStorage.getItem('tower_corner_kick_mode');
    const oldMuted = localStorage.getItem('tower_climb_muted');

    if (oldBestClassic > data.best.classic.meters) {
      data.best.classic.meters = oldBestClassic;
    }
    if (oldBestOneThumb > data.best.onethumb.meters) {
      data.best.onethumb.meters = oldBestOneThumb;
    }
    if (oldMode && !data.settings.controlMode) {
      data.settings.controlMode = oldMode;
    }
    if (oldSens) {
      data.settings.dragSensitivity = oldSens;
    }
    if (oldCorner) {
      data.settings.cornerKickMode = oldCorner;
    }
    if (oldMuted !== null) {
      data.settings.muted = oldMuted === 'true';
    }
  } catch {
    // Ignora errori localStorage
  }
}

class SaveManager {
  constructor() {
    this.data = this.load();
  }

  load() {
    const base = defaultSaveData();
    let needsPersist = false;
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const prevVersion = parsed?.version || 1;
        mergeDeep(base, parsed);
        if (prevVersion < SCHEMA_VERSION) {
          needsPersist = true;
        }
      } else {
        migrateLegacyKeys(base);
        needsPersist = true;
      }
    } catch {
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
    if (needsPersist) {
      this.saveRaw(base);
    }
    return base;
  }

  saveRaw(obj) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(obj));
    } catch {
      // Ignora quota exceeded
    }
  }

  save() {
    this.saveRaw(this.data);
  }
}

export const saveManager = new SaveManager();
