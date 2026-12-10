import * as THREE from 'three';
import { BIOMES, GARDEN_BIOME, getBiomeForHeight } from './biomes.js';
import { PlatformManager, distanzaMassimaSalto } from './platforms.js';
import { raggioPerfetto } from './perfetto.js';
import { TowerBuilder } from './towerBuilder.js';
import { AmbientManager } from './ambient.js';
import { HazardManager } from './hazards.js';
import { MinacciaLava } from './minaccia.js';
import { createVoxelPlayer, animateVoxelPlayer } from './playerModel.js';
import { applySkinToRig } from './skins.js';
import {
  getPerimeterTransform,
  getPerimeterTransformInto,
  shortestSDiff,
  wrapS,
  FACE_WIDTH,
  PERIMETER,
  TOWER_HALF,
  GRAVITY,
  JUMP_VEL,
  REFUGE_SIDE_MARGIN,
  OFFSET_GIOCATORE,
  setRefugePlayerHeight,
  altezzaRifugio,
  fattoreVelocitaSpigolo,
} from './towerMath.js';
import { sound } from './audio.js';
import { icon } from '../ui/icons.js';
import { adattaTesti } from '../ui/adattaTesto.js';
import { openDialogFocus, closeDialogFocus, resetDialogStack, getDialogStackIds } from '../ui/a11yDialog.js';
import { ParticleManager } from './particles.js';
import { CollectibleManager, POWERUP_INFO } from './collectibles.js';
import {
  addCoins,
  spendCoins,
  getCoins,
  getMaxLives,
  getMagnetDuration,
  getShieldDuration,
  getCoinBonusMultiplier,
} from './economy.js';
import {
  markPlayedToday,
  recordRunProgress,
  nuovoProgressoMissione,
  ensureDailyState,
  getTodayKey,
  dateToSeed,
} from './missions.js';
import {
  CHEST_TYPES,
  ensureChestState,
  addUnlockMeters,
  awardChest,
  checkAndAwardHeightMilestones,
  mulberry32,
} from './chests.js';
import { saveManager, isReducedMotion, isReducedFlashes } from './save.js';
import { setGlobalTextureAnisotropy, createRadialGlowTexture } from './pixelTextures.js';
import { traccia, svuota, getGiorniDallaPrimaApertura } from './telemetria.js';
import { varianti } from './varianti.js';

const CAMERA_PRESETS = {
  attuale: { raggio: 21.5, altezza: 4.8, mira: 0.8, fov: 48 },
  B: { raggio: 17.0, altezza: 4.2, mira: 1.6, fov: 48 },
  C: { raggio: 18.5, altezza: 5.5, mira: 2.4, fov: 52 },
};

function chiaveRecordPerModalita(gameMode) {
  if (gameMode === 'suddendeath') return 'suddendeath';
  if (gameMode === 'zen') return 'zen';
  return 'normal';
}

const ADS_ENABLED = false;
const CHECKPOINT_COST = 100;
const TEMPO_SECONDA_CHANCE = 6; // secondi per decidere se continuare
const CIRCONFERENZA_ANELLO = 2 * Math.PI * 46; // r = 46 nel viewBox 100×100

const MOVE_SPEED = 7.2;
const CORNER_KICK_VEL = 12.8;
const AWNING_BOUNCE_VEL = 17.8;
const FAN_BOOST_VEL = 20.5;
const PLAYER_RADIUS = 0.36;
const PLAYER_HEIGHT = 0.92;
const FIXED_DT = 1 / 120;
const POWERUP_KEYS = ['rocket', 'shield', 'magnet', 'slowmo'];

const ANGLE_ZERO = -(3 / PERIMETER) * Math.PI * 2;
const CAMERA_LATERAL_BIAS = 0.18;
const CAMERA_LOOK_AHEAD = 0.22;
const CAMERA_SPRING_K = 8.0;
const CAMERA_Y_SPRING_K = 6.0;
const CAMERA_MAX_ANG_VEL = Math.PI; // 180°/s

function shortestAngle(a) {
  let d = a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function isTouchDevice() {
  return (
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0))
  );
}

