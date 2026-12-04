// D2: Tutorial interattivo nei primi secondi di gioco

import { saveManager } from '../game/save.js';
import { shortestSDiff } from '../game/towerMath.js';
import { traccia } from '../game/telemetria.js';

function isTouchDevice() {
  return (
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0)
  );
}

export class TutorialOverlay {
  constructor(containerEl) {
    this.el = containerEl;
    this.active = false;
    this.step = 0;
    this.timer = 0;
    this.startS = null;
    this.maxDistMoved = 0;
    this.waitingCorner = false;
    this.step1Shown = false;
  }

  maybeStart(force = false) {
    if (!force && saveManager.data.settings.tutorialDone) return;
    this.active = true;
    this.step = 0;
    this.timer = 0;
    this.startS = null;
    this.maxDistMoved = 0;
    this.waitingCorner = false;
    this.step1Shown = false;
    this.render();
    this.el?.classList.remove('hidden');
  }

  hide() {
    this.el?.classList.add('hidden');
  }

  skip() {
    this.active = false;
    saveManager.data.settings.tutorialDone = true;
    saveManager.save();
    this.el?.classList.add('hidden');
  }

  update(dt, { s, landings, vy, nearCorner }) {
    if (!this.active) return;
    this.timer += dt;

    if (this.step === 0) {
      if (this.startS === null && typeof s === 'number') {
        this.startS = s;
      }
      if (this.startS !== null && typeof s === 'number') {
        this.maxDistMoved = Math.max(this.maxDistMoved, Math.abs(shortestSDiff(this.startS, s)));
      }
      if (this.maxDistMoved >= 1.0) {
        traccia('tutorial_passo', { passo: 1, secondi: Number(this.timer.toFixed(1)) });
        this.step = 1;
        this.timer = 0;
        this.el?.classList.add('hidden');
      }
    } else if (this.step === 1) {
      if (landings >= 2 && !this.waitingCorner) {
        if (!this.step1Shown) {
          this.step1Shown = true;
          this.render();
          this.el?.classList.remove('hidden');
        }
        if (this.timer >= 2.2) {
          traccia('tutorial_passo', { passo: 2, secondi: Number(this.timer.toFixed(1)) });
          this.step = 2;
          this.timer = 0;
          this.waitingCorner = true;
          this.el?.classList.add('hidden');
        }
      }
    } else if (this.step === 2) {
      if (this.waitingCorner) {
        if (nearCorner && vy < 0) {
          this.waitingCorner = false;
          this.timer = 0;
          this.render();
          this.el?.classList.remove('hidden');
        }
      } else if (this.timer >= 3.2) {
        traccia('tutorial_passo', { passo: 3, secondi: Number(this.timer.toFixed(1)) });
        this.skip();
      }
    }
  }

  render() {
    const textEl = this.el?.querySelector('#tutorial-text');
    const handEl = this.el?.querySelector('.tutorial-hand');
    if (!textEl) return;
    if (this.step === 0) {
      textEl.textContent = isTouchDevice()
        ? 'Trascina per muoverti'
        : 'Trascina con il mouse o usa ← →';
      if (handEl) handEl.style.display = '';
    } else if (this.step === 1) {
      textEl.textContent = "Salti da solo: guida l'atterraggio";
      if (handEl) handEl.style.display = 'none';
    } else {
      textEl.textContent = "Allo spigolo, spingi verso l'angolo per rimbalzare";
      if (handEl) handEl.style.display = 'none';
    }
  }
}
