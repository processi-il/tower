// Facciata compatibile per tutto il gioco: motore WebAudio + effetti pre-renderizzati + musica adattiva

import { AudioMotore } from './audio/motore.js';
import { EffettiAudio } from './audio/effetti.js';
import { MusicaProcedurale } from './audio/musica.js';

class SoundFacade {
  constructor() {
    this.motore = new AudioMotore();
    this.effetti = new EffettiAudio(this.motore);
    this.musica = new MusicaProcedurale(this.motore);

    this.motore.bindFirstTouchUnlock(() => {
      this.effetti.prerenderAll();
      if (this.musica.mode === 'home') {
        this.musica.setState({ mode: 'home' });
      }
    });
  }

  get muted() {
    return this.motore.muted;
  }

  get sfxVolume() {
    return this.motore.sfxVolume;
  }

  get musicVolume() {
    return this.motore.musicVolume;
  }

  ensureContext() {
    const ctx = this.motore.ensureContext();
    if (ctx) this.effetti.prerenderAll();
    return ctx;
  }

  suspend() {
    this.motore.suspend();
  }

  resume() {
    this.motore.resume();
  }

  setVolumes(sfxVol, musicVol) {
    this.motore.setVolumes(sfxVol, musicVol);
    if (this.motore.ctx && !this.motore.muted) {
      this.musica.setState({});
    }
  }

  setUiEnabled(enabled) {
    this.motore.setUiEnabled(enabled);
  }

  setMuted(m) {
    this.motore.setMuted(m);
    if (m) {
      this.musica.stop();
    } else if (this.motore.ctx) {
      this.musica.setState({});
    }
  }

  setMusicState(opts) {
    this.musica.setState(opts);
  }

  jump(isBoosted = false) { this.effetti.jump(isBoosted); }
  land(platType, biomeId) { this.effetti.land(platType, biomeId); }
  perfectNote(combo, biomeId) { this.effetti.perfectNote(combo, biomeId); }
  comboMilestone() { this.effetti.comboMilestone(); }
  furiaInizio() { this.effetti.furiaInizio(); }
  furiaFine() { this.effetti.furiaFine(); }
  wallKick() { this.effetti.wallKick(); }
  bounce() { this.effetti.bounce(); }
  fan() { this.effetti.fan(); }
  crack() { this.effetti.crack(); }
  blinkWarn() { this.effetti.blinkWarn(); }
  blinkOff() { this.effetti.blinkOff(); }
  coin(rateOverride = null) { this.effetti.coin(rateOverride); }
  heart() { this.effetti.heart(); }
  magnet() { this.effetti.magnet(); }
  powerup() { this.effetti.powerup(); }
  shieldPickup() { this.effetti.shieldPickup(); }
  shieldBreak() { this.effetti.shieldBreak(); }
  rocketStart() { this.effetti.rocketStart(); }
  rocketEnd() { this.effetti.rocketEnd(); }
  slowmoStart() { this.effetti.slowmoStart(); }
  slowmoEnd() { this.effetti.slowmoEnd(); }
  hazardWarn(pan = 0) { this.effetti.hazardWarn(pan); }
  fallingImpact(biomeId) { this.effetti.fallingImpact(biomeId); }
  refugeBlock() { this.effetti.refugeBlock(); }
  refugeEnter() { this.effetti.refugeEnter(); }
  refugeExit() { this.effetti.refugeExit(); }
  barricadeWarn() { this.effetti.barricadeWarn(); }
  barricadeActivate() { this.effetti.barricadeActivate(); }
  giantWarn() { this.effetti.giantWarn(); }
  giantWhoosh(pan = 0) { this.effetti.giantWhoosh(pan); }
  windWarn() { this.effetti.windWarn(); }
  windGust() { this.effetti.windGust(); }
  lavaTick(proximity) { this.effetti.lavaTick(proximity); }
  hit() { this.effetti.hit(); }
  heartbeatTick() { this.effetti.heartbeatTick(); }
  zoneUp(biomeId) { this.effetti.zoneUp(biomeId); }
  checkpointReached() { this.effetti.checkpointReached(); }
  checkpointContinue() { this.effetti.checkpointContinue(); }
  gardenEnter() { this.effetti.gardenEnter(); }
  chestSpotted() { this.effetti.chestSpotted(); }
  chestCollected() { this.effetti.chestCollected(); }
  newRecord() { this.effetti.newRecord(); }
  countdownBeep(isGo = false) { this.effetti.countdownBeep(isGo); }
  pauseSound() { this.effetti.pauseSound(); }
  resumeSound() { this.effetti.resumeSound(); }
  gameOver() { this.effetti.gameOver(); }
  uiClick() { this.effetti.uiClick(); }
  uiToggle() { this.effetti.uiToggle(); }
  uiTab() { this.effetti.uiTab(); }
  uiPanel() { this.effetti.uiPanel(); }
  shopBuy() { this.effetti.shopBuy(); }
  shopFail() { this.effetti.shopFail(); }
  equipSkin() { this.effetti.equipSkin(); }
  missionComplete() { this.effetti.missionComplete(); }
  achievementUnlock() { this.effetti.achievementUnlock(); }
  dailyReward() { this.effetti.dailyReward(); }
  chestBounce() { this.effetti.chestBounce(); }
  chestCharge(step) { this.effetti.chestCharge(step); }
  chestBurst() { this.effetti.chestBurst(); }
  chestReveal(rarity) { this.effetti.chestReveal(rarity); }
}

export const sound = new SoundFacade();