export class Game {
  constructor(canvas, ui) {
    this.canvas = canvas;
    this.ui = ui;

    const initialQuality = saveManager.data.settings.graphicsQuality || 'medium';
    this.graphicsQuality = initialQuality;
    this.mediumShadowMode = 'alternate'; // 'alternate' | 'every' | 'off' (debug H5)

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: initialQuality === 'high',
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setClearColor(0x0b1020, 1);
    this.renderer.setPixelRatio(
      initialQuality === 'low'
        ? 1
        : initialQuality === 'medium'
          ? Math.min(window.devicePixelRatio, 1.5)
          : Math.min(window.devicePixelRatio, 2)
    );
    this.renderer.shadowMap.enabled = initialQuality !== 'low';
    this.renderer.shadowMap.type =
      initialQuality === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = initialQuality === 'high';
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    setGlobalTextureAnisotropy(
      initialQuality === 'low' ? 1 : Math.min(4, this.renderer.capabilities.getMaxAnisotropy())
    );
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.envMapCache = {};
    // Parametri riusati a ogni frame per l'animazione del personaggio (nessuna allocazione)
    this._paramAnimazione = { dt: 0, speedRatio: 0, grounded: true, vy: 0, squash: 0, spin: 0, moveDir: 0 };

    this.contextLost = false;
    this.contextLostOverlay = document.getElementById('context-lost-overlay');
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      if (this.state === 'playing' || this.state === 'countdown') {
        this.pause();
      }
      this.contextLostOverlay?.classList.remove('hidden');
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      if (this.dirLight?.shadow?.map) {
        this.dirLight.shadow.map.dispose();
        this.dirLight.shadow.map = null;
      }
      this.renderer.shadowMap.needsUpdate = true;
      // Le mappe d'ambiente e il generatore PMREM appartengono al vecchio contesto: si ricreano
      this.envMapCache = {};
      this._lastEnvMap = undefined;
      try {
        this.pmremGenerator.dispose();
      } catch {
        // Il contesto precedente è già perso: si ignora
      }
      this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
      this.renderer.compile(this.scene, this.camera);
      this.applyBiomeVisuals(Math.max(0, Math.floor(this.player?.y || 0)), 1);
      this.updateCamera(0.016, true);
      this.contextLostOverlay?.classList.add('hidden');
    });

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(0x1a2238, 0.014);

    this.camera = new THREE.PerspectiveCamera(48, 9 / 16, 0.5, 65);

    this.setupLights();

    this.towerBuilder = new TowerBuilder(this.scene);
    this.platformManager = new PlatformManager(this.scene);
    this.ambientManager = new AmbientManager(this.scene);
    this.hazardManager = new HazardManager(this.scene);
    this.particleManager = new ParticleManager(this.scene);
    this.particleManager.setQuality(initialQuality);
    this.platformManager.setQuality(initialQuality);
    this.towerBuilder.setQuality(initialQuality);
    this.ambientManager.setQuality(initialQuality);
    this.hazardManager.setQuality(initialQuality);
    this.collectibleManager = new CollectibleManager(this.scene);
    this.playerRig = createVoxelPlayer();
    this.playerRig.root.scale.setScalar(1.15);
    // Calcola una volta l'altezza del personaggio con Box3 (incluso allungamento in salto)
    this.playerRig.bodyPivot.scale.set(0.9, 1.25, 0.9);
    this.playerRig.root.updateMatrixWorld(true);
    const playerBox = new THREE.Box3().setFromObject(this.playerRig.root);
    const measuredH = playerBox.max.y - playerBox.min.y;
    this.playerRig.bodyPivot.scale.set(1, 1, 1);
    setRefugePlayerHeight(Math.max(1.45, measuredH));
    applySkinToRig(this.playerRig, saveManager.data.collection.equippedSkin);
    this.playerMesh = this.playerRig.root;
    this.scene.add(this.playerMesh);

    // Aura additiva per la modalità Furia (Parte F3, 1 sprite)
    const furiaMat = new THREE.SpriteMaterial({
      map: createRadialGlowTexture('rgba(251, 146, 60, 0.9)', 'rgba(251, 146, 60, 0)'),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.furiaAura = new THREE.Sprite(furiaMat);
    this.furiaAura.position.set(0, 0.72, 0);
    this.furiaAura.scale.set(2.1, 2.1, 1);
    this.furiaAura.visible = false;
    this.playerMesh.add(this.furiaAura);

    // Minaccia lava unica in tutti i biomi
    this.minacciaLava = new MinacciaLava(this.scene);
    this.lavaY = -100;
    this.gardenTimer = 0;

    // Linea del record sulla torre (fascia luminosa + bandierina)
    this.recordLineGroup = new THREE.Group();
    const recBandGeo = new THREE.BoxGeometry(TOWER_HALF * 2 + 0.36, 0.12, TOWER_HALF * 2 + 0.36);
    const recBandMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.75 });
    const recBand = new THREE.Mesh(recBandGeo, recBandMat);
    this.recordLineGroup.add(recBand);
    this.recordLineGroup.visible = false;
    this.scene.add(this.recordLineGroup);
    this.gardenTriggered = false;

    const ringGeo = new THREE.RingGeometry(0.44, 0.58, 20);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    this.cornerRing = new THREE.Mesh(ringGeo, ringMat);
    this.cornerRing.rotation.x = Math.PI / 2;
    this.cornerRing.position.y = 0.08;
    this.cornerRing.visible = false;
    this.playerMesh.add(this.cornerRing);

    const sData = saveManager.data.settings;
    this.input = { left: false, right: false };
    this.drag = { pointerId: null, anchorX: 0, ratio: 0 };
    this.dragSensitivity = sData.dragSensitivity || 'medium';
    this.cornerKickMode = sData.cornerKickMode === 'off' ? 'off' : 'auto';
    this.state = 'menu'; // 'menu' | 'playing' | 'paused' | 'countdown' | 'dying' | 'gameover'
    this.resumeCountdown = 0;
    this.deathTimer = 0;
    this.pendingGameOver = null;
    this.hitStopTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.fovBoost = 0;
    this.camPullback = 0;
    this.camPullbackObiettivo = 0;
    this.codaAvvisi = [];
    this.avvisoCorrentePrio = 0;
    this.streakSpawnTimer = 0;
    this.gameOverTimestamp = 0;
    // Momento in cui compare la scheda di fine partita (blocco anti tocco accidentale)
    this.schedaFinePartitaTs = 0;
    this.bestMeters = saveManager.data.best.normal?.meters || 0;
    this.gameMode = 'standard'; // 'standard' | 'suddendeath' | 'zen' | 'daily'
    this.forcedSeed = null;
    this.onRunFinished = null;

    this.hudCache = {
      meters: -1,
      best: -1,
      lives: '',
      coins: -1,
      combo: -1,
      powerup: '',
      wind: '',
      hazard: '',
      alRiparo: false,
    };
    this.physicsAccumulator = 0;
    this._frameCounter = 0;
    this._lastMenuRender = 0;
    this._loopActive = true;
    this._onRefugeBlock = this.handleRefugeBlock.bind(this);
    this._onHazardImpact = this.handleHazardImpact.bind(this);
    this._tmpPlayerTr = {};
    this._musicState = {
      mode: 'home',
      biomeId: 'balconies',
      heightMeters: 0,
      layer: 1,
      tension: false,
      alRiparo: false,
      slowmo: false,
    };

    this.precompiledProgramsCount = 0;
    this.resetWorld();
    this.handleResize();

    window.addEventListener('resize', () => this.handleResize());
    this.bindInputs();

    this.lastTime = performance.now();
    this.elapsed = 0;
    this.isDebugMem = new URLSearchParams(window.location.search).get('debug') === '1';
    this.debugMemTimer = 0;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  async precompileShaders() {
    // Protezione contro chiamate sovrapposte: la richiesta si ripete al prossimo ritorno alla Home
    if (this._precompilando) {
      this._riscaldaPendente = true;
      return;
    }
    this._precompilando = true;
    try {
      await this._eseguiPrecompilazione();
    } catch (err) {
      console.warn('[riscaldamento shader] non riuscito:', err);
    } finally {
      this._precompilando = false;
    }
  }

  async _eseguiPrecompilazione() {
    // Riscalda mappe d'ambiente, materiali torre e targhe di tutti i biomi
    for (let i = 0; i < BIOMES.length; i++) {
      const b = BIOMES[i];
      this.getBiomeEnvMap(b);
      this.towerBuilder.getBiomeMaterials(b);
      this.towerBuilder.getTransitionPlaqueMat(b.startHeight);
    }
    this.getBiomeEnvMap(GARDEN_BIOME);
    this.towerBuilder.getBiomeMaterials(GARDEN_BIOME);

    const isMenu = this.state === 'menu';
    if (isMenu) {
      // Genera un esemplare di tutto ciò che può comparire in partita
      this.towerBuilder.ensureGeneratedUpTo(370, -16);
      const types = ['balcony', 'awning', 'fragile_awning', 'fan', 'blink', 'ice_glass', 'moving'];
      for (let i = 0; i < types.length; i++) {
        this.platformManager.spawnPlatform({ s: 3 + (i % 4) * 6, y: 1 + i * 2, width: 2.2, type: types[i], isMainPath: false });
        this.platformManager.spawnPlatform({ s: (i % 4) * 6, y: 2 + i * 2, width: 2.2, type: types[i], isCorner: true, cornerIndex: i % 4, isMainPath: false });
      }
      for (const bId of ['awnings', 'garden', 'stratosphere']) {
        this.platformManager.spawnPlatform({ s: 3, y: 42, width: 2.2, type: 'awning', isMainPath: false, biomeId: bId });
        this.platformManager.spawnPlatform({ s: 0, y: 44, width: 2.2, type: 'awning', isCorner: true, cornerIndex: 1, isMainPath: false, biomeId: bId });
      }
      for (const bId of ['industrial', 'neon', 'storm', 'volcano']) {
        this.platformManager.spawnPlatform({ s: 9, y: 92, width: 2.2, type: 'fan', isMainPath: false, biomeId: bId });
        this.platformManager.spawnPlatform({ s: 6, y: 94, width: 2.2, type: 'fan', isCorner: true, cornerIndex: 1, isMainPath: false, biomeId: bId });
      }
      for (const bId of ['awnings', 'industrial', 'volcano']) {
        this.platformManager.spawnPlatform({ s: 15, y: 42, width: 2.2, type: 'fragile_awning', isMainPath: false, biomeId: bId });
        this.platformManager.spawnPlatform({ s: 12, y: 44, width: 2.2, type: 'fragile_awning', isCorner: true, cornerIndex: 1, isMainPath: false, biomeId: bId });
      }
      for (let i = 0; i < BIOMES.length; i++) {
        this.platformManager.spawnPlatform({
          s: 3 + (i % 4) * 6,
          y: BIOMES[i].startHeight + 2,
          width: 3.4,
          type: 'balcony',
          isRest: true,
          isMainPath: false,
        });
      }
      for (const bId of ['balconies', 'awnings', 'industrial', 'neon', 'stratosphere']) {
        this.hazardManager.spawnFallingHazard(3, 5, bId, 40);
      }
      this.hazardManager.spawnBarricade(3, 4, 'industrial');
      this.hazardManager.spawnGiantObstacle(100, []);
      this.collectibleManager.spawnCoin(3, 3);
      for (const pw of ['magnet', 'shield', 'rocket', 'slowmo']) {
        this.collectibleManager.spawnPowerup(3, 5, pw, 3);
      }
      this.particleManager.spawnBounceRing(3, 2, 0xfacc15);
      this.particleManager.spawnCube(0, 2, 0, 0, 1, 0, 0xfacc15, 0.2, 0.5, -10);
      if (this.platformManager.bersaglioMesh) this.platformManager.bersaglioMesh.visible = true;
      if (this.platformManager.fanAirMesh) this.platformManager.fanAirMesh.visible = true;
      if (this.platformManager.wallShadowMesh) this.platformManager.wallShadowMesh.visible = true;
      if (this.furiaAura) this.furiaAura.visible = true;
      if (this.recordLineGroup) this.recordLineGroup.visible = true;
      if (this.cornerRing) this.cornerRing.visible = true;
      if (this.minacciaLava) this.minacciaLava.aggiorna(0, 0, true, 0);
    }

    if (typeof this.renderer.compileAsync === 'function') {
      await this.renderer.compileAsync(this.scene, this.camera);
    } else {
      this.renderer.compile(this.scene, this.camera);
    }

    if (isMenu) {
      if (this.furiaAura) this.furiaAura.visible = false;
      if (this.recordLineGroup) this.recordLineGroup.visible = false;
      if (this.cornerRing) this.cornerRing.visible = false;
      if (this.minacciaLava) this.minacciaLava.nascondi();
      if (this.state === 'menu') this.resetWorld();
    } else {
      // Fuori dalla Home non si creano campioni: si completa il riscaldamento al prossimo ritorno alla Home
      this._riscaldaPendente = true;
    }
    this.precompiledProgramsCount = this.renderer.info.programs ? this.renderer.info.programs.length : 0;
  }

  getBiomeEnvMap(biome) {
    if (!this.envMapCache[biome.id]) {
      const envScene = new THREE.Scene();
      envScene.background = new THREE.Color(biome.skyBottom);
      const topOrb = new THREE.Mesh(
        new THREE.BoxGeometry(10, 4, 10),
        new THREE.MeshBasicMaterial({ color: biome.skyTop })
      );
      topOrb.position.y = 6;
      envScene.add(topOrb);
      const rt = this.pmremGenerator.fromScene(envScene, 0.04);
      topOrb.geometry.dispose();
      topOrb.material.dispose();
      this.envMapCache[biome.id] = rt.texture;
    }
    return this.envMapCache[biome.id];
  }

  setupLights() {
    const hemi = new THREE.HemisphereLight(0xfffbeb, 0x1e293b, 0.95);
    this.scene.add(hemi);
    this.hemiLight = hemi;

    const dir = new THREE.DirectionalLight(0xffffff, 1.15);
    dir.position.set(10, 20, 14);
    dir.castShadow = true;
    dir.shadow.mapSize.set(1024, 1024);
    dir.shadow.camera.left = -14;
    dir.shadow.camera.right = 14;
    dir.shadow.camera.top = 14;
    dir.shadow.camera.bottom = -14;
    dir.shadow.camera.near = 1;
    dir.shadow.camera.far = 60;
    dir.shadow.bias = -0.0005;
    dir.shadow.normalBias = 0.02;
    this.scene.add(dir);
    this.scene.add(dir.target);
    this.dirLight = dir;

    this.skyTopColor = new THREE.Color('#1e3a5f');
    this.skyBottomColor = new THREE.Color('#e09f7d');
    this._tmpSkyTop = new THREE.Color();
    this._tmpSkyBottom = new THREE.Color();
    this._tmpDirColor = new THREE.Color();
    this._tmpVec3 = new THREE.Vector3();
    this._lastSkyTopHex = -1;
    this._lastSkyBottomHex = -1;
    this._lastEnvMap = undefined;
  }

  resetWorld(startY = 0, customSeed = null) {
    this.ricostruisciMondoDa(startY, { preserveRun: false, customSeed });
  }

  ricostruisciMondoDa(startY = 0, { preserveRun = false, cpS = 3.0, customSeed = null } = {}) {
    const seed = preserveRun
      ? ((this.runSeed || 1) ^ Math.imul(Math.round(startY), 2654435761)) >>> 0
      : customSeed !== null
        ? customSeed >>> 0
        : this.forcedSeed !== null
          ? this.forcedSeed >>> 0
          : this.gameMode === 'daily'
            ? dateToSeed('daily_' + getTodayKey(0)) >>> 0
            : (Date.now() ^ (Math.random() * 0xffffffff)) >>> 0;

    if (!preserveRun) {
      this.runSeed = seed;
      this.isBeginnerRun = saveManager.data.stats.gamesPlayed < 2;
      this.hazardRng = mulberry32((seed ^ 0x517cc1b7) >>> 0);
    }

    const minNextCpY = preserveRun ? Math.round(startY / 50) * 50 + 50 : null;
    this.towerBuilder.reset(startY);
    this.platformManager.reset(
      startY,
      seed,
      this.isBeginnerRun,
      preserveRun ? { s: cpS, isRest: true } : null
    );
    this.ambientManager.reset(startY);
    this.hazardManager.reset(seed, startY);
    this.collectibleManager.reset(startY, seed, minNextCpY);
    this.collectibleManager.setFlagsVisible(this.state !== 'menu');
    this.lastBarricadeY = preserveRun ? startY + 10 : Math.max(45, startY + 10);

    // Ricostruisci subito torre, piattaforme e collezionabili attorno al punto di partenza
    this.towerBuilder.ensureGeneratedUpTo(startY + 34, startY - 22);
    this.platformManager.ensureGeneratedUpTo(startY + 34, getBiomeForHeight);
    this.collectibleManager.ensureGeneratedUpTo(
      startY + 34,
      this.platformManager.platforms,
      this.gameMode,
      this.isDebugRun,
      this.maxLives
    );

    const startPlat = this.platformManager.platforms[0] || null;
    if (preserveRun) {
      const abovePlats = this.platformManager.platforms.filter(
        (pl) => !pl.broken && pl.y > startY + 0.5 && pl.y <= startY + 34
      );
      const startBiome = getBiomeForHeight(Math.max(0, Math.floor(startY)));
      const gravBoost = startBiome.gravityScale < 1 ? 1 / Math.sqrt(startBiome.gravityScale) : 1;
      const firstReachable =
        abovePlats.length > 0 && abovePlats[0].y - startY <= 2.95 * gravBoost;
      if (abovePlats.length < 3 || !firstReachable) {
        return false;
      }
    }

    const spawnS = startPlat ? startPlat.s : 3.0;
    const spawnY = startPlat ? startPlat.y + startPlat.topOffset + 0.05 : startY + 0.15;

    this.player = {
      s: spawnS,
      y: spawnY,
      prevS: spawnS,
      prevY: spawnY,
      vs: 0,
      vy: 0,
      facing: 1,
      grounded: true,
      standingPlat: startPlat,
      lastPlatS: spawnS,
      coyoteTimer: 0,
      jumpBuffer: 0,
      attesaPartenza: preserveRun ? 0.35 : 0.4,
      ghiaccioTimer: 0,
      lastLandedPlat: startPlat,
      alRiparo: Boolean(startPlat?.isRest),
      refugeExitTimer: 0,
      lastPlatType: 'balcony',
      cornerKickAvailable: true,
      isBoosted: false,
      invulnTimer: preserveRun ? 2.0 : 0,
      rocketProtected: false,
      squash: 0,
      spin: 0,
    };

    const modeKey = this.getActiveBestKey();
    this.maxLives = getMaxLives(modeKey);
    if (preserveRun) {
      this.lives = Math.min(this.maxLives, 2);
      this.combo = 0;
      this.seriePerfetti = 0;
      this.furiaAttiva = false;
      this.furiaTimer = 0;
      this.lastComboPlatId = null;
      this.lastComboPlatY = startY;
      this.checkpointUsed = true;
      this.checkpointOfferTimer = 0;
      this.pendingCheckpointReason = null;
      this.lavaY = startY - 14;
      this.minacciaAttiva = false;
      if (this.minacciaLava) this.minacciaLava.nascondi();
    } else {
      this.lives = this.maxLives;
      this.runCoins = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.comboBonus = 0;
      this.groundedComboTimer = 0;
      this.perfectLandings = 0;
      this.lastComboPlatId = null;
      this.lastComboPlatY = startY;
      this.totalLandings = 0;
      this.cornerKicksCount = 0;
      this.hadHitThisRun = false;
      this.noHitMeters = 0;
      this.runStartTime = performance.now();
      this.newRecordNotified = false;
      this.recordBurstCount = 0;
      this.recordBurstTimer = 0;
      this.collectedTowerChest = null;
      this.lastCheckpoint = null;
      this.checkpointUsed = false;
      this.checkpointOfferTimer = 0;
      this.pendingCheckpointReason = null;
      this.lavaY = -100;
      this.minacciaAttiva = false;
      this.minacciaAvvisata = false;
      if (this.minacciaLava) this.minacciaLava.nascondi();
      this.gardenTimer = 0;
      this.gardenTriggered = false;
      this.gardenTargetY = this.hazardRng() < 0.35 ? 85 + this.hazardRng() * 90 : -1;
      this.runElapsed = 0;
      this.runFrames = 0;
      this.longFrames = 0;
      this.vitePerse = 0;
      this.seriePerfetti = 0;
      this.serieMaxPerfetti = 0;
      this.missionCheckTimer = 0;
      this._missionRunSnapshot = this._missionRunSnapshot || {
        meters: 0,
        perfectLandings: 0,
        coins: 0,
        cornerKicks: 0,
        noHitMeters: 0,
      };
      if (this.gameMode !== 'zen' && !this.isDebugRun) {
        ensureDailyState();
        this.activeMissions = (saveManager.data.missions?.items || [])
          .filter((m) => m.progress < m.target && m.type !== 'play_games')
          .map((m) => ({
            id: m.id,
            title: m.title,
            type: m.type,
            progress: m.progress,
            target: m.target,
            notified: false,
          }));
      } else {
        this.activeMissions = [];
      }
      this.furiaAttiva = false;
      this.furiaTimer = 0;
      this.furieAttivate = 0;
      this.lastDeathCause = 'caduta';
      this.maxHeight = startY;
      this.visitedBiomes = new Set();
    }

    this.powerups = { magnet: 0, shield: 0, rocket: 0, slowmo: 0 };
    this.renderPlayerS = spawnS;
    this.renderPlayerY = spawnY;
    this.rocketTarget = null;
    this.rocketTargetSearched = false;
    this.rocketRescueUsed = false;

    this.deathTimer = 0;
    this.pendingGameOver = null;
    this.hitStopTimer = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.fovBoost = 0;
    this.camPullback = 0;
    this.camPullbackObiettivo = 0;
    this.codaAvvisi = [];
    this.avvisoCorrentePrio = 0;
    this.streakSpawnTimer = 0;
    this.particleManager.reset();
    if (this.furiaAura) this.furiaAura.visible = false;
    if (this.ui.speedLines) this.ui.speedLines.style.opacity = '0';
    if (this.ui.minacciaBordo) this.ui.minacciaBordo.style.opacity = '0';
    if (this.ui.minacciaDistanza) this.ui.minacciaDistanza.classList.add('hidden');
    if (this.minacciaLava) this.minacciaLava.nascondi();
    this.hudCache.minacciaChipVis = false;
    this.hudCache.minacciaDist = -1;
    this.hudCache.minacciaCritico = false;
    this.hudCache.minacciaOp = 0;
    this.chiudiTuttiGliOverlay();
    if (this.ui.powerupBadge) this.ui.powerupBadge.classList.add('hidden');
    if (this.ui.windBadge) this.ui.windBadge.classList.add('hidden');
    if (this.ui.hazardEdgeBadge) this.ui.hazardEdgeBadge.classList.add('hidden');
    if (this.ui.refugeBadge) this.ui.refugeBadge.classList.add('hidden');
    if (this.ui.comboPill) this.ui.comboPill.classList.add('hidden');
    this.hudCache.meters = -1;
    this.hudCache.best = -1;
    this.hudCache.bestNum = -1;
    this.hudCache.lives = '';
    this.hudCache.coins = -1;
    this.hudCache.combo = -1;
    this.hudCache.powerup = '';
    this.hudCache.wind = '';
    this.hudCache.hazard = '';
    this.hudCache.alRiparo = false;
    if (this.playerMesh) this.playerMesh.visible = true;
    this.cameraY = startY + 2.0;
    this.cameraMaxY = startY + 2.0;
    this.cameraAngle = ANGLE_ZERO + (spawnS / PERIMETER) * Math.PI * 2 + CAMERA_LATERAL_BIAS;
    this.cameraAngVel = 0;
    this.cameraYVel = 0;
    this.smoothVs = 0;
    this.cameraAngVelDeg = 0;
    this.playerVisualYaw = 0;
    if (!preserveRun) {
      this.currentBiomeId = null;
    } else {
      const b = getBiomeForHeight(Math.max(0, Math.floor(startY)));
      this.skyTopColor.set(b.skyTop);
      this.skyBottomColor.set(b.skyBottom);
      this.scene.fog.color.set(b.skyBottom);
    }
    this.bannerTimer = 0;
    this.avvisoCorrentePrio = 0;
    if (this.codaAvvisi) this.codaAvvisi.length = 0;
    if (this.ui.zoneBanner) this.ui.zoneBanner.classList.add('hidden');
    if (!preserveRun && this.ui.tutorialOverlay) this.ui.tutorialOverlay.classList.add('hidden');

    this.syncPlayerMesh(0.016);
    this.updateCamera(0.016, true);
    this.applyBiomeVisuals(Math.max(0, Math.floor(startY)), 1);
    this.updateRecordLine();
    this.updateHUD();
    return true;
  }

  updateRecordLine() {
    if (!this.recordLineGroup) return;
    const bestM = this.getBestMeters();
    if (bestM > 0) {
      this.recordLineGroup.visible = true;
      this.recordLineGroup.position.y = bestM + 0.06;
    } else {
      this.recordLineGroup.visible = false;
    }
  }

  getActiveBestKey() {
    return chiaveRecordPerModalita(this.gameMode);
  }

  getBestMeters() {
    const key = this.getActiveBestKey();
    return saveManager.data.best[key]?.meters || 0;
  }

  getBestScore() {
    const key = this.getActiveBestKey();
    return saveManager.data.best[key]?.score || 0;
  }

  getCurrentScore() {
    return Math.floor(this.maxHeight) * 10 + this.comboBonus + this.runCoins * 5;
  }

  setBestMeters(meters, score = 0, key = this.getActiveBestKey()) {
    if (!saveManager.data.best[key]) saveManager.data.best[key] = { meters: 0, score: 0 };
    if (meters > saveManager.data.best[key].meters) {
      saveManager.data.best[key].meters = meters;
    }
    if (score > saveManager.data.best[key].score) {
      saveManager.data.best[key].score = score;
    }
    this.bestMeters = saveManager.data.best.normal?.meters || 0;
    saveManager.save();
  }

  setDragSensitivity(sens) {
    this.dragSensitivity = ['low', 'medium', 'high'].includes(sens) ? sens : 'medium';
    saveManager.data.settings.dragSensitivity = this.dragSensitivity;
    saveManager.save();
  }

  setCornerKickMode(mode) {
    this.cornerKickMode = mode === 'off' ? 'off' : 'auto';
    saveManager.data.settings.cornerKickMode = this.cornerKickMode;
    saveManager.save();
  }

  chiudiTuttiGliOverlay() {
    for (const el of [
      this.ui.pauseOverlay,
      this.ui.gameoverOverlay,
      this.ui.checkpointOverlay,
      this.ui.rapidaOverlay,
    ]) {
      if (el) {
        el.classList.add('hidden');
        closeDialogFocus(el);
      }
    }
  }

  handleRefugeBlock(hS, domeTop, h) {
    const col = h?.colorHex ?? 0xf59e0b;
    this.particleManager.spawnRefugeImpact(hS, domeTop, col, !isReducedFlashes());
    sound.refugeBlock();
  }

  handleHazardImpact(hS, hY, h) {
    const col = h?.colorHex ?? 0xf59e0b;
    this.particleManager.spawnFragileFragments(hS, hY, col);
  }

  cycleDebugBiome() {
    if (!import.meta.env.DEV) return;
    this.isDebugRun = true;
    const idx = BIOMES.findIndex((b) => b.id === this.currentBiomeId);
    const nextBiome = BIOMES[(idx + 1) % BIOMES.length];
    this.resetWorld(nextBiome.startHeight);
    this.state = 'playing';
    this.collectibleManager.setFlagsVisible(true);
    this.resumeCountdown = 0;
    if (this.ui.homeScreen) this.ui.homeScreen.classList.add('hidden');
    this.chiudiTuttiGliOverlay();
    if (this.ui.countdownBadge) this.ui.countdownBadge.classList.add('hidden');
    if (this.ui.tutorialOverlay) this.ui.tutorialOverlay.classList.add('hidden');
    if (this.ui.hud) this.ui.hud.classList.remove('hidden');
    this.visitedBiomes.add(nextBiome.id);
    sound.zoneUp();
    this.mostraBannerBioma(nextBiome);
  }

  debugTeleportNextRefuge() {
    this.isDebugRun = true;
    const p = this.player;
    let target = this.platformManager.platforms.find((pl) => pl.isRest && !pl.broken && pl.y > p.y + 0.5);
    let ahead = Math.max(this.maxHeight, p.y) + 40;
    let guard = 0;
    while (!target && guard < 10) {
      this.platformManager.ensureGeneratedUpTo(ahead, getBiomeForHeight);
      target = this.platformManager.platforms.find((pl) => pl.isRest && !pl.broken && pl.y > p.y + 0.5);
      ahead += 40;
      guard++;
    }
    if (!target) return null;
    this.towerBuilder.ensureGeneratedUpTo(target.y + 36, target.y - 24);
    this.collectibleManager.ensureGeneratedUpTo(
      target.y + 36,
      this.platformManager.platforms,
      this.gameMode,
      this.isDebugRun,
      this.maxLives
    );
    p.s = target.s;
    p.y = target.y + target.topOffset + 0.05;
    p.vx = 0;
    p.vy = 0;
    p.grounded = true;
    p.standingPlat = target;
    p.lastLandedPlat = target;
    p.alRiparo = true;
    p.refugeExitTimer = 0;
    if (p.y > this.maxHeight) this.maxHeight = p.y;
    const tr = getPerimeterTransform(p.s, 0.78);
    this.cameraAngle = Math.atan2(tr.nx, tr.nz);
    this.cameraY = p.y + 2.4;
    return target;
  }

  setDebugShowRefugeZone(enabled) {
    this.platformManager.setDebugShowRefugeZone(enabled);
  }

  debugSimulateDeathAboveCheckpoint(offsetMeters = 30) {
    if (this.state !== 'playing') {
      this.start();
    }
    this.isDebugRun = true;
    if (!this.lastCheckpoint) {
      this.lastCheckpoint = { s: 3.0, y: 50.2 };
    }
    if (getCoins() < CHECKPOINT_COST) {
      addCoins(CHECKPOINT_COST);
    }
    this.checkpointUsed = false;
    const targetY = this.lastCheckpoint.y + offsetMeters;
    const cullY = targetY - 22;
    this.towerBuilder.ensureGeneratedUpTo(targetY + 36, cullY);
    this.platformManager.ensureGeneratedUpTo(targetY + 36, getBiomeForHeight);
    this.platformManager.update(0.016, this.elapsed, cullY, this.player);
    this.player.y = targetY;
    this.player.prevY = targetY;
    this.renderPlayerY = targetY;
    if (targetY > this.maxHeight) this.maxHeight = targetY;
    this.cameraY = targetY + 1.2;
    this.cameraMaxY = targetY + 1.2;
    this.updateCamera(0.016, true);
    this.gameOver('TEST', `Morte simulata +${offsetMeters} m sopra checkpoint`, 'test');
  }

  clearInputs() {
    this.input.left = false;
    this.input.right = false;
    this.drag.pointerId = null;
    this.drag.ratio = 0;
    if (this.ui.thumbIndicator) this.ui.thumbIndicator.classList.add('hidden');
  }

  pause() {
    if (this.state !== 'playing' && this.state !== 'countdown') return;
    this.state = 'paused';
    this._inizioPausa = performance.now();
    this.resumeCountdown = 0;
    this.clearInputs();
    sound.pauseSound();
    sound.setMusicState({ mode: 'paused' });
    if (this.ui.countdownBadge) this.ui.countdownBadge.classList.add('hidden');
    if (this.ui.pauseSub) {
      const best = this.getBestMeters();
      const quota = Math.floor(this.maxHeight);
      this.ui.pauseSub.textContent = best > 0 ? `Sei a ${quota} m · record ${best} m` : `Sei a ${quota} m`;
    }
    this.mostraMissioneInPausa();
    if (this.ui.pauseOverlay) {
      this.ui.pauseOverlay.classList.remove('hidden');
      openDialogFocus(this.ui.pauseOverlay, this.ui.pauseOverlay.querySelector('#resume-btn'));
      adattaTesti(this.ui.pauseOverlay);
    }
    this.salvaPartitaSospesa();
  }

  // In pausa ricorda la missione più vicina al traguardo, contando anche questa partita
  mostraMissioneInPausa() {
    const box = this.ui.pauseMissione;
    if (!box) return;
    const valida = this.activeMissions?.length > 0 && !this.isDebugRun && this.gameMode !== 'zen';
    let scelta = null;
    let migliore = -1;
    let progresso = 0;
    if (valida) {
      const snap = this._missionRunSnapshot;
      const hMeters = Math.floor(this.maxHeight);
      snap.meters = hMeters;
      snap.perfectLandings = this.perfectLandings;
      snap.coins = this.runCoins;
      snap.cornerKicks = this.cornerKicksCount;
      snap.noHitMeters = this.hadHitThisRun ? this.noHitMeters : hMeters;
      for (let i = 0; i < this.activeMissions.length; i++) {
        const m = this.activeMissions[i];
        if (m.claimed) continue;
        const p = nuovoProgressoMissione(m, snap);
        if (p >= m.target) continue;
        const quota = p / m.target;
        if (quota > migliore) {
          migliore = quota;
          scelta = m;
          progresso = p;
        }
      }
    }
    box.classList.toggle('hidden', !scelta);
    if (!scelta) return;
    this.ui.pauseMissioneTitolo.textContent = scelta.title;
    this.ui.pauseMissioneStato.textContent = `${progresso} / ${scelta.target}`;
    this.ui.pauseMissioneFill.style.width = `${Math.round(migliore * 100)}%`;
  }

  // Scrive i progressi della partita in corso: se il sistema chiude l'app non si perdono
  salvaPartitaSospesa() {
    if (this.isDebugRun) return;
    if (this.state !== 'playing' && this.state !== 'paused' && this.state !== 'countdown') return;
    const meters = Math.floor(this.maxHeight);
    const durationSec = (performance.now() - this.runStartTime) / 1000;
    if (meters < 10 && durationSec < 10) return; // partita a vuoto: niente da recuperare
    saveManager.data.pendingRun = {
      meters,
      coins: this.runCoins,
      maxCombo: this.maxCombo,
      mode: this.gameMode,
      durationSec,
      ts: Date.now(),
      score: this.getCurrentScore() * (this.gameMode === 'suddendeath' ? 2 : 1),
      perfectLandings: this.perfectLandings,
      totalLandings: this.totalLandings,
      cornerKicks: this.cornerKicksCount,
      noHitMeters: this.hadHitThisRun ? this.noHitMeters : meters,
      visitedBiomes: Array.from(this.visitedBiomes),
    };
    saveManager.save();
  }

  azzeraPartitaSospesa() {
    if (!saveManager.data.pendingRun) return;
    saveManager.data.pendingRun = null;
    saveManager.save();
  }

  // All'avvio: registra la partita interrotta dalla chiusura dell'app (una sola volta).
  // Ritorna { meters, coins } oppure null se non c'era nulla di recente da recuperare.
  recuperaPartitaSospesa() {
    const p = saveManager.data.pendingRun;
    if (!p) return null;
    // Azzerata subito (anche in memoria): una partita registrata non si registra due volte
    saveManager.data.pendingRun = null;
    const SETTE_GIORNI_MS = 7 * 24 * 60 * 60 * 1000;
    const eta = Date.now() - (Number(p.ts) || 0);
    const meters = Math.floor(Number(p.meters));
    if (!Number.isFinite(meters) || meters < 0 || !(eta >= 0 && eta < SETTE_GIORNI_MS)) {
      saveManager.save();
      return null;
    }
    const gameMode = ['suddendeath', 'zen', 'daily'].includes(p.mode) ? p.mode : 'standard';
    const num = (v) => (Number.isFinite(Number(v)) ? Math.max(0, Number(v)) : 0);
    const r = {
      meters,
      score: num(p.score) || meters * 10,
      coins: Math.floor(num(p.coins)),
      maxCombo: Math.floor(num(p.maxCombo)),
      perfectLandings: Math.floor(num(p.perfectLandings)),
      totalLandings: Math.floor(num(p.totalLandings)),
      cornerKicks: Math.floor(num(p.cornerKicks)),
      noHitMeters: Math.floor(num(p.noHitMeters)),
      visitedBiomes: Array.isArray(p.visitedBiomes) ? p.visitedBiomes : [],
      durationSec: num(p.durationSec),
      gameMode,
      bestKey: chiaveRecordPerModalita(gameMode),
      isDebugRun: false,
    };
    const res = this._registraProgressi(r, true);
    saveManager.save();
    return { meters, coins: res.bonusCoins };
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'countdown';
    // Pausa breve (< 10 s): ripresa in 1,5 s; pausa lunga: 3 s
    const durataPausaMs = performance.now() - (this._inizioPausa || 0);
    this.resumeCountdown = durataPausaMs < 10000 ? 1.5 : 3.0;
    this.lastTime = performance.now();
    this.lastCountdownSec = Math.ceil(this.resumeCountdown);
    sound.resumeSound();
    sound.countdownBeep(false);
    this.chiudiTuttiGliOverlay();
    if (this.ui.countdownBadge) {
      this.ui.countdownBadge.textContent = String(Math.ceil(this.resumeCountdown));
      this.ui.countdownBadge.classList.remove('hidden');
    }
    this.azzeraPartitaSospesa();
  }

  start(modeOverride = null, seedOverride = null) {
    // Una partita lanciata dentro un'altra (es. "Rivedi tutorial" dalla pausa) registra quella in corso
    if (this.state === 'playing' || this.state === 'paused' || this.state === 'countdown') {
      this.finalizeAbandonedRun();
    }
    resetDialogStack();
    sound.ensureContext();
    if (modeOverride) this.gameMode = modeOverride;
    this.forcedSeed = seedOverride;
    this.isDebugRun = false;
    this.resetWorld();
    if (this.gameMode !== 'zen') {
      const ch = ensureChestState();
      this.consumedPendingBoosts = { shield: false, magnet: false };
      if (ch.pendingBoosts?.shield > 0) {
        ch.pendingBoosts.shield -= 1;
        this.consumedPendingBoosts.shield = true;
        this.powerups.shield = Math.max(this.powerups.shield, 12);
        saveManager.save();
      }
      if (ch.pendingBoosts?.magnet > 0) {
        ch.pendingBoosts.magnet -= 1;
        this.consumedPendingBoosts.magnet = true;
        this.powerups.magnet = Math.max(this.powerups.magnet, 18);
        saveManager.save();
      }
    } else {
      this.consumedPendingBoosts = { shield: false, magnet: false };
    }
    if (this.ui.gameShell) {
      this.ui.gameShell.scrollLeft = 0;
      this.ui.gameShell.scrollTop = 0;
    }
    const serie = markPlayedToday();
    this.state = 'playing';
    this.collectibleManager.setFlagsVisible(true);
    this.resumeCountdown = 0;
    if (this.ui.homeScreen) this.ui.homeScreen.classList.add('hidden');
    this.chiudiTuttiGliOverlay();
    if (this.ui.countdownBadge) this.ui.countdownBadge.classList.add('hidden');
    if (this.ui.confettiLayer) this.ui.confettiLayer.classList.add('hidden');
    this.ui.hud.classList.remove('hidden');
    if (serie && serie.bonus > 0) {
      const giorni = `${serie.streak} ${serie.streak === 1 ? 'giorno' : 'giorni'}`;
      this.notificaInPartita(
        `Serie di ${giorni}`,
        `+${serie.bonus} monete`,
        1,
        'avviso',
        `Serie di ${giorni}: +${serie.bonus} monete`,
        2000
      );
    }
    traccia('partita_inizio', {
      modalita: this.gameMode,
      numeroPartita: (saveManager.data.stats?.gamesPlayed || 0) + 1,
      principiante: Boolean(this.isBeginnerRun),
    });
  }

  goToHome() {
    this.finalizeAbandonedRun();
    this.azzeraPartitaSospesa();
    sound.setMusicState({ mode: 'home' });
    this.clearInputs();
    this.state = 'menu';
    this.collectibleManager.setFlagsVisible(false);
    this.resetWorld(0);
    if (this.ui.hud) this.ui.hud.classList.add('hidden');
    this.chiudiTuttiGliOverlay();
    if (this.ui.zoneBanner) this.ui.zoneBanner.classList.add('hidden');
    if (this.ui.windBadge) this.ui.windBadge.classList.add('hidden');
    if (this.ui.hazardEdgeBadge) this.ui.hazardEdgeBadge.classList.add('hidden');
    if (this.ui.refugeBadge) this.ui.refugeBadge.classList.add('hidden');
    if (this.ui.powerupBadge) this.ui.powerupBadge.classList.add('hidden');
    if (this.ui.tutorialOverlay) this.ui.tutorialOverlay.classList.add('hidden');
    if (this.ui.homeScreen) this.ui.homeScreen.classList.remove('hidden');
    if (this._riscaldaPendente && !this._precompilando) {
      this._riscaldaPendente = false;
      this.precompileShaders();
    }
    this.onReturnHome?.();
    svuota();
  }

  // Monete utilizzabili per continuare: salvadanaio + monete raccolte in questa partita
  moneteDisponibiliPerContinuare() {
    return getCoins() + this.runCoins;
  }

  offerCheckpoint(title, desc, causa = 'caduta') {
    this.state = 'checkpoint_offer';
    this.pendingCheckpointReason = { title, desc, causa };
    this.clearInputs();
    sound.setMusicState({ mode: 'paused' });
    if (this.ui.checkpointTitle) {
      const cpMeters = Math.max(50, Math.round(this.lastCheckpoint.y / 50) * 50);
      this.ui.checkpointTitle.textContent = `CONTINUA DA ${cpMeters} m?`;
    }
    if (this.ui.checkpointPayBtn) {
      const canAfford = this.moneteDisponibiliPerContinuare() >= CHECKPOINT_COST;
      this.ui.checkpointPayBtn.disabled = !canAfford;
      this.ui.checkpointPayBtn.previousElementSibling?.classList.add('hidden');
      if (this.ui.checkpointCostLabel) {
        this.ui.checkpointCostLabel.textContent = `${CHECKPOINT_COST}`;
      }
    }
    if (this.ui.checkpointAdBtn) {
      this.ui.checkpointAdBtn.classList.toggle('hidden', !ADS_ENABLED);
    }
    // Anello che si svuota: allo scadere la scelta vale come "No" (il tempo si ferma se l'app va in secondo piano)
    this.cpTempoRestante = TEMPO_SECONDA_CHANCE;
    this._cpPassoAnello = -1;
    this.aggiornaAnelloCheckpoint();
    this.ui.tutorialOverlay?.classList.add('hidden');
    if (this.ui.checkpointOverlay) {
      this.ui.checkpointOverlay.classList.remove('hidden');
      openDialogFocus(this.ui.checkpointOverlay, this.ui.checkpointPayBtn);
      adattaTesti(this.ui.checkpointOverlay);
    }
  }

  // Il DOM dell'anello si tocca solo quando cambia il passo (120 passi in tutto)
  aggiornaAnelloCheckpoint() {
    const fill = this.ui.checkpointRingFill;
    if (!fill) return;
    const frazione = Math.max(0, this.cpTempoRestante / TEMPO_SECONDA_CHANCE);
    const passo = Math.ceil(frazione * 120);
    if (passo === this._cpPassoAnello) return;
    this._cpPassoAnello = passo;
    fill.style.strokeDashoffset = String(CIRCONFERENZA_ANELLO * (1 - passo / 120));
  }

  acceptCheckpointContinue() {
    if (this.state !== 'checkpoint_offer' || !this.lastCheckpoint) return;
    if (this.moneteDisponibiliPerContinuare() < CHECKPOINT_COST) return;

    const cpS = this.lastCheckpoint.s;
    const cpTopY = this.lastCheckpoint.y;
    const baseY = Math.max(0, cpTopY - 0.2);

    const ok = this.ricostruisciMondoDa(baseY, { preserveRun: true, cpS });
    if (!ok) {
      this.declineCheckpointContinue();
      return;
    }

    // Si pagano prima le monete della partita, poi il salvadanaio
    const dallaPartita = Math.min(this.runCoins, CHECKPOINT_COST);
    const dalSalvadanaio = CHECKPOINT_COST - dallaPartita;
    if (dalSalvadanaio > 0 && !spendCoins(dalSalvadanaio)) return;
    this.runCoins -= dallaPartita;
    traccia('continua', { offerta: true, accettata: true });
    this.state = 'playing';
    this.collectibleManager.setFlagsVisible(true);
    this.updateHUD();
    sound.checkpointContinue();
  }

  declineCheckpointContinue() {
    if (this.state !== 'checkpoint_offer') return;
    this.chiudiTuttiGliOverlay();
    const reason = this.pendingCheckpointReason || {};
    traccia('continua', { offerta: true, accettata: false });
    this.checkpointUsed = true;
    this.state = 'playing';
    this.gameOver(reason.title, reason.desc, reason.causa || 'caduta');
  }

  gameOver(
    title = 'CADUTO!',
    desc = 'Sei caduto giù dalla torre. Riprova a salire ancora più in alto!',
    causa = 'caduta'
  ) {
    if (this.state === 'dying' || this.state === 'gameover' || this.state === 'checkpoint_offer') return;
    if (
      !this.checkpointUsed &&
      this.lastCheckpoint &&
      this.moneteDisponibiliPerContinuare() >= CHECKPOINT_COST &&
      this.gameMode !== 'suddendeath' &&
      this.gameMode !== 'zen' &&
      this.ui.checkpointOverlay
    ) {
      this.offerCheckpoint(title, desc, causa);
      return;
    }
    this.lastDeathCause = causa;
    this.gameOverTimestamp = performance.now();
    this.state = 'dying';
    this.deathTimer = 0.6;
    this.pendingGameOver = { title, desc };
    this.clearInputs();
    sound.setMusicState({ mode: 'paused' });
    this.player.vy = 6.5;
    this.player.grounded = false;
    this.player.spin = Math.PI * 4;
    this.player.invulnTimer = 0;
    if (this.playerMesh) this.playerMesh.visible = true;
    if (this.cornerRing) this.cornerRing.visible = false;
    if (this.ui.speedLines) this.ui.speedLines.style.opacity = '0';
    if (this.ui.minacciaBordo) this.ui.minacciaBordo.style.opacity = '0';
    if (this.ui.minacciaDistanza) this.ui.minacciaDistanza.classList.add('hidden');
    if (this.minacciaLava) this.minacciaLava.nascondi();
    sound.gameOver();
  }

  // Fotografia della partita in corso: contiene tutto ciò che serve a registrarla (anche dopo un riavvio)
  _istantaneaPartita() {
    return {
      meters: Math.floor(this.maxHeight),
      score: this.getCurrentScore() * (this.gameMode === 'suddendeath' ? 2 : 1),
      coins: this.runCoins,
      maxCombo: this.maxCombo,
      perfectLandings: this.perfectLandings,
      totalLandings: this.totalLandings,
      cornerKicks: this.cornerKicksCount,
      noHitMeters: this.hadHitThisRun ? this.noHitMeters : Math.floor(this.maxHeight),
      visitedBiomes: Array.from(this.visitedBiomes),
      durationSec: (performance.now() - this.runStartTime) / 1000,
      gameMode: this.gameMode,
      bestKey: this.getActiveBestKey(),
      isDebugRun: this.isDebugRun,
    };
  }

  // Logica unica di registrazione (record, monete, bauli, missioni, statistiche): usata da
  // commitRunProgress (fine/abbandono) e da recuperaPartitaSospesa (chiusura forzata dell'app).
  _registraProgressi(r, abandoned) {
    const chiave = r.bestKey;
    const prevBestMeters = saveManager.data.best[chiave]?.meters || 0;
    const prevBestScore = saveManager.data.best[chiave]?.score || 0;

    let bonusCoins = 0;
    if (!r.isDebugRun) {
      bonusCoins = Math.round(r.coins * getCoinBonusMultiplier());
      if (r.gameMode === 'zen') {
        bonusCoins = Math.round(bonusCoins * 0.25);
      }
      if (bonusCoins > 0) addCoins(bonusCoins);
    }

    if (!r.isDebugRun && (r.meters > prevBestMeters || r.score > prevBestScore)) {
      this.setBestMeters(Math.max(r.meters, prevBestMeters), Math.max(r.score, prevBestScore), chiave);
    }

    // Partita a vuoto (abbandonata subito): non conta per missioni, traguardi e statistiche
    const aVuoto = abandoned && r.durationSec < 10 && r.meters < 10;
    const progressRes = aVuoto
      ? { completedMissions: [], unlockedAchievements: [] }
      : recordRunProgress({
          meters: r.meters,
          score: r.score,
          coins: r.coins,
          maxCombo: r.maxCombo,
          perfectLandings: r.perfectLandings,
          totalLandings: r.totalLandings,
          cornerKicks: r.cornerKicks,
          noHitMeters: r.noHitMeters,
          visitedBiomes: r.visitedBiomes,
          durationSec: r.durationSec,
          mode: chiave,
          gameMode: r.gameMode,
          isDebugRun: r.isDebugRun,
        });

    let chestProgress = null;
    const awardedChests = [];
    if (!r.isDebugRun && r.gameMode !== 'zen') {
      chestProgress = addUnlockMeters(r.meters);
      const msAwards = checkAndAwardHeightMilestones(chiave, r.meters);
      awardedChests.push(...msAwards);

      // Un baule al giorno (chestAwardedDate); il punteggio ufficiale resta il primo tentativo
      if (r.gameMode === 'daily' && r.meters >= 60) {
        const today = getTodayKey(0);
        const dc = saveManager.data.dailyChallenge;
        if (dc.chestAwardedDate !== today) {
          dc.chestAwardedDate = today;
          saveManager.save();
          const res = awardChest('argento');
          if (res) awardedChests.push(res);
        }
      }
    }
    return { prevBestMeters, bonusCoins, progressRes, chestProgress, awardedChests };
  }

  commitRunProgress(abandoned = false) {
    const r = this._istantaneaPartita();
    const meters = r.meters;
    const totalScore = r.score;
    const durationSec = r.durationSec;

    // La partita sta per essere registrata: da qui in poi non deve più risultare sospesa
    const eraSospesa = Boolean(saveManager.data.pendingRun);
    saveManager.data.pendingRun = null;

    if (abandoned && durationSec < 5 && this.consumedPendingBoosts) {
      const ch = ensureChestState();
      let refunded = false;
      if (this.consumedPendingBoosts.shield) {
        ch.pendingBoosts.shield = (ch.pendingBoosts.shield || 0) + 1;
        refunded = true;
      }
      if (this.consumedPendingBoosts.magnet) {
        ch.pendingBoosts.magnet = (ch.pendingBoosts.magnet || 0) + 1;
        refunded = true;
      }
      this.consumedPendingBoosts = { shield: false, magnet: false };
      if (refunded) saveManager.save();
    }

    const { prevBestMeters, bonusCoins, progressRes, chestProgress, awardedChests } =
      this._registraProgressi(r, abandoned);
    if (eraSospesa) saveManager.save();

    if (typeof this.onRunFinished === 'function') {
      this.onRunFinished({
        meters,
        score: totalScore,
        coins: bonusCoins,
        maxCombo: this.maxCombo,
        biomeId: this.currentBiomeId,
        mode: this.getActiveBestKey(),
        gameMode: this.gameMode,
        gameSpeed: saveManager.data.settings.gameSpeed || 1,
        isDebugRun: this.isDebugRun,
        abandoned,
        runElapsed: this.runElapsed,
        progressRes,
        chestProgress,
        awardedChests,
      });
    }

    const fpsMedio = this.runElapsed > 0.2 ? Math.round(this.runFrames / this.runElapsed) : 0;
    traccia('partita_fine', {
      modalita: this.gameMode,
      metri: meters,
      punteggio: totalScore,
      durataS: Number(this.runElapsed.toFixed(1)),
      bioma: this.currentBiomeId,
      causa: abandoned ? 'abbandono' : this.lastDeathCause || 'caduta',
      abbandonata: Boolean(abandoned),
      continuata: Boolean(this.checkpointUsed),
      perfetti: this.perfectLandings,
      comboMax: this.maxCombo,
      serieMaxPerfetti: this.serieMaxPerfetti || 0,
      furieAttivate: this.furieAttivate || 0,
      calciSpigolo: this.cornerKicksCount,
      monete: this.runCoins,
      vitePerse: this.vitePerse || 0,
      atterraggi: this.totalLandings,
      frameLunghi: this.longFrames || 0,
      fpsMedio,
      qualita: this.graphicsQuality,
      giorniDallaPrimaApertura: getGiorniDallaPrimaApertura(),
    });
    svuota();

    return { meters, totalScore, prevBestMeters, bonusCoins, progressRes, awardedChests };
  }

  finalizeAbandonedRun() {
    if (
      this.state !== 'playing' &&
      this.state !== 'paused' &&
      this.state !== 'countdown' &&
      this.state !== 'dying' &&
      this.state !== 'checkpoint_offer'
    ) {
      return;
    }
    this.lastDeathCause = 'abbandono';
    this.commitRunProgress(true);
    this.azzeraPartitaSospesa();
    this.state = 'menu';
  }

  finishGameOver(title, desc) {
    this.state = 'gameover';
    // Blocco anti tocco accidentale di 300 ms da quando la scheda compare (Invio qui, RIPROVA in
    // main.js). gameOverTimestamp resta il momento della morte, usato dalla telemetria.
    this.schedaFinePartitaTs = performance.now();
    this.clearInputs();
    const { meters, totalScore, prevBestMeters, bonusCoins, progressRes, awardedChests } =
      this.commitRunProgress(false);
    this.azzeraPartitaSospesa();
    const isNewRecord = !this.isDebugRun && prevBestMeters > 0 && meters > prevBestMeters;
    const hasChest = (awardedChests && awardedChests.length > 0) || Boolean(this.collectedTowerChest);
    const hasProgress =
      (progressRes?.completedMissions?.length || 0) > 0 ||
      (progressRes?.unlockedAchievements?.length || 0) > 0;
    const isPartitaBreve =
      varianti.ripartenzaRapida &&
      meters < 20 &&
      !isNewRecord &&
      !hasChest &&
      !hasProgress &&
      this.gameMode !== 'daily' &&
      this.ui.rapidaOverlay;

    if (isPartitaBreve) {
      this.chiudiTuttiGliOverlay();
      if (this.ui.rapidaHeight) this.ui.rapidaHeight.textContent = `${meters} m`;
      this.rapidaShownAt = performance.now();
      this.ui.rapidaOverlay.classList.remove('hidden');
      openDialogFocus(this.ui.rapidaOverlay, this.ui.rapidaRetryBtn);
      this.nascondiHudFinePartita();
      return;
    }

    if (this.ui.overlayTitle) this.ui.overlayTitle.textContent = title;
    if (this.ui.gameoverReason) this.ui.gameoverReason.textContent = desc || 'Caduto';
    if (this.ui.finalScore) this.ui.finalScore.textContent = totalScore.toLocaleString('it-IT');
    if (this.ui.finalRecordGap) {
      const gap = prevBestMeters - meters;
      this.ui.finalRecordGap.textContent = this.isDebugRun
        ? 'Prova: record invariato'
        : isNewRecord
        ? 'Nuovo record!'
        : prevBestMeters === 0 && meters > 0
          ? `Primo record: ${meters} m`
          : gap > 0
            ? `Al record mancavano ${gap} m`
            : 'Pari al tuo record!';
    }
    if (this.ui.finalRecordCard) {
      const pieno = isNewRecord || prevBestMeters === 0 || meters >= prevBestMeters;
      this.ui.finalRecordCard.classList.toggle('nuovo', isNewRecord || (prevBestMeters === 0 && meters > 0));
      if (this.ui.finalRecordFill) {
        const pct = pieno ? 100 : Math.round((meters / prevBestMeters) * 100);
        // Parte da 0 e si riempie: la distanza dal record si vede, non si legge soltanto
        this.ui.finalRecordFill.style.transition = 'none';
        this.ui.finalRecordFill.style.width = '0%';
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            this.ui.finalRecordFill.style.transition = '';
            this.ui.finalRecordFill.style.width = `${pct}%`;
          });
        });
      }
    }

    // Conteggio altezza 0 -> meters in 0,6s (disattivato se reducedMotion)
    if (this.ui.finalHeight) {
      const scriviAltezza = (n) => {
        this.ui.finalHeight.innerHTML = `${n}<span> m</span>`;
      };
      if (saveManager.data.settings.reducedMotion || meters === 0) {
        scriviAltezza(meters);
      } else {
        const countStart = performance.now();
        const countDur = 600;
        const stepCount = (nowTs) => {
          const t = Math.min(1, (nowTs - countStart) / countDur);
          const eased = 1 - Math.pow(1 - t, 3);
          scriviAltezza(Math.round(meters * eased));
          if (t < 1 && this.state === 'gameover') requestAnimationFrame(stepCount);
          else scriviAltezza(meters);
        };
        requestAnimationFrame(stepCount);
      }
    }

    // Coriandoli leggeri per nuovo record
    if (isNewRecord && !saveManager.data.settings.reducedMotion) {
      this.triggerConfetti();
    } else if (this.ui.confettiLayer) {
      this.ui.confettiLayer.classList.add('hidden');
    }

    if (this.ui.finalBest) this.ui.finalBest.textContent = `${this.getBestMeters()} m`;
    if (this.ui.finalCoinsRow) {
      this.ui.finalCoinsRow.innerHTML = `${icon('coin')} <span>+${bonusCoins}</span>`;
    }
    if (this.ui.finalMissionsSummary) {
      // Una spunta per ogni missione del giorno: piena se completata, con un lampo se in questa partita
      const completate = progressRes?.completedMissions || [];
      const items = saveManager.data.missions?.items || [];
      const fatte = items.filter((m) => m.claimed || m.progress >= m.target).length;
      this.ui.finalMissionsSummary.innerHTML = items
        .map((m) => {
          const fatta = m.claimed || m.progress >= m.target;
          const nuova = completate.some((c) => c.id === m.id);
          return `<span class="mission-tick ${fatta ? 'on' : ''} ${nuova ? 'nuova' : ''}">${fatta ? icon('check') : ''}</span>`;
        })
        .join('');
      this.ui.finalMissionsSummary.setAttribute('aria-label', `Missioni completate: ${fatte} su ${items.length}`);
      this.ui.finalMissionsSummary.setAttribute('role', 'img');
    }
    if (this.ui.finalCombo) this.ui.finalCombo.textContent = `×${Math.max(1, this.maxCombo)}`;
    if (this.ui.finalMode) {
      const modeLabel =
        this.gameMode === 'suddendeath'
          ? '1 Vita ×2'
          : this.gameMode === 'zen'
            ? 'Zen'
            : this.gameMode === 'daily'
              ? 'Sfida del giorno'
              : 'Normale';
      this.ui.finalMode.textContent = modeLabel;
    }
    if (this.ui.hud) this.ui.hud.classList.add('hidden');
    if (this.ui.gameoverOverlay) {
      this.ui.gameoverOverlay.classList.remove('hidden');
      openDialogFocus(this.ui.gameoverOverlay, this.ui.gameoverOverlay.querySelector('#retry-btn'));
      adattaTesti(this.ui.gameoverOverlay);
    }
    this.nascondiHudFinePartita();
  }

  // Nasconde HUD, banner, badge e tutorial a fine partita (anche nella ripartenza rapida)
  nascondiHudFinePartita() {
    if (this.ui.hud) this.ui.hud.classList.add('hidden');
    if (this.ui.zoneBanner) this.ui.zoneBanner.classList.add('hidden');
    this.bannerTimer = 0;
    this.avvisoCorrentePrio = 0;
    if (this.ui.windBadge) this.ui.windBadge.classList.add('hidden');
    if (this.ui.hazardEdgeBadge) this.ui.hazardEdgeBadge.classList.add('hidden');
    if (this.ui.refugeBadge) this.ui.refugeBadge.classList.add('hidden');
    if (this.ui.powerupBadge) this.ui.powerupBadge.classList.add('hidden');
    if (this.ui.tutorialOverlay) this.ui.tutorialOverlay.classList.add('hidden');
  }

  handleResize() {
    const shell = this.canvas.parentElement;
    if (shell) {
      shell.scrollLeft = 0;
      shell.scrollTop = 0;
    }
    const rotateOverlay = document.getElementById('rotate-overlay');
    if (rotateOverlay) {
      const isShortLandscape = window.innerHeight < 500 && window.innerWidth > window.innerHeight;
      rotateOverlay.classList.toggle('hidden', !isShortLandscape);
      if (isShortLandscape && (this.state === 'playing' || this.state === 'countdown')) {
        this.pause();
      }
    }
    const width = shell.clientWidth;
    const height = shell.clientHeight;
    if (!width || !height) return;

    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  bindInputs() {
    window.addEventListener('blur', () => {
      this.clearInputs();
      if (this.state === 'playing') this.pause();
    });

    document.addEventListener('visibilitychange', () => {
      this.clearInputs();
      if (document.hidden) {
        if (this.state === 'playing' || this.state === 'countdown') this.pause();
        else if (this.state === 'paused') this.salvaPartitaSospesa();
        sound.suspend();
      } else {
        sound.resume();
        if (!this._loopActive) {
          this._loopActive = true;
          this.lastTime = performance.now();
          requestAnimationFrame(this.loop);
        }
      }
    });

    window.addEventListener('keydown', (e) => {
      if (this.isPanelOpen()) return;

      if (e.code === 'KeyP' && !e.repeat) {
        if (this.state === 'playing') {
          this.pause();
          return;
        }
        if (this.state === 'paused') {
          this.resume();
          return;
        }
      }

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.input.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.input.right = true;
      if (e.code === 'Enter' && (this.state === 'menu' || this.state === 'gameover')) {
        if (e.target && e.target.tagName === 'BUTTON') return;
        if (this.state === 'gameover' && performance.now() - this.schedaFinePartitaTs < 300) {
          return;
        }
        // Nella sfida del giorno si riparte con lo stesso seed (come RIPROVA)
        if (this.gameMode === 'daily') {
          this.start('daily', dateToSeed('daily_' + getTodayKey(0)));
        } else {
          this.start();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.input.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.input.right = false;
    });

    // Trascinamento relativo reattivo sul canvas (touch e mouse)
    const getMaxDragDx = () =>
      this.dragSensitivity === 'low' ? 38 : this.dragSensitivity === 'high' ? 18 : 26;

    const updateThumbIndicator = (x, y, ratio) => {
      if (!this.ui.thumbIndicator) return;
      const rect = this.canvas.getBoundingClientRect();
      this.ui.thumbIndicator.style.left = `${x - rect.left}px`;
      this.ui.thumbIndicator.style.top = `${y - rect.top}px`;
      if (this.ui.thumbArrow) {
        this.ui.thumbArrow.textContent =
          Math.abs(ratio) < 0.05 ? '•' : ratio > 0 ? '▶' : '◀';
      }
      this.ui.thumbIndicator.classList.remove('hidden');
    };

    if (import.meta.env.DEV) {
      window.addEventListener('pointerdown', () => {
        if (this.state === 'playing' && this.canvas.inert) {
          console.error('[a11y] canvas.inert è true durante playing! Pila dialoghi:', getDialogStackIds());
        }
      });
    }

    // Adotta un puntatore come dito di guida (usata da pointerdown e, se il dito era già giù, da pointermove)
    const adottaPuntatore = (e) => {
      this.drag.pointerId = e.pointerId;
      this.drag.anchorX = e.clientX;
      this.drag.ratio = 0;
      if (this.canvas.setPointerCapture) {
        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch {
          // Ignora
        }
      }
      updateThumbIndicator(e.clientX, e.clientY, 0);
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.state !== 'playing') return;
      e.preventDefault();
      if (this.drag.pointerId === null) adottaPuntatore(e);
    });

    this.canvas.addEventListener('pointermove', (e) => {
      if (this.drag.pointerId === null) {
        // Dito già giù prima di entrare in partita (ripresa, ripartenza rapida) o secondo dito che subentra
        if (this.state === 'playing' && (e.pointerType === 'touch' || (e.buttons & 1))) {
          e.preventDefault();
          adottaPuntatore(e);
        }
        return;
      }
      if (e.pointerId !== this.drag.pointerId) return;
      e.preventDefault();
      const maxDx = getMaxDragDx();
      let dx = e.clientX - this.drag.anchorX;
      // Riancora subito a maxDx così invertire direzione è istantaneo (zero delay)
      if (Math.abs(dx) > maxDx) {
        this.drag.anchorX = e.clientX - Math.sign(dx) * maxDx;
        dx = e.clientX - this.drag.anchorX;
      }
      const absDx = Math.abs(dx);
      if (absDx <= 3) {
        this.drag.ratio = 0;
      } else {
        const norm = Math.min(1, (absDx - 3) / Math.max(1, maxDx - 3));
        this.drag.ratio = Math.sign(dx) * Math.pow(norm, 0.8);
      }
      updateThumbIndicator(e.clientX, e.clientY, this.drag.ratio);
    });

    const endDrag = (e) => {
      if (e.pointerId !== this.drag.pointerId) return;
      this.drag.pointerId = null;
      this.drag.ratio = 0;
      if (this.ui.thumbIndicator) this.ui.thumbIndicator.classList.add('hidden');
    };
    this.canvas.addEventListener('pointerup', endDrag);
    this.canvas.addEventListener('pointercancel', endDrag);
    this.canvas.addEventListener('lostpointercapture', endDrag);
  }

  isPanelOpen() {
    const modal = document.getElementById('modal-overlay');
    if (modal && !modal.classList.contains('hidden')) return true;
    const chest = document.getElementById('chest-open-overlay');
    if (chest && !chest.classList.contains('hidden')) return true;
    return false;
  }

  vibrate(ms) {
    const lvl = saveManager.data.settings.vibrationLevel || (saveManager.data.settings.vibration ? 'high' : 'off');
    if (lvl === 'off') return;
    const factor = lvl === 'low' ? 0.5 : 1;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
      if (Array.isArray(ms)) {
        navigator.vibrate(ms.map((v) => Math.max(5, Math.round(v * factor))));
      } else {
        navigator.vibrate(Math.max(5, Math.round(ms * factor)));
      }
    }
  }

  triggerConfetti() {
    if (isReducedMotion() || !this.ui.confettiLayer) return;
    const colors = ['#facc15', '#38bdf8', '#f472b6', '#4ade80', '#fb923c'];
    let html = '';
    for (let i = 0; i < 24; i++) {
      const left = Math.round((i / 24) * 100 + (Math.random() * 4 - 2));
      const delay = (Math.random() * 0.45).toFixed(2);
      const col = colors[i % colors.length];
      html += `<span class="confetti-piece" style="left:${left}%;background:${col};animation-delay:${delay}s"></span>`;
    }
    this.ui.confettiLayer.innerHTML = html;
    this.ui.confettiLayer.classList.remove('hidden');
  }

  mostraComboCallout(testo, isBig = false) {
    const el = this.ui.comboCallout;
    if (!el) return;
    el.textContent = testo;
    el.classList.toggle('big', isBig);
    el.classList.remove('hidden');
    if (typeof el.animate === 'function' && !isReducedMotion()) {
      el.style.animation = 'none';
      el.animate(
        [
          { opacity: 0, transform: 'translate(-50%, 8px) scale(0.8)', offset: 0 },
          { opacity: 1, transform: 'translate(-50%, -14px) scale(1.1)', offset: 0.25 },
          { opacity: 0, transform: 'translate(-50%, -44px) scale(1)', offset: 1 },
        ],
        { duration: 700, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' }
      );
    }
  }

  triggerShake(intensity = 0.25, duration = 0.15) {
    if (isReducedMotion()) return;
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  activatePowerup(type) {
    if (type === 'heart') {
      sound.heart();
      this.lives = Math.min(this.maxLives, this.lives + 1);
      this.updateHUD();
    } else if (type === 'magnet') {
      sound.magnet();
      this.powerups.magnet = getMagnetDuration();
    } else if (type === 'shield') {
      sound.shieldPickup();
      this.powerups.shield = getShieldDuration();
    } else if (type === 'rocket') {
      sound.rocketStart();
      if (this.rocketTarget) {
        this.platformManager.clearLandingPadRing(this.rocketTarget);
        this.rocketTarget = null;
      }
      this.powerups.rocket = 2.6;
      this.player.rocketProtected = true;
      this.rocketTargetSearched = false;
      this.rocketRescueUsed = false;
      this.attivaVertigine();
    } else if (type === 'slowmo') {
      sound.slowmoStart();
      this.powerups.slowmo = 5.0;
    } else {
      sound.powerup();
    }
  }

  refreshPlayerSkin() {
    applySkinToRig(this.playerRig, saveManager.data.collection.equippedSkin);
  }

  setGraphicsQuality(q, isManual = true) {
    if (isManual) {
      this.onManualQualityChange?.();
    }
    this.graphicsQuality = q;
    saveManager.data.settings.graphicsQuality = q;
    saveManager.save();
    this.particleManager.setQuality(q);
    this.platformManager.setQuality(q);
    this.towerBuilder.setQuality(q);
    this.ambientManager.setQuality(q);
    this.hazardManager.setQuality(q);
    if (this.minacciaLava) this.minacciaLava.setQualita(q);
    this.renderer.shadowMap.enabled =
      q !== 'low' && !(q === 'medium' && this.mediumShadowMode === 'off');
    this.renderer.shadowMap.type = q === 'high' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate =
      q === 'high' || (q === 'medium' && this.mediumShadowMode === 'every');
    setGlobalTextureAnisotropy(
      q === 'low' ? 1 : Math.min(4, this.renderer.capabilities.getMaxAnisotropy())
    );
    if (q === 'low') {
      this.scene.environment = null;
    } else if (this.currentBiomeId) {
      const b = BIOMES.find((x) => x.id === this.currentBiomeId) || BIOMES[0];
      this.scene.environment = this.getBiomeEnvMap(b);
    }
    const mapSize = q === 'high' ? 1024 : 512;
    if (this.dirLight && this.dirLight.shadow.mapSize.width !== mapSize) {
      this.dirLight.shadow.mapSize.set(mapSize, mapSize);
      if (this.dirLight.shadow.map) {
        this.dirLight.shadow.map.dispose();
        this.dirLight.shadow.map = null;
      }
    }
    this.renderer.setPixelRatio(
      q === 'low' ? 1 : q === 'medium' ? Math.min(window.devicePixelRatio, 1.5) : Math.min(window.devicePixelRatio, 2)
    );
    if (this.precompiledProgramsCount > 0) {
      this.showToast?.('Applico la qualità…', 1200);
      this.precompileShaders();
    }
  }

  applyBiomeVisuals(heightMeters, dt = 1) {
    const biome = this.gardenTimer > 0 ? GARDEN_BIOME : getBiomeForHeight(heightMeters);
    if (biome.id !== this.currentBiomeId) {
      const isInitial = this.currentBiomeId === null;
      this.currentBiomeId = biome.id;
      this.ui.zoneBadge.textContent = biome.name;

      if (isInitial) {
        this.visitedBiomes.add(biome.id);
        this.skyTopColor.set(biome.skyTop);
        this.skyBottomColor.set(biome.skyBottom);
        this.scene.fog.color.set(biome.skyBottom);
      } else if (this.state === 'playing' && !this.visitedBiomes.has(biome.id)) {
        this.visitedBiomes.add(biome.id);
        sound.zoneUp(biome.id);
        this.mostraBannerBioma(biome);
      }
    }

    // Smooth atmospheric color & lighting interpolation (senza allocazioni per frame)
    const t = Math.min(1, dt * 1.4);
    const coloriCielo = this.coloriCieloBioma(biome);
    this._tmpSkyTop.copy(coloriCielo.alto);
    this._tmpSkyBottom.copy(coloriCielo.basso);
    this.skyTopColor.lerp(this._tmpSkyTop, t);
    this.skyBottomColor.lerp(this._tmpSkyBottom, t);
    this.scene.fog.color.copy(this.skyBottomColor);
    if (this.scene.fog.isFogExp2) {
      this.scene.fog.density = 0.012 + Math.min(0.006, heightMeters / 50000);
    }
    this.ambientManager.setSkyColors(this.skyTopColor, this.skyBottomColor);

    const nextEnv = this.graphicsQuality !== 'low' ? this.getBiomeEnvMap(biome) : null;
    if (this._lastEnvMap !== nextEnv) {
      this._lastEnvMap = nextEnv;
      this.scene.environment = nextEnv;
    }

    if (this.state !== 'playing') {
      const topHex = this.skyTopColor.getHex();
      const bottomHex = this.skyBottomColor.getHex();
      if (topHex !== this._lastSkyTopHex || bottomHex !== this._lastSkyBottomHex) {
        this._lastSkyTopHex = topHex;
        this._lastSkyBottomHex = bottomHex;
        const topStr = topHex.toString(16).padStart(6, '0');
        const bottomStr = bottomHex.toString(16).padStart(6, '0');
        this.ui.gameShell.style.background = `linear-gradient(180deg, #${topStr} 0%, #${bottomStr} 100%)`;
      }
    }

    const dirHex =
      biome.id === 'balconies'
        ? 0xfff1e0
        : biome.id === 'awnings'
          ? 0xffedd5
          : biome.id === 'industrial'
            ? 0xffffff
            : biome.id === 'neon'
              ? 0xd8b4fe
              : biome.id === 'stratosphere'
                ? 0xc7d2fe
                : biome.id === 'storm'
                  ? 0x93c5fd
                  : biome.id === 'volcano'
                    ? 0xfdba74
                    : 0xecfccb;
    this._tmpDirColor.setHex(dirHex);
    this.dirLight.color.lerp(this._tmpDirColor, t);
    const targetDirInt =
      biome.id === 'industrial' ? 1.25 : biome.id === 'volcano' ? 1.05 : biome.id === 'storm' ? 0.95 : 1.15;
    this.dirLight.intensity = THREE.MathUtils.lerp(this.dirLight.intensity, targetDirInt, t);
    const targetExp = biome.id === 'neon' || biome.id === 'stratosphere' ? 1.12 : 1.04;
    this.renderer.toneMappingExposure = THREE.MathUtils.lerp(this.renderer.toneMappingExposure, targetExp, t);
    this.hemiLight.color.lerp(this.skyBottomColor, t * 0.5);
  }

  // Colori del cielo per bioma calcolati una sola volta (evita di rianalizzare le stringhe a ogni frame)
  coloriCieloBioma(biome) {
    if (!this._coloriCielo) this._coloriCielo = {};
    let c = this._coloriCielo[biome.id];
    if (!c) {
      c = { alto: new THREE.Color(biome.skyTop), basso: new THREE.Color(biome.skyBottom) };
      this._coloriCielo[biome.id] = c;
    }
    return c;
  }

  updateHUD() {
    const meters = Math.floor(this.maxHeight);
    if (this.hudCache.meters !== meters) {
      this.hudCache.meters = meters;
      this.ui.heightValue.textContent = `${meters} m`;
    }
    const bestM = this.getBestMeters();
    const displayBest = this.isDebugRun ? bestM : Math.max(meters, bestM);
    if (this.ui.bestValue) {
      if (this.hudCache.bestNum !== displayBest) {
        this.hudCache.bestNum = displayBest;
        const bestStr = `MIGLIORE ${displayBest}`;
        this.hudCache.best = bestStr;
        this.ui.bestValue.textContent = bestStr;
      }
    }
    if (this.ui.furiaHud) {
      const showFuria = Boolean(varianti.furia);
      if (this.hudCache.furiaVis !== showFuria) {
        this.hudCache.furiaVis = showFuria;
        this.ui.furiaHud.classList.toggle('hidden', !showFuria);
      }
      if (showFuria) {
        const active = Boolean(this.furiaAttiva);
        if (this.hudCache.furiaActive !== active) {
          this.hudCache.furiaActive = active;
          this.ui.furiaTacche?.classList.toggle('hidden', active);
          this.ui.furiaBarraWrap?.classList.toggle('hidden', !active);
        }
        if (active) {
          const pct = Math.max(0, Math.min(100, Math.round((this.furiaTimer / 6.0) * 20) * 5));
          if (this.hudCache.furiaPct !== pct && this.ui.furiaBarraFill) {
            this.hudCache.furiaPct = pct;
            this.ui.furiaBarraFill.style.width = `${pct}%`;
          }
        } else {
          const filled = Math.min(5, this.seriePerfetti || 0);
          if (this.hudCache.furiaTacche !== filled && this.ui.furiaTacche) {
            this.hudCache.furiaTacche = filled;
            const kids = this.ui.furiaTacche.children;
            for (let i = 0; i < kids.length; i++) {
              kids[i].classList.toggle('pieno', i < filled);
            }
          }
        }
      }
    }
    if (!this.isDebugRun && this.state === 'playing' && bestM > 0 && meters > bestM && !this.newRecordNotified) {
      this.newRecordNotified = true;
      sound.newRecord();
      this.notificaInPartita('Nuovo record!', `${meters} m`, 4, 'avviso', 'Nuovo record!', 1800);
      this.mostraComboCallout('NUOVO RECORD!', true);
      if (!isReducedFlashes()) {
        this.recordBurstCount = 3;
        this.recordBurstTimer = 0;
      }
    }
    if (this.ui.livesValue) {
      const livesKey = this.gameMode === 'zen' ? 'zen' : `${this.lives}_${this.maxLives}`;
      if (this.hudCache.lives !== livesKey) {
        this.hudCache.lives = livesKey;
        if (this.gameMode === 'zen') {
          this.ui.livesValue.innerHTML = '<span class="hud-lives-zen">∞</span>';
          this.ui.livesValue.setAttribute('aria-label', 'Vite infinite');
        } else if (this.maxLives <= 1) {
          this.ui.livesValue.innerHTML = '';
          this.ui.livesValue.setAttribute('aria-label', '1 vita');
        } else {
          const alive = Math.max(0, this.lives);
          let html = '';
          for (let i = 0; i < this.maxLives; i++) {
            html += i < alive ? icon('heart') : icon('heartEmpty');
          }
          this.ui.livesValue.innerHTML = html;
          this.ui.livesValue.setAttribute('aria-label', `Vite: ${alive} su ${this.maxLives}`);
        }
      }
    }
    if (this.ui.coinsHudValue && this.hudCache.coins !== this.runCoins) {
      this.hudCache.coins = this.runCoins;
      this.ui.coinsHudValue.textContent = String(this.runCoins);
    }
  }

  updatePhysics(dt) {
    const p = this.player;
    if (p.invulnTimer > 0) {
      p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    }

    // Carry player along moving platform
    if (p.grounded && p.standingPlat && p.standingPlat.type === 'moving') {
      const ds = shortestSDiff(p.lastPlatS, p.standingPlat.s);
      p.s = wrapS(p.s + ds);
      p.lastPlatS = p.standingPlat.s;
    }

    // Horizontal movement along perimeter (trascinamento o frecce ←/→ per accessibilità)
    const kbDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    const moveAxis = kbDir !== 0 ? kbDir : this.drag.ratio;
    const rawWindVel = this.hazardManager.getWindVelocity(this.currentBiomeId, p.y);
    // Il giocatore fermo sulla piattaforma non scivola via per il vento
    const windVel = !p.grounded || Math.abs(moveAxis) > 0.05 ? rawWindVel : 0;
    let targetVs = moveAxis * MOVE_SPEED;
    if (this.rocketTarget && !this.rocketTarget.broken) {
      const diffS = shortestSDiff(p.s, this.rocketTarget.s);
      const dirToTarget = Math.sign(diffS);
      if (
        Math.abs(diffS) > 0.15 &&
        (Math.abs(moveAxis) < 0.05 || Math.sign(moveAxis) === dirToTarget)
      ) {
        const guideSpeed = Math.min(MOVE_SPEED * 0.6, Math.abs(diffS) * 4.0) * dirToTarget;
        targetVs += guideSpeed;
      } else if (
        this.powerups.rocket <= 0 &&
        !p.grounded &&
        p.vy < -1.0 &&
        !this.rocketRescueUsed &&
        Math.abs(diffS) > this.rocketTarget.halfWidth + 0.6 &&
        p.y > this.rocketTarget.y + 1.2
      ) {
        this.ensureRocketRescuePad();
      }
    }
    // Vetro scivoloso: dopo l'atterraggio su ice_glass la velocità laterale insegue quella voluta con inerzia
    if (p.ghiaccioTimer > 0) p.ghiaccioTimer = Math.max(0, p.ghiaccioTimer - dt);
    const onIce = p.ghiaccioTimer > 0;
    let totalVs;
    if (onIce) {
      p.vs = THREE.MathUtils.lerp(p.vs, targetVs + windVel, Math.min(1, dt * 3.5));
      totalVs = p.vs;
    } else {
      p.vs = targetVs;
      totalVs = p.vs + windVel;
    }
    if (Math.abs(totalVs) > 0.01) {
      const f = varianti.spigoloCostante ? fattoreVelocitaSpigolo(p.s) : 1;
      p.s = wrapS(p.s + totalVs * f * dt);
    }
    if (Math.abs(moveAxis) > 0.05) {
      p.facing = moveAxis > 0 ? 1 : -1;
    }

    // Attesa di partenza: a inizio partita (0,4 s) o alla ripresa dal checkpoint (0,35 s) il
    // personaggio resta fermo sulla piattaforma, poi salta; altrimenti salto immediato all'atterraggio
    if (p.attesaPartenza > 0) {
      p.grounded = true;
      p.vy = 0;
      p.attesaPartenza -= dt;
      if (p.attesaPartenza <= 0) {
        p.attesaPartenza = 0;
        p.jumpBuffer = 0.13;
      }
    }
    const inAttesa = p.attesaPartenza > 0;

    // Calcio da spigolo automatico solo in caduta libera senza piattaforma sotto (evita salti involontari al cambio spigolo)
    if (this.calcioSpigoloPossibile()) {
      const nearestCornerS = (Math.round(p.s / FACE_WIDTH) % 4) * FACE_WIDTH;
      const dirToCorner = shortestSDiff(p.s, nearestCornerS);
      if (
        Math.abs(moveAxis) > 0.15 &&
        (Math.sign(moveAxis) === Math.sign(dirToCorner) || Math.abs(dirToCorner) < 0.25)
      ) {
        p.jumpBuffer = 0.13;
      }
    }

    if (this.furiaAttiva) {
      this.furiaTimer -= dt;
      if (this.furiaTimer <= 0) {
        this.spegniFuria(true);
      }
    }

    // Coyote time & interruzione combo se si cade sotto la piattaforma di partenza
    if (p.grounded) {
      p.coyoteTimer = 0.11;
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
      if (p.vy < 0 && p.y < this.lastComboPlatY - 1.5) {
        if (this.combo > 0) this.combo = 0;
        this.seriePerfetti = 0;
        if (this.furiaAttiva) this.spegniFuria(true);
      }
    }
    if (p.jumpBuffer > 0) {
      p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
    }

    if (!inAttesa) {
      // Jump execution (coyote time OR corner wall-kick)
      if (p.jumpBuffer > 0) {
        if (p.coyoteTimer > 0) {
          const furiaJump = varianti.furia && this.furiaAttiva && !p.standingPlat?.isRest;
          p.vy = JUMP_VEL * (furiaJump ? 1.08 : 1.0);
          p.grounded = false;
          p.standingPlat = null;
          p.coyoteTimer = 0;
          p.jumpBuffer = 0;
          p.isBoosted = false;
          p.squash = 0.35;
          sound.jump(false);
          this.vibrate(15);
        } else if (p.cornerKickAvailable && this.isNearCorner(p.s)) {
          p.vy = Math.max(p.vy, CORNER_KICK_VEL);
          p.cornerKickAvailable = false;
          p.jumpBuffer = 0;
          p.isBoosted = false;
          p.squash = 0.42;
          p.spin = Math.PI * 2;
          this.cornerKicksCount += 1;
          this.particleManager.spawnCornerSparks(p.s, p.y);
          sound.wallKick();
          this.vibrate(15);
        }
      }

      // Vertical gravity (scaled by biome) & swept platform collision
      const prevY = p.y;
      const currentBiome = getBiomeForHeight(Math.max(0, Math.floor(p.y)));
      if (this.powerups.rocket > 0) {
        p.vy = 16.5;
        p.isBoosted = true;
        p.grounded = false;
        p.standingPlat = null;
        p.rocketProtected = true;
        if (this.powerups.rocket <= 0.6 && !this.rocketTargetSearched) {
          this.prepareRocketLanding();
        }
      } else {
        p.vy += GRAVITY * currentBiome.gravityScale * dt;
      }
      p.y += p.vy * dt;
      p.grounded = false;

      if (p.vy <= 0) {
        const plats = this.platformManager.platforms;
        const minY = p.y - 8.0;
        const maxY = p.y + 4.0;
        for (let i = 0; i < plats.length; i++) {
          const plat = plats[i];
          if (plat.y < minY) continue;
          if (plat.y > maxY) break;
          if (plat.broken) continue;
          if (plat.type === 'blink' && !plat.solid) continue;

          if (
            varianti.tettoRifugioElastico &&
            plat.isRest &&
            this.rocketTarget !== plat &&
            plat.tettoOffset !== undefined
          ) {
            const tettoTop = plat.y + plat.tettoOffset;
            if (prevY >= tettoTop - 0.18 && p.y <= tettoTop + 0.06) {
              const distRoofS = Math.abs(shortestSDiff(p.s, plat.s));
              if (distRoofS <= plat.tettoMezzaLarghezza + PLAYER_RADIUS) {
                p.y = tettoTop;
                p.vy = AWNING_BOUNCE_VEL * Math.sqrt(currentBiome.gravityScale);
                p.grounded = false;
                p.standingPlat = null;
                p.cornerKickAvailable = true;
                p.isBoosted = true;
                p.squash = 0.45;
                plat.roofBounceAnim = 1.0;
                this.particleManager.spawnBounceRing(
                  p.s,
                  tettoTop,
                  plat.refugeAccentColor || 0xfbbf24
                );
                sound.bounce();
                break;
              }
            }
          }

          const platTop = plat.y + plat.topOffset;
          if (prevY >= platTop - 0.18 && p.y <= platTop + 0.06) {
            const distS = Math.abs(shortestSDiff(p.s, plat.s));
            if (distS <= plat.halfWidth + PLAYER_RADIUS) {
              const fallSpeed = Math.abs(p.vy);
              p.y = platTop;
              p.standingPlat = plat;
              p.lastLandedPlat = plat;
              p.lastPlatS = plat.s;
              p.ghiaccioTimer = plat.type === 'ice_glass' ? 0.45 : 0;
              this.platformManager.triggerStep(plat);
              if (p.rocketProtected || this.rocketTarget) {
                p.rocketProtected = false;
                if (this.rocketTarget) {
                  this.platformManager.clearLandingPadRing(this.rocketTarget);
                  this.rocketTarget = null;
                }
              }

              if (plat.type === 'awning') {
                p.vy = AWNING_BOUNCE_VEL;
                p.grounded = false;
                p.cornerKickAvailable = true;
                p.isBoosted = true;
                p.squash = 0.45;
                this.attivaVertigine();
                this.particleManager.spawnBounceRing(p.s, platTop, 0xfbbf24);
                sound.bounce();
              } else if (plat.type === 'fan') {
                p.vy = FAN_BOOST_VEL * Math.sqrt(currentBiome.gravityScale);
                p.grounded = false;
                p.cornerKickAvailable = true;
                p.isBoosted = true;
                p.squash = 0.45;
                this.attivaVertigine();
                this.particleManager.spawnBounceRing(p.s, platTop, 0x38bdf8);
                const ftr = getPerimeterTransformInto(p.s, OFFSET_GIOCATORE, this._tmpPlayerTr);
                for (let k = 0; k < 6; k++) {
                  const ang = (k / 6) * Math.PI * 2;
                  this.particleManager.spawnCube(
                    ftr.x + Math.cos(ang) * 0.4,
                    platTop + 0.15,
                    ftr.z + Math.sin(ang) * 0.4,
                    Math.cos(ang) * 1.4,
                    4.5 + (k % 3) * 1.1,
                    Math.sin(ang) * 1.4,
                    0xe0f2fe,
                    0.4,
                    0.65,
                    -4
                  );
                }
                sound.fan();
              } else {
                p.vy = 0;
                p.grounded = true;
                p.lastPlatType = plat.type;
                p.cornerKickAvailable = true;
                p.isBoosted = false;
                p.squash = -0.25;
                this.totalLandings += 1;

                // Conta perfetto e combo solo su una piattaforma nuova e più alta;
                // la combo si interrompe se si atterra più in basso della piattaforma di partenza
                const isNewHigherPlat =
                  plat.id !== this.lastComboPlatId && plat.y > this.lastComboPlatY + 0.5;
                if (plat.y < this.lastComboPlatY - 1.5) {
                  this.combo = 0;
                  this.seriePerfetti = 0;
                  if (this.furiaAttiva) this.spegniFuria(true);
                }
                if (isNewHigherPlat) {
                  this.lastComboPlatId = plat.id;
                  this.lastComboPlatY = plat.y;
                }
                const isPerfect = isNewHigherPlat && distS <= raggioPerfetto(plat);
                if (isPerfect) {
                  this.perfectLandings += 1;
                  this.combo += 1;
                  this.maxCombo = Math.max(this.maxCombo, this.combo);
                  this.seriePerfetti += 1;
                  this.serieMaxPerfetti = Math.max(this.serieMaxPerfetti, this.seriePerfetti);

                  let appenaAttivataFuria = false;
                  if (varianti.furia && this.seriePerfetti >= 5) {
                    if (!this.furiaAttiva) {
                      this.attivaFuria();
                      appenaAttivataFuria = true;
                    } else {
                      this.furiaTimer = 6.0;
                    }
                  }

                  const multFuriaCombo = varianti.furia && this.furiaAttiva ? 2 : 1;
                  this.comboBonus += 15 * this.combo * multFuriaCombo;
                  this.particleManager.spawnLandingDust(p.s, platTop, 'perfect');
                  const stileEquipaggiato = saveManager.data.collection.equippedLanding || 'dust';
                  if (stileEquipaggiato !== 'dust') {
                    this.particleManager.spawnLandingDust(p.s, platTop, stileEquipaggiato);
                  }
                  this.particleManager.spawnBounceRing(p.s, platTop, 0xfacc15);
                  sound.perfectNote(this.combo, currentBiome.id);
                  if (appenaAttivataFuria || this.combo >= 2) {
                    const isMilestone =
                      appenaAttivataFuria || this.combo === 5 || this.combo === 10 || this.combo === 20;
                    const txt = appenaAttivataFuria
                      ? 'FURIA!'
                      : isMilestone
                        ? `PERFETTO ×${this.combo}!`
                        : `×${this.combo}!`;
                    this.mostraComboCallout(txt, isMilestone);
                  }
                  if (!appenaAttivataFuria && (this.combo === 5 || this.combo === 10 || this.combo === 20)) {
                    sound.comboMilestone();
                  }
                } else {
                  if (isNewHigherPlat) {
                    this.seriePerfetti = 0;
                    if (this.furiaAttiva) this.spegniFuria(true);
                  }
                  const landingStyle = saveManager.data.collection.equippedLanding || 'dust';
                  this.particleManager.spawnLandingDust(p.s, platTop, landingStyle);
                }

                if (fallSpeed > 18) {
                  this.triggerShake(0.2, 0.15);
                }
                if (plat.type === 'fragile_awning') {
                  plat.group.position.y -= 0.04;
                  this.particleManager.spawnLandingDust(p.s, platTop, 'dust');
                  this.platformManager.rompiFragile(plat);
                  this.particleManager.spawnFragileFragments(
                    p.s,
                    platTop,
                    plat.fragCol1 ?? 0x78716c,
                    plat.fragCol2 ?? 0x57534e
                  );
                  if (!isReducedMotion()) {
                    this.triggerShake(0.16, 0.12);
                  }
                  sound.crack();
                } else if (!isPerfect) {
                  sound.land(plat.type, currentBiome.id);
                }
                // Salto immediato all'atterraggio (Rifugio sempre a salto normale)
                const furiaJump = varianti.furia && this.furiaAttiva && !plat.isRest;
                p.vy = JUMP_VEL * (furiaJump ? 1.08 : 1.0);
                p.grounded = false;
                p.standingPlat = null;
                p.coyoteTimer = 0;
                p.jumpBuffer = 0;
                p.squash = 0.35;
                sound.jump(false);
                this.vibrate(12);
              }
              break;
            }
          }
        }
      }
    }

    // Squash & spin decay
    p.squash = THREE.MathUtils.lerp(p.squash, 0, Math.min(1, dt * 12));
    if (p.spin > 0) {
      p.spin = Math.max(0, p.spin - dt * 16);
    }

    // Aggiorna stato Rifugio (alRiparo) con isteresi 0,1 s e senza allocazioni
    const rp = p.lastLandedPlat;
    const wasAlRiparo = p.alRiparo;
    let inRefugeZone = false;
    if (rp && rp.isRest && !rp.broken) {
      const refugeH = rp.refugeHeight || altezzaRifugio(getBiomeForHeight(rp.y).gravityScale);
      inRefugeZone =
        Math.abs(shortestSDiff(p.s, rp.s)) <= rp.halfWidth + REFUGE_SIDE_MARGIN &&
        p.y >= rp.y + rp.topOffset - 0.3 &&
        p.y <= rp.y + rp.topOffset + refugeH;
    }
    if (inRefugeZone) {
      p.alRiparo = true;
      p.refugeExitTimer = 0;
    } else if (p.alRiparo) {
      if (!rp || rp.broken || rp.y + rp.topOffset - p.y > 0.6) {
        p.alRiparo = false;
        p.refugeExitTimer = 0;
      } else {
        p.refugeExitTimer += dt;
        if (p.refugeExitTimer > 0.1) {
          p.alRiparo = false;
          p.refugeExitTimer = 0;
        }
      }
    } else {
      p.refugeExitTimer = 0;
    }
    if (p.alRiparo && !wasAlRiparo) {
      sound.refugeEnter();
      if (!saveManager.data.settings.refugeTutorialSeen) {
        saveManager.data.settings.refugeTutorialSeen = true;
        saveManager.save();
        this.notificaInPartita(
          'Rifugio',
          "Qui niente colpi dall'alto",
          1,
          'avviso',
          "Rifugio: qui niente colpi dall'alto",
          2600
        );
      }
    } else if (!p.alRiparo && wasAlRiparo) {
      sound.refugeExit();
    }

    // Track max height
    if (p.y > this.maxHeight) {
      this.maxHeight = p.y;
    }

    if (varianti.minaccia) {
      this.aggiornaMinaccia(dt);
    }
  }

  generaTorreAvanti() {
    const aheadY = this.player.y + 36;
    const cullBelowY = this.cameraY - 24;
    this.towerBuilder.ensureGeneratedUpTo(aheadY, cullBelowY, 1);
    this.platformManager.ensureGeneratedUpTo(aheadY, getBiomeForHeight);
    this.collectibleManager.ensureGeneratedUpTo(
      aheadY,
      this.platformManager.platforms,
      this.gameMode,
      this.isDebugRun,
      this.maxLives
    );

    if (this.gameMode !== 'zen') {
      while (this.lastBarricadeY < aheadY - 8) {
        const lateDiff = Math.max(0, Math.min(1, (this.lastBarricadeY - 220) / 280));
        const minStep = (13 - lateDiff * 4) / 0.9;
        const span = (8 - lateDiff * 2) / 0.9;
        this.lastBarricadeY += minStep + this.hazardRng() * span;
        if (this.isBeginnerRun && this.lastBarricadeY < 42) continue;
        const bBiome = getBiomeForHeight(Math.floor(this.lastBarricadeY));
        this.trySpawnValidBarricade(this.lastBarricadeY, bBiome.id);
      }
    }
  }

  aggiornaMinaccia(dt) {
    const sospesa =
      this.isBeginnerRun ||
      this.tutorialActive ||
      this.gameMode === 'zen' ||
      this.gardenTimer > 0;
    if (sospesa || this.maxHeight < 30) {
      this.minacciaAttiva = false;
      return;
    }
    const distRincorsa = varianti.camera === 'attuale' ? 8.8 : varianti.camera === 'B' ? 7.4 : 8.2;
    if (!this.minacciaAttiva) {
      this.minacciaAttiva = true;
      if (this.lavaY < this.cameraY - distRincorsa) {
        this.lavaY = this.cameraY - distRincorsa;
      }
      if (!saveManager.data.settings.lavaIntroVista) {
        saveManager.data.settings.lavaIntroVista = true;
        saveManager.save();
        this.notificaInPartita(
          'LAVA!',
          'Sale dal basso: continua a salire!',
          4,
          'pericolo',
          'Lava: sale dal basso!',
          2500
        );
      }
    }
    const quota = Math.max(30, this.player.y);
    let vel = (0.55 + 0.95 * Math.max(0, Math.min(1, (quota - 30) / 470))) * 0.25;
    if (this.player.alRiparo) vel *= 0.5;
    if (this.powerups.slowmo > 0) vel *= 0.6;
    this.lavaY += vel * dt;
    if (this.lavaY < this.cameraY - distRincorsa) {
      this.lavaY = this.cameraY - distRincorsa;
    }
    if (this.player.y <= this.lavaY + 0.3) {
      this.gameOver('LAVA!', 'La lava ti ha raggiunto!', 'minaccia');
    }
  }

  clearBarricadesNear(s, y, halfWidth) {
    const hz = this.hazardManager.hazards;
    for (let i = hz.length - 1; i >= 0; i--) {
      const h = hz[i];
      if (h.kind !== 'barricade') continue;
      if (
        h.y >= y - 0.5 &&
        h.y <= y + 2.2 &&
        Math.abs(shortestSDiff(h.s, s)) < halfWidth + h.halfWidth + 0.6
      ) {
        this.hazardManager.disposeHazard(h);
        hz.splice(i, 1);
      }
    }
  }

  ensureRocketRescuePad() {
    this.rocketRescueUsed = true;
    const p = this.player;
    const oldTarget = this.rocketTarget;
    const padW = 3.2;
    const padHalf = padW * 0.5;
    const predS = wrapS(p.s + p.vs * 0.25);
    const padS = this.platformManager.clampInsideFace(predS, padHalf);
    let padY = Math.max(oldTarget ? oldTarget.y - 1.4 : p.y - 2.4, p.y - 2.2);
    for (let t = 0; t < 4; t++) {
      if (this.platformManager.spazioLibero(padS, padY, padHalf)) break;
      padY -= 0.4;
    }
    if (!this.platformManager.spazioLibero(padS, padY, padHalf)) return;
    const rescue = this.platformManager.spawnPlatform({
      s: padS,
      y: padY,
      width: padW,
      type: 'balcony',
      isMainPath: true,
    });
    this.clearBarricadesNear(rescue.s, rescue.y, rescue.halfWidth);
    if (oldTarget) {
      this.platformManager.clearLandingPadRing(oldTarget);
    }
    this.platformManager.convertToLandingPad(rescue);
    this.rocketTarget = rescue;
  }

  prepareRocketLanding() {
    this.rocketTargetSearched = true;
    const p = this.player;
    const tRem = Math.max(0, this.powerups.rocket);
    const yAtEnd = p.y + 16.5 * tRem;
    const endBiome = getBiomeForHeight(Math.max(0, Math.floor(yAtEnd)));
    const apice = yAtEnd + (16.5 * 16.5) / (2 * Math.abs(GRAVITY) * endBiome.gravityScale);

    this.platformManager.ensureGeneratedUpTo(apice + 12, getBiomeForHeight);

    let best = null;
    let bestDist = Infinity;
    const plats = this.platformManager.platforms;
    for (let i = 0; i < plats.length; i++) {
      const pl = plats[i];
      if (!pl.isMainPath || pl.broken) continue;
      const top = pl.y + pl.topOffset;
      if (top >= apice - 3.5 && top <= apice - 0.8) {
        const d = Math.abs(shortestSDiff(p.s, pl.s));
        if (d < bestDist) {
          bestDist = d;
          best = pl;
        }
      }
    }

    if (!best) {
      const padW = 3.5;
      const padHalf = padW * 0.5;
      const padS = this.platformManager.clampInsideFace(p.s, padHalf);
      let padY = apice - 1.8;
      for (let t = 0; t < 4; t++) {
        if (this.platformManager.spazioLibero(padS, padY, padHalf)) break;
        padY -= 0.4;
      }
      best = this.platformManager.spawnPlatform({
        s: padS,
        y: padY,
        width: padW,
        type: 'balcony',
        isMainPath: true,
      });
      // Controlla raggiungibilità della piattaforma successiva
      let nextMain = null;
      for (let i = 0; i < plats.length; i++) {
        const pl = plats[i];
        if (pl !== best && pl.isMainPath && !pl.broken && pl.y > best.y + 0.2) {
          nextMain = pl;
          break;
        }
      }
      if (nextMain) {
        const ds = shortestSDiff(best.s, nextMain.s);
        const dy = nextMain.y - best.y;
        const maxDs = distanzaMassimaSalto(best.s, nextMain.s, best.isCorner, nextMain.isCorner);
        if (Math.abs(ds) > maxDs || dy > 2.9) {
          const bridgeS = this.platformManager.clampInsideFace(wrapS(best.s + ds * 0.5), 1.2);
          const bridgeY = best.y + dy * 0.5;
          if (this.platformManager.spazioLibero(bridgeS, bridgeY, 1.2)) {
            const bridge = this.platformManager.spawnPlatform({
              s: bridgeS,
              y: bridgeY,
              width: 2.4,
              type: 'balcony',
              isMainPath: true,
            });
            this.clearBarricadesNear(bridge.s, bridge.y, bridge.halfWidth);
          }
        }
      }
    }

    this.platformManager.convertToLandingPad(best);
    this.clearBarricadesNear(best.s, best.y, best.halfWidth);
    this.rocketTarget = best;
    sound.rocketEnd();
  }

  isBarricadePosValid(s, y, face) {
    for (const plat of this.platformManager.platforms) {
      if (plat.broken) continue;

      if (plat.isRest && Math.abs(y - plat.y) < 6.0) {
        return false;
      }

      const refS = plat.type === 'moving' && plat.baseS !== undefined ? plat.baseS : plat.s;
      const range = plat.type === 'moving' ? plat.range || 0 : 0;
      const ds = Math.max(0, Math.abs(shortestSDiff(s, refS)) - range);
      const dy = Math.abs(y - plat.y);
      if (dy < 1.6 && ds < 2.8) {
        return false;
      }

      const platTop = plat.y + plat.topOffset;
      if (y >= platTop && y <= platTop + 1.3 && ds < plat.halfWidth + 1.1) {
        return false;
      }

      // Lascia sempre una via libera: non bloccare la faccia del percorso principale vicino a questa quota
      if (plat.isMainPath && Math.abs(plat.y - y) < 2.2) {
        const platFace = Math.floor(wrapS(refS) / FACE_WIDTH);
        if (platFace === face || (plat.isCorner && ds < 3.6) || (plat.type === 'moving' && ds < 3.0)) {
          return false;
        }
      }
    }
    return true;
  }

  trySpawnValidBarricade(baseY, biomeId) {
    for (let attempt = 0; attempt < 6; attempt++) {
      const bFace = Math.floor(this.hazardRng() * 4);
      const candS = bFace * FACE_WIDTH + 3.0;
      const candY = baseY + (attempt === 0 ? 0 : (this.hazardRng() - 0.5) * 2.4);
      if (this.isBarricadePosValid(candS, candY, bFace)) {
        this.hazardManager.spawnBarricade(candS, candY, biomeId);
        return;
      }
    }
  }

  // Vero se il calcio da spigolo automatico può scattare ora (a meno della spinta verso l'angolo):
  // caduta veloce, vicino a uno spigolo, nessuna piattaforma sotto entro 2,8 m
  calcioSpigoloPossibile() {
    const p = this.player;
    if (
      this.cornerKickMode !== 'auto' ||
      p.grounded ||
      p.coyoteTimer > 0 ||
      !p.cornerKickAvailable ||
      p.vy >= -8.0 ||
      !this.isNearCorner(p.s)
    ) {
      return false;
    }
    const plats = this.platformManager.platforms;
    for (let i = 0; i < plats.length; i++) {
      const plat = plats[i];
      if (plat.broken || (plat.type === 'blink' && !plat.solid)) continue;
      const top = plat.y + plat.topOffset;
      if (
        top <= p.y &&
        p.y - top < 2.8 &&
        Math.abs(shortestSDiff(p.s, plat.s)) <= plat.halfWidth + PLAYER_RADIUS
      ) {
        return false;
      }
    }
    return true;
  }

  isNearCorner(s) {
    const nearestCorner = Math.round(s / FACE_WIDTH) % 4;
    const cornerS = nearestCorner * FACE_WIDTH;
    const dist = Math.min(Math.abs(s - cornerS), PERIMETER - Math.abs(s - cornerS));
    const threshold = saveManager.data.settings.jumpAssist ? 0.98 : 0.8;
    return dist < threshold;
  }

  syncPlayerMesh(dt = 0.016) {
    const drawS = this.renderPlayerS ?? this.player.s;
    const drawY = this.renderPlayerY ?? this.player.y;
    const tr = getPerimeterTransformInto(drawS, OFFSET_GIOCATORE, this._tmpPlayerTr);
    this.playerMesh.position.set(tr.x, drawY, tr.z);
    const targetYaw = this.player.facing > 0 ? 0 : Math.PI;
    if (this.playerVisualYaw === undefined) this.playerVisualYaw = targetYaw;
    const yawDiff = shortestAngle(targetYaw - this.playerVisualYaw);
    this.playerVisualYaw += yawDiff * Math.min(1, dt * 25);
    this.playerMesh.rotation.y = tr.angle + this.playerVisualYaw;
    if (this.player.invulnTimer > 0) {
      this.playerMesh.visible = isReducedFlashes() ? true : Math.sin(this.elapsed * 14) > 0;
    } else {
      this.playerMesh.visible = true;
    }

    const showCornerSignal = this.state === 'playing' && this.calcioSpigoloPossibile();
    this.cornerRing.visible = showCornerSignal;
    if (showCornerSignal) {
      if (isReducedMotion()) {
        this.cornerRing.scale.set(1, 1, 1);
      } else {
        const pulse = 1 + Math.sin(this.elapsed * 14) * 0.14;
        this.cornerRing.scale.set(pulse, pulse, 1);
      }
    }

    const ap = this._paramAnimazione;
    ap.dt = dt;
    ap.speedRatio = Math.min(1, Math.abs(this.player.vs) / MOVE_SPEED);
    ap.grounded = this.player.grounded;
    ap.vy = this.player.vy;
    ap.squash = this.player.squash;
    ap.spin = this.player.spin;
    ap.moveDir = this.player.vs * this.player.facing;
    animateVoxelPlayer(this.playerRig, ap);
  }

  attivaFuria() {
    this.furiaAttiva = true;
    this.furiaTimer = 6.0;
    this.furieAttivate = (this.furieAttivate || 0) + 1;
    sound.furiaInizio();
    this.vibrate(25);
  }

  spegniFuria(suono = false) {
    if (!this.furiaAttiva) return;
    this.furiaAttiva = false;
    this.furiaTimer = 0;
    if (this.furiaAura) this.furiaAura.visible = false;
    if (suono) sound.furiaFine();
  }

  getCameraConfig() {
    return CAMERA_PRESETS[varianti.camera] || CAMERA_PRESETS.C;
  }

  attivaVertigine() {
    if (isReducedMotion()) return;
    if (varianti.camera === 'attuale') {
      this.fovBoost = 6.0;
    } else {
      this.camPullbackObiettivo = 2.5;
    }
  }

  mostraBannerBioma(biome) {
    if (!biome) return;
    if (varianti.avvisiCompatti) {
      this.accodaAvviso(biome.name, biome.hintCorto || biome.hint, 2, 'bioma');
    } else if (this.ui.zoneBanner) {
      this.ui.zoneBanner.classList.remove('compatta', 'tipo-avviso', 'tipo-pericolo');
      this.ui.zoneBannerTitle.textContent = biome.bannerTitle;
      this.ui.zoneBannerHint.textContent = biome.hint;
      this.ui.zoneBanner.classList.remove('hidden');
      this.bannerTimer = 3.0;
    }
  }

  notificaInPartita(titolo, testo, prio = 1, tipo = 'avviso', fallbackToast = null, fallbackMs = 1800) {
    if (varianti.avvisiCompatti) {
      this.accodaAvviso(titolo, testo, prio, tipo);
    } else {
      this.onShowToast?.(fallbackToast || `${titolo}: ${testo}`, fallbackMs);
    }
  }

  accodaAvviso(titolo, testo, prio = 1, tipo = 'avviso') {
    if (!this.ui.zoneBanner) return;
    if (this.bannerTimer > 0) {
      if (prio > this.avvisoCorrentePrio) {
        this._mostraAvvisoCompatto(titolo, testo, prio, tipo);
      } else {
        this.codaAvvisi.push({ titolo, testo, prio, tipo });
        this.codaAvvisi.sort((a, b) => b.prio - a.prio);
      }
    } else {
      this._mostraAvvisoCompatto(titolo, testo, prio, tipo);
    }
  }

  _mostraAvvisoCompatto(titolo, testo, prio, tipo) {
    if (!this.ui.zoneBanner) return;
    this.ui.zoneBanner.classList.add('compatta');
    this.ui.zoneBanner.classList.toggle('tipo-avviso', tipo === 'avviso');
    this.ui.zoneBanner.classList.toggle('tipo-pericolo', tipo === 'pericolo');
    this.ui.zoneBannerTitle.textContent = titolo;
    this.ui.zoneBannerHint.textContent = testo;
    this.ui.zoneBanner.classList.remove('hidden');
    this.bannerTimer = 1.8;
    this.avvisoCorrentePrio = prio;
  }

  updateCamera(dt, snap = false) {
    const drawS = this.renderPlayerS ?? this.player.s;
    const drawY = this.renderPlayerY ?? this.player.y;
    const baseAngle = (wrapS(drawS) / PERIMETER) * Math.PI * 2 + ANGLE_ZERO;
    if (snap) {
      this.smoothVs = this.player.vs;
      const lookAhead = (this.smoothVs / MOVE_SPEED) * CAMERA_LOOK_AHEAD;
      this.cameraAngle = baseAngle + CAMERA_LATERAL_BIAS + lookAhead;
      this.cameraAngVel = 0;
      this.cameraY = Math.max(this.cameraY ?? 0, drawY + 1.2);
      this.cameraMaxY = Math.max(this.cameraMaxY ?? 0, this.cameraY);
      this.cameraYVel = 0;
      this.cameraAngVelDeg = 0;
    } else {
      const safeDt = Math.max(0.0001, dt);
      this.smoothVs = THREE.MathUtils.lerp(this.smoothVs ?? 0, this.player.vs, Math.min(1, safeDt * 3));
      const lookAhead = (this.smoothVs / MOVE_SPEED) * CAMERA_LOOK_AHEAD;
      const targetAngle = baseAngle + CAMERA_LATERAL_BIAS + lookAhead;

      const err = shortestAngle(targetAngle - this.cameraAngle);
      this.cameraAngVel =
        (this.cameraAngVel ?? 0) +
        (CAMERA_SPRING_K * CAMERA_SPRING_K * err - 2 * CAMERA_SPRING_K * (this.cameraAngVel ?? 0)) * safeDt;
      this.cameraAngVel = THREE.MathUtils.clamp(this.cameraAngVel, -CAMERA_MAX_ANG_VEL, CAMERA_MAX_ANG_VEL);
      const prevAngle = this.cameraAngle;
      this.cameraAngle += this.cameraAngVel * safeDt;
      this.cameraAngVelDeg = Math.abs(shortestAngle(this.cameraAngle - prevAngle) / safeDt) * (180 / Math.PI);

      const desiredY = drawY + 1.2;
      this.cameraMaxY = Math.max(this.cameraMaxY ?? this.cameraY, desiredY);
      const minCamY = Math.max(0, this.cameraMaxY - 3.0);
      const targetCamY = Math.max(minCamY, desiredY);
      // Molla smorzata unica in entrambe le direzioni verticali
      const errY = targetCamY - this.cameraY;
      this.cameraYVel =
        (this.cameraYVel ?? 0) +
        (CAMERA_Y_SPRING_K * CAMERA_Y_SPRING_K * errY - 2 * CAMERA_Y_SPRING_K * (this.cameraYVel ?? 0)) * safeDt;
      this.cameraY = Math.max(minCamY, this.cameraY + this.cameraYVel * safeDt);
    }

    const { raggio: CAMERA_RAGGIO, altezza: CAMERA_ALTEZZA, mira: CAMERA_MIRA, fov: CAMERA_FOV } = this.getCameraConfig();
    if (isReducedMotion()) {
      this.camPullback = 0;
      this.camPullbackObiettivo = 0;
    } else if (this.camPullbackObiettivo > 0) {
      // Salita rapida (circa 0,15 s) verso l'obiettivo, poi rientro in 0,6 s
      this.camPullback = Math.min(this.camPullbackObiettivo, this.camPullback + dt * (2.5 / 0.15));
      if (this.camPullback >= this.camPullbackObiettivo) this.camPullbackObiettivo = 0;
    } else if (this.camPullback > 0.001) {
      this.camPullback = Math.max(0, this.camPullback - dt * (2.5 / 0.6));
    } else {
      this.camPullback = 0;
    }
    const camRadius = CAMERA_RAGGIO + this.camPullback;
    const cx = Math.sin(this.cameraAngle) * camRadius;
    const cz = Math.cos(this.cameraAngle) * camRadius;

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const decay = this.shakeTimer / 0.15;
      const amp = this.shakeIntensity * Math.min(1, decay);
      shakeX = (Math.random() - 0.5) * 2 * amp;
      shakeY = (Math.random() - 0.5) * 2 * amp;
      if (this.shakeTimer <= 0) this.shakeIntensity = 0;
    }

    if (this.fovBoost > 0.01 && !isReducedMotion()) {
      this.fovBoost = Math.max(0, this.fovBoost - dt * 15);
      const targetFov = CAMERA_FOV + this.fovBoost;
      if (Math.abs(this.camera.fov - targetFov) > 0.05) {
        this.camera.fov = targetFov;
        this.camera.updateProjectionMatrix();
      }
    } else if (this.camera.fov !== CAMERA_FOV) {
      this.camera.fov = CAMERA_FOV;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(cx + shakeX, this.cameraY + CAMERA_ALTEZZA + shakeY, cz);
    this.camera.lookAt(shakeX * 0.5, this.cameraY + CAMERA_MIRA + shakeY * 0.5, 0);

    // Keep directional light near camera height (agganciata a passi di texel per evitare tremolio ombre)
    const mapSize = this.dirLight.shadow.mapSize.width || 512;
    const texel = 28 / mapSize;
    const snapY = Math.round(this.cameraY / texel) * texel;
    const sunYOffset = this.currentBiomeId === 'volcano' ? -6 : this.currentBiomeId === 'industrial' ? 18 : 14;
    this.dirLight.position.set(cx * 0.8 + 6, snapY + sunYOffset, cz * 0.8 + 6);
    this.dirLight.target.position.set(0, snapY, 0);
    this.dirLight.target.updateMatrixWorld();
  }

  checkOffScreenDeath() {
    this.camera.updateMatrixWorld();
    this._tmpVec3.copy(this.playerMesh.position);
    this._tmpVec3.y += 0.4;
    this._tmpVec3.project(this.camera);

    if (this._tmpVec3.y < -1.06) {
      const platVanished =
        (this.player.lastPlatType === 'fragile_awning' || this.player.lastPlatType === 'blink') &&
        this.player.y < this.lastComboPlatY - 0.5;
      this.gameOver(
        'CADUTO!',
        platVanished ? 'Piattaforma sparita' : 'Caduto dalla torre',
        platVanished ? 'piattaforma_sparita' : 'caduta'
      );
    }
  }

  loop(now) {
    if (document.hidden) {
      this._loopActive = false;
      return;
    }
    const rawDtMs = Math.max(0, now - this.lastTime);
    let dt = Math.min(0.05, Math.max(0.0001, rawDtMs / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    if (this.state === 'playing') {
      const speedScale = saveManager.data.settings.gameSpeed || 1;
      dt = dt * speedScale;
      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= dt;
        this.renderer.render(this.scene, this.camera);
        requestAnimationFrame(this.loop);
        return;
      }

      // Aggiorna timer potenziamenti (zero allocazioni)
      for (let i = 0; i < POWERUP_KEYS.length; i++) {
        const k = POWERUP_KEYS[i];
        if (this.powerups[k] > 0) {
          this.powerups[k] = Math.max(0, this.powerups[k] - dt);
          if (k === 'slowmo' && this.powerups[k] === 0) {
            sound.slowmoEnd();
          }
        }
      }
      if (this.ui.powerupBadge) {
        let activeKey = null;
        for (let i = 0; i < POWERUP_KEYS.length; i++) {
          if (this.powerups[POWERUP_KEYS[i]] > 0) {
            activeKey = POWERUP_KEYS[i];
            break;
          }
        }
        if (activeKey) {
          const maxDur = activeKey === 'magnet' ? getMagnetDuration() : activeKey === 'shield' ? getShieldDuration() : activeKey === 'rocket' ? 2.6 : 5.0;
          const pct = Math.max(0, Math.min(1, this.powerups[activeKey] / maxDur));
          if (this.hudCache.powerup !== activeKey) {
            this.hudCache.powerup = activeKey;
            this.ui.powerupBadge.classList.remove('hidden');
            const names = { magnet: 'Magnete', shield: 'Scudo', rocket: 'Razzo', slowmo: 'Rallentatore' };
            this.ui.powerupBadge.setAttribute('aria-label', `Potenziamento attivo: ${names[activeKey] || activeKey}`);
            if (this.ui.powerupIcon) {
              const icoMap = { magnet: 'zap', shield: 'shield', rocket: 'play', slowmo: 'clock' };
              this.ui.powerupIcon.innerHTML = icon(icoMap[activeKey] || 'zap');
            }
          }
          if (this.ui.powerupRingFill) {
            const targetDash = Math.round(94.25 * (1 - pct));
            if (this.hudCache.powerupDash !== targetDash) {
              this.hudCache.powerupDash = targetDash;
              this.ui.powerupRingFill.style.strokeDashoffset = String(targetDash);
            }
          }
        } else if (this.hudCache.powerup !== '') {
          this.hudCache.powerup = '';
          this.ui.powerupBadge.classList.add('hidden');
        }
      }

      // Passo di fisica fisso 120 Hz con accumulatore e interpolazione render
      this.physicsAccumulator += dt;
      let steps = 0;
      while (this.physicsAccumulator >= FIXED_DT && steps < 8) {
        this.player.prevS = this.player.s;
        this.player.prevY = this.player.y;
        this.updatePhysics(FIXED_DT);
        this.physicsAccumulator -= FIXED_DT;
        steps++;
      }
      if (steps >= 8) this.physicsAccumulator = 0;
      this.generaTorreAvanti();
      const alpha = this.physicsAccumulator / FIXED_DT;
      const pPrevS = this.player.prevS ?? this.player.s;
      const pPrevY = this.player.prevY ?? this.player.y;
      this.renderPlayerS = wrapS(pPrevS + shortestSDiff(pPrevS, this.player.s) * alpha);
      this.renderPlayerY = THREE.MathUtils.lerp(pPrevY, this.player.y, alpha);

      this.runElapsed += dt;
      this.runFrames += 1;
      if (rawDtMs > 50) this.longFrames = (this.longFrames || 0) + 1;
      const worldDt = this.powerups.slowmo > 0 ? dt * 0.6 : dt;
      this.platformManager.update(worldDt, this.elapsed, this.cameraY - 24, this.player);
      const activeWindDir = this.hazardManager.windActive > 0 ? this.hazardManager.windDir : 0;
      this.ambientManager.update(
        dt,
        this.elapsed,
        this.cameraY,
        this.currentBiomeId,
        activeWindDir,
        this.camera.position.x,
        this.camera.position.z
      );
      const hitKind =
        this.gameMode === 'zen'
          ? null
          : this.hazardManager.update(
              worldDt,
              this.elapsed,
              this.player,
              this.cameraY,
              this.currentBiomeId,
              this.platformManager.platforms,
              this.isBeginnerRun,
              this._onRefugeBlock,
              this._onHazardImpact
            );
      this.syncPlayerMesh(dt);
      this.updateCamera(dt);

      // Raccolta monete, potenziamenti e checkpoint
      const picked = this.collectibleManager.update(
        dt,
        this.elapsed,
        this.player,
        this.powerups.magnet > 0,
        this.cameraY - 24
      );
      if (picked.coins > 0) {
        const multFuria = varianti.furia && this.furiaAttiva ? 2 : 1;
        this.runCoins += picked.coins * multFuria;
        sound.coin();
      }
      for (const pType of picked.powerups) {
        this.activatePowerup(pType);
      }
      if (picked.checkpoint) {
        this.lastCheckpoint = picked.checkpoint;
        sound.checkpointReached();
        const cpMeters = Math.max(50, Math.round(picked.checkpoint.y / 50) * 50);
        const record = this.getBestMeters();
        const oltreRecord = record > 0 && picked.checkpoint.y > record;
        this.notificaInPartita(
          'Checkpoint',
          oltreRecord ? `${cpMeters} m - Oltre il record!` : `${cpMeters} m!`,
          3,
          'avviso',
          oltreRecord ? `Checkpoint ${cpMeters} m - Oltre il record!` : `Checkpoint ${cpMeters} m!`,
          1500
        );
        // Premio: 5 monete a ventaglio attorno al giocatore e una leggera scossa
        for (let i = 0; i < 5; i++) {
          this.collectibleManager.spawnCoin(
            this.player.s + (i - 2) * 0.55,
            this.player.y + 0.6 + (i === 2 ? 0.5 : 0.15)
          );
        }
        this.triggerShake(0.12, 0.15);
      }
      if (picked.towerChestSpotted) {
        sound.chestSpotted();
        this.notificaInPartita(
          'Baule',
          'Avvistato sulla torre!',
          1,
          'avviso',
          'Baule avvistato sulla torre!',
          1800
        );
      }
      if (picked.towerChest) {
        this.collectedTowerChest = picked.towerChest;
        let esitoBaule = null;
        if (!this.isDebugRun && this.gameMode !== 'zen') {
          esitoBaule = awardChest(picked.towerChest);
        }
        sound.chestCollected();
        if (esitoBaule && esitoBaule.status === 'converted') {
          // Bauli pieni: il baule è diventato monete, lo si dice (non "Baule trovato!")
          this.notificaInPartita(
            'Bauli pieni',
            `+${esitoBaule.coins} monete`,
            1,
            'avviso',
            `Bauli pieni: +${esitoBaule.coins} monete`,
            1800
          );
        } else if (typeof this.onTowerChestCollected === 'function') {
          this.onTowerChestCollected(picked.towerChest, CHEST_TYPES[picked.towerChest]?.shortName || 'Baule');
        }
      }

      // Ombra proiettata sulla piattaforma sottostante, scia e strisce di velocità
      this.particleManager.updateGroundShadow(
        this.player.s,
        this.player.y,
        this.platformManager.platforms
      );
      const equippedTrail = saveManager.data.collection.equippedTrail || 'none';
      if (varianti.furia && this.furiaAttiva && !this.player.grounded && Math.random() < 0.65) {
        this.particleManager.spawnTrailTick(this.player.s, this.player.y, 'furia');
      } else if (equippedTrail !== 'none' && !this.player.grounded && Math.random() < 0.45) {
        this.particleManager.spawnTrailTick(this.player.s, this.player.y, equippedTrail);
      }
      if (this.furiaAura) {
        if (varianti.furia && this.furiaAttiva) {
          this.furiaAura.visible = true;
          if (this.furiaTimer < 2.0) {
            this.furiaAura.material.opacity = 0.2 + 0.65 * Math.max(0, this.furiaTimer / 2.0);
          } else {
            this.furiaAura.material.opacity = isReducedFlashes()
              ? 0.82
              : 0.78 + Math.sin(this.elapsed * 8) * 0.12;
          }
        } else {
          this.furiaAura.visible = false;
        }
      }
      if (this.player.isBoosted && this.player.vy > 8) {
        this.streakSpawnTimer -= dt;
        if (this.streakSpawnTimer <= 0) {
          this.streakSpawnTimer = 0.04;
          this.particleManager.spawnSpeedStreak(this.player.s, this.player.y);
        }
      }
      if (this.ui.speedLines) {
        const showLines =
          this.graphicsQuality === 'high' &&
          !saveManager.data.settings.reducedMotion &&
          (this.player.y > 150 || (this.player.isBoosted && this.player.vy > 11));
        const targetOp = showLines
          ? this.player.isBoosted
            ? '0.7'
            : String(Math.min(0.65, 0.25 + (this.player.y - 150) / 220))
          : '0';
        if (this.ui.speedLines.style.opacity !== targetOp) {
          this.ui.speedLines.style.opacity = targetOp;
        }
      }

      if (hitKind && this.player.invulnTimer <= 0 && !this.player.rocketProtected) {
        if (this.powerups.shield > 0) {
          this.powerups.shield = 0;
          this.player.invulnTimer = 1.2;
          this.player.vy = 8;
          this.triggerShake(0.22, 0.14);
          sound.shieldBreak();
          if (saveManager.data.settings.visualSoundCues) {
            this.notificaInPartita('Scudo', 'Scudo rotto!', 1, 'avviso', 'Scudo rotto!', 1200);
          }
        } else {
          if (!this.hadHitThisRun) {
            this.hadHitThisRun = true;
            this.noHitMeters = Math.floor(this.maxHeight);
          }
          this.combo = 0;
          this.seriePerfetti = 0;
          if (this.furiaAttiva) this.spegniFuria(true);
          this.lives -= 1;
          // Calma dopo un colpo: niente altro pericolo in caduta per almeno 3 s
          this.hazardManager.fallingTimer = Math.max(this.hazardManager.fallingTimer, 3.0);
          this.vitePerse = (this.vitePerse || 0) + 1;
          this.vibrate(40);
          this.triggerShake(0.32, 0.16);
          this.hitStopTimer = 0.04;
          if (this.lives <= 0) {
            this.updateHUD();
            const reason =
              hitKind === 'barricade'
                ? 'Colpito da una barricata'
                : hitKind === 'giant'
                  ? 'Colpito dalla trave gigante'
                  : this.currentBiomeId === 'balconies'
                    ? 'Colpito da un vaso'
                    : this.currentBiomeId === 'awnings'
                      ? 'Colpito da una cassetta'
                      : 'Colpito da un oggetto in caduta';
            const causaColpo =
              hitKind === 'barricade'
                ? 'colpito_barricata'
                : hitKind === 'giant'
                  ? 'colpito_trave'
                  : 'colpito_oggetto';
            this.gameOver('COLPITO!', reason, causaColpo);
          } else {
            this.player.vy = 9;
            this.player.grounded = false;
            this.player.standingPlat = null;
            this.player.invulnTimer = 1.5;
            this.player.squash = 0.3;
            sound.hit();
            this.updateHUD();
            if (this.ui.livesValue) {
              this.ui.livesValue.classList.remove('life-lost');
              void this.ui.livesValue.offsetWidth;
              this.ui.livesValue.classList.add('life-lost');
            }
            this.notificaInPartita(
              'Vita persa!',
              `Rimaste ${this.lives}/${this.maxLives}`,
              5,
              'pericolo',
              `Vita persa! (${this.lives}/${this.maxLives})`,
              1400
            );
          }
        }
      }
      this.checkOffScreenDeath();

      const windText =
        this.hazardManager.windWarn > 0
          ? this.hazardManager.windDir > 0
            ? 'VENTO IN ARRIVO →'
            : '← VENTO IN ARRIVO'
          : this.hazardManager.windActive > 0
            ? this.hazardManager.windDir > 0
              ? 'VENTO →'
              : '← VENTO'
            : '';
      if (this.hudCache.wind !== windText) {
        this.hudCache.wind = windText;
        if (windText) {
          const arrowEl = this.ui.windBadge.querySelector('.edge-arrow');
          const labelEl = this.ui.windBadge.querySelector('.edge-label');
          const arrow = this.hazardManager.windDir > 0 ? '→' : '←';
          const label = this.hazardManager.windWarn > 0 ? 'VENTO IN ARRIVO' : 'VENTO';
          if (arrowEl && labelEl) {
            if (arrowEl.textContent !== arrow) arrowEl.textContent = arrow;
            if (labelEl.textContent !== label) labelEl.textContent = label;
          } else {
            this.ui.windBadge.textContent = windText;
          }
          this.ui.windBadge.classList.remove('hidden');
        } else {
          this.ui.windBadge.classList.add('hidden');
        }
      }

      if (this.ui.hazardEdgeBadge) {
        let activeWarn = null;
        const hz = this.hazardManager.hazards;
        for (let i = 0; i < hz.length; i++) {
          if (hz[i].kind === 'falling' && hz[i].warnTime > 0) {
            activeWarn = hz[i];
            break;
          }
        }
        let hazArrow = '';
        if (activeWarn) {
          const diff = shortestSDiff(this.player.s, activeWarn.s);
          hazArrow = Math.abs(diff) < 0.6 ? '↓' : diff > 0 ? '→' : '←';
        }
        if (this.hudCache.hazard !== hazArrow) {
          this.hudCache.hazard = hazArrow;
          if (hazArrow) {
            const arrowEl = this.ui.hazardEdgeBadge.querySelector('.edge-arrow');
            const labelEl = this.ui.hazardEdgeBadge.querySelector('.edge-label');
            if (arrowEl && labelEl) {
              if (arrowEl.textContent !== hazArrow) arrowEl.textContent = hazArrow;
              if (labelEl.textContent !== 'Oggetto in caduta') labelEl.textContent = 'Oggetto in caduta';
            } else {
              this.ui.hazardEdgeBadge.textContent = `${hazArrow} IN CADUTA`;
            }
            this.ui.hazardEdgeBadge.classList.remove('hidden');
          } else {
            this.ui.hazardEdgeBadge.classList.add('hidden');
          }
        }
      }

      if (this.ui.refugeBadge && this.hudCache.alRiparo !== this.player.alRiparo) {
        this.hudCache.alRiparo = this.player.alRiparo;
        if (this.player.alRiparo) {
          this.ui.refugeBadge.classList.remove('hidden');
        } else {
          this.ui.refugeBadge.classList.add('hidden');
        }
      }

      // Bioma bonus Giardino Segreto (controllo deterministico per quota)
      if (!this.gardenTriggered && this.gardenTargetY > 0 && this.player.y >= this.gardenTargetY) {
        this.gardenTriggered = true;
        this.gardenTimer = 20.0;
        this.visitedBiomes.add('garden');
        sound.gardenEnter();
        this.mostraBannerBioma(GARDEN_BIOME);
      }
      if (this.gardenTimer > 0) {
        this.gardenTimer = Math.max(0, this.gardenTimer - dt);
        if (this.hazardRng() < dt * 2.2) {
          this.collectibleManager.spawnCoin(
            this.player.s + (this.hazardRng() - 0.5) * 4,
            this.player.y + 4 + this.hazardRng() * 2
          );
        }
      }

      // Minaccia lava unica in tutti i biomi (o ramo classico del Vulcano)
      let lavaVisibile = false;
      if (varianti.minaccia) {
        lavaVisibile = this.minacciaAttiva;
        if (lavaVisibile) {
          const dist = this.player.y - this.lavaY;
          if (dist < 4.0) {
            const prox = Math.max(0, Math.min(1, 1 - dist / 4.0));
            sound.lavaTick(prox);
            if (!this.minacciaAvvisata) {
              this.minacciaAvvisata = true;
              this.notificaInPartita('Attenzione!', 'Sta salendo!', 1, 'pericolo', 'Sta salendo!', 1800);
            }
          }
          if (this.ui.minacciaBordo) {
            const targetOp =
              dist < 4.0 ? Math.round(Math.max(0.1, Math.min(0.8, (1 - dist / 4.0) * 0.8)) * 10) / 10 : 0;
            if (this.hudCache.minacciaOp !== targetOp) {
              this.hudCache.minacciaOp = targetOp;
              this.ui.minacciaBordo.style.opacity = String(targetOp);
            }
          }
        } else if (this.ui.minacciaBordo && this.hudCache.minacciaOp !== 0) {
          this.hudCache.minacciaOp = 0;
          this.ui.minacciaBordo.style.opacity = '0';
        }
      } else if (this.currentBiomeId === 'volcano' && this.gameMode !== 'zen') {
        if (this.lavaY < this.cameraY - 7.5) this.lavaY = this.cameraY - 7.5;
        this.lavaY += dt * 0.35;
        if (this.lavaY > this.cameraY - 4.8) this.lavaY = this.cameraY - 4.8;
        lavaVisibile = true;
        if (this.player.y <= this.lavaY + 0.3) {
          this.gameOver('LAVA!', 'La lava ti ha raggiunto!', 'minaccia');
        } else {
          const prox = Math.max(0, Math.min(1, 1 - (this.player.y - this.lavaY) / 6.0));
          if (prox > 0.2) sound.lavaTick(prox);
        }
      }
      this.minacciaLava.aggiorna(dt, this.lavaY, lavaVisibile, this.cameraAngle);

      if (this.ui.minacciaDistanza) {
        const dist = this.player.y - this.lavaY;
        const showChip = lavaVisibile && dist <= 6;
        if (this.hudCache.minacciaChipVis !== showChip) {
          this.hudCache.minacciaChipVis = showChip;
          this.ui.minacciaDistanza.classList.toggle('hidden', !showChip);
        }
        if (showChip) {
          const dCeil = Math.max(0, Math.ceil(dist));
          if (this.hudCache.minacciaDist !== dCeil) {
            this.hudCache.minacciaDist = dCeil;
            this.ui.minacciaDistanzaTxt.textContent = `LAVA ${dCeil} m`;
          }
          const crit = dist <= 3;
          if (this.hudCache.minacciaCritico !== crit) {
            this.hudCache.minacciaCritico = crit;
            this.ui.minacciaDistanza.classList.toggle('critico', crit);
          }
        }
      }

      if (this.lives === 1 && this.maxLives > 1 && this.gameMode !== 'zen') {
        sound.heartbeatTick();
      }

      const hMeters = Math.max(0, Math.floor(this.player.y));
      const recordModalita = this.getBestMeters();
      const nearRecord = recordModalita > 20 && hMeters >= recordModalita - 10 && hMeters <= recordModalita;
      const musicLayer =
        this.furiaAttiva || this.combo >= 5 || this.powerups.rocket > 0 || nearRecord
          ? 3
          : this.player.y > 4 || this.totalLandings >= 2
            ? 2
            : 1;
      const hasTension =
        this.hazardManager.windActive > 0 ||
        this.hazardManager.windWarn > 0 ||
        (lavaVisibile && this.player.y - this.lavaY < 5.5);

      this.applyBiomeVisuals(hMeters, dt);
      if (this.state === 'playing') {
        const ms = this._musicState;
        ms.mode = 'playing';
        ms.biomeId = this.currentBiomeId;
        ms.heightMeters = hMeters;
        ms.layer = musicLayer;
        ms.tension = hasTension;
        ms.alRiparo = this.player.alRiparo;
        ms.slowmo = this.powerups.slowmo > 0;
        sound.setMusicState(ms);
      }
      this.updateHUD();

      if (this.activeMissions?.length > 0 && !this.isDebugRun && this.gameMode !== 'zen') {
        this.missionCheckTimer = (this.missionCheckTimer || 0) + dt;
        if (this.missionCheckTimer >= 0.5) {
          this.missionCheckTimer = 0;
          const snap = this._missionRunSnapshot;
          snap.meters = hMeters;
          snap.perfectLandings = this.perfectLandings;
          snap.coins = this.runCoins;
          snap.cornerKicks = this.cornerKicksCount;
          snap.noHitMeters = this.hadHitThisRun ? this.noHitMeters : hMeters;
          for (let i = 0; i < this.activeMissions.length; i++) {
            const m = this.activeMissions[i];
            if (m.notified) continue;
            if (nuovoProgressoMissione(m, snap) >= m.target) {
              m.notified = true;
              this.notificaInPartita(
                'Missione completata!',
                m.title,
                3,
                'avviso',
                `Missione completata: ${m.title}`,
                2200
              );
              sound.missionComplete();
            }
          }
        }
      }

      if (this.bannerTimer > 0) {
        this.bannerTimer -= dt;
        if (this.bannerTimer <= 0) {
          if (varianti.avvisiCompatti && this.codaAvvisi.length > 0) {
            const prox = this.codaAvvisi.shift();
            this._mostraAvvisoCompatto(prox.titolo, prox.testo, prox.prio, prox.tipo);
          } else {
            this.avvisoCorrentePrio = 0;
            this.ui.zoneBanner.classList.add('hidden');
          }
        }
      }
      if (this.recordBurstCount > 0) {
        this.recordBurstTimer -= dt;
        if (this.recordBurstTimer <= 0) {
          this.recordBurstCount -= 1;
          this.recordBurstTimer = 0.15;
          this.particleManager.spawnFragileFragments(this.player.s, this.player.y + 0.6, 0xfacc15, 0xfef08a);
        }
      }
      this.particleManager.update(dt);
    } else if (this.state === 'countdown') {
      this.resumeCountdown -= dt;
      if (this.resumeCountdown <= 0) {
        this.state = 'playing';
        sound.countdownBeep(true);
        this.collectibleManager.setFlagsVisible(true);
        if (this.ui.countdownBadge) this.ui.countdownBadge.classList.add('hidden');
      } else if (this.ui.countdownBadge) {
        const sec = Math.ceil(this.resumeCountdown);
        if (sec !== this.lastCountdownSec) {
          this.lastCountdownSec = sec;
          sound.countdownBeep(false);
        }
        this.ui.countdownBadge.textContent = String(sec);
      }
    } else if (this.state === 'dying') {
      this.deathTimer -= dt;
      this.player.vy += GRAVITY * dt;
      this.player.y += this.player.vy * dt;
      this.player.spin = Math.max(0, this.player.spin - dt * 12);
      this.syncPlayerMesh(dt);
      if (this.recordBurstCount > 0) {
        this.recordBurstTimer -= dt;
        if (this.recordBurstTimer <= 0) {
          this.recordBurstCount -= 1;
          this.recordBurstTimer = 0.15;
          this.particleManager.spawnFragileFragments(this.player.s, this.player.y + 0.6, 0xfacc15, 0xfef08a);
        }
      }
      this.particleManager.update(dt);
      if (this.deathTimer <= 0 && this.pendingGameOver) {
        this.finishGameOver(this.pendingGameOver.title, this.pendingGameOver.desc);
      }
    } else if (this.state === 'menu') {
      // Personaggio sul balcone iniziale con salto ogni 4 s mentre la torre ruota
      if (!isReducedMotion()) {
        this.cameraAngle += dt * 0.35;
      }
      const camRadius = 21.5;
      this.camera.position.set(
        Math.sin(this.cameraAngle) * camRadius,
        this.cameraY + 3.2,
        Math.cos(this.cameraAngle) * camRadius
      );
      // Mira sotto il personaggio: resta nel centro libero della Home, sopra bauli e GIOCA
      this.camera.lookAt(0, this.cameraY - 2.2, 0);
      // L'ambiente si aggiorna solo nei frame che vengono disegnati (~30 FPS), con il tempo accumulato
      this._menuDtAmbiente = (this._menuDtAmbiente || 0) + dt;
      if (now - this._lastMenuRender >= 33) {
        this.ambientManager.update(
          this._menuDtAmbiente,
          this.elapsed,
          this.cameraY,
          this.currentBiomeId,
          0,
          this.camera.position.x,
          this.camera.position.z
        );
        this._menuDtAmbiente = 0;
      }

      const cycle4s = this.elapsed % 4.0;
      const menuHopY = cycle4s < 0.7 ? Math.sin((cycle4s / 0.7) * Math.PI) * 1.1 : 0;
      this.player.y = 0.15 + menuHopY;
      this.player.vy = cycle4s < 0.7 ? Math.cos((cycle4s / 0.7) * Math.PI) * 4 : 0;
      this.player.grounded = menuHopY < 0.05;
      this.player.squash = menuHopY < 0.05 ? 0 : 0.12;
      this.syncPlayerMesh(dt);
    } else if (this.state === 'checkpoint_offer') {
      // Tempo reale (non il dt limitato a 0,05 s), con un tetto per i salti dopo una pausa del sistema
      this.cpTempoRestante -= Math.min(0.25, rawDtMs / 1000);
      this.aggiornaAnelloCheckpoint();
      if (this.cpTempoRestante <= 0) this.declineCheckpointContinue();
    }

    if (typeof this.onFrameTick === 'function') {
      this.onFrameTick(now, dt);
    }

    if (this.contextLost) {
      requestAnimationFrame(this.loop);
      return;
    }

    if (this.customSceneOverride) {
      this.customSceneOverride.onTick?.(dt);
      this.renderer.render(this.customSceneOverride.scene, this.customSceneOverride.camera);
      requestAnimationFrame(this.loop);
      return;
    }

    // Menu, pausa, fine partita e offerta checkpoint renderizzano a ~30 FPS; in Media le ombre si aggiornano ogni 2 frame
    const isReducedState =
      this.state === 'menu' ||
      this.state === 'paused' ||
      this.state === 'gameover' ||
      this.state === 'checkpoint_offer';
    if (isReducedState) {
      if (now - this._lastMenuRender >= 33) {
        this._lastMenuRender = now;
        if (this.graphicsQuality === 'medium' && this.mediumShadowMode === 'alternate') this.renderer.shadowMap.needsUpdate = true;
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      if (this.graphicsQuality === 'medium' && this.mediumShadowMode === 'alternate') {
        this._frameCounter = (this._frameCounter + 1) & 1;
        this.renderer.shadowMap.needsUpdate = this._frameCounter === 0;
      }
      this.renderer.render(this.scene, this.camera);
    }
    if (this.isDebugMem) {
      this.debugMemTimer += dt;
      if (this.debugMemTimer >= 5.0) {
        this.debugMemTimer = 0;
        const { geometries, textures } = this.renderer.info.memory;
        const { calls } = this.renderer.info.render;
        console.log(`[Debug Mem] geometries=${geometries} textures=${textures} drawCalls=${calls}`);
      }
    }
    requestAnimationFrame(this.loop);
  }
}
