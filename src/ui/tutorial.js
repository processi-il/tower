// D2: Tutorial interattivo nei primi secondi di gioco

import { saveManager } from '../game/save.js';

export class TutorialOverlay {
  constructor(containerEl) {
    this.el = containerEl;
    this.active = false;
    this.step = 0;
    this.timer = 0;
    this.moved = false;
    this.jumped = false;
  }

  maybeStart(controlMode, force = false) {
    if (!force && saveManager.data.settings.tutorialDone) return;
    this.active = true;
    this.step = 0;
    this.timer = 0;
    this.moved = false;
    this.jumped = false;
    this.render(controlMode);
    this.el.classList.remove('hidden');
  }

  skip() {
    this.active = false;
    saveManager.data.settings.tutorialDone = true;
    saveManager.save();
    this.el.classList.add('hidden');
  }

  update(dt, { moved, jumped, nearCorner, controlMode }) {
    if (!this.active) return;
    this.timer += dt;

    if (this.step === 0) {
      if (moved) this.moved = true;
      if (this.moved && this.timer > 1.2) {
        this.step = controlMode === 'onethumb' ? 2 : 1;
        this.timer = 0;
        this.render(controlMode);
      }
    } else if (this.step === 1) {
      if (jumped) this.jumped = true;
      if (this.jumped && this.timer > 1.0) {
        this.step = 2;
        this.timer = 0;
        this.render(controlMode);
      }
    } else if (this.step === 2) {
      if ((nearCorner && jumped) || this.timer > 5.0) {
        this.skip();
      }
    }
  }

  render(controlMode) {
    const textEl = this.el.querySelector('#tutorial-text');
    if (!textEl) return;
    if (this.step === 0) {
      textEl.textContent =
        controlMode === 'onethumb'
          ? 'Trascina il dito a sinistra o destra per muoverti!'
          : 'Premi ◀ ▶ (o Frecce / A-D) per muoverti!';
    } else if (this.step === 1) {
      textEl.textContent = 'Premi SALTA (o Spazio) per salire sulle piattaforme!';
    } else {
      textEl.textContent = 'Vicino a uno spigolo, salta ancora per il calcio da spigolo!';
    }
  }
}
