// Pannello Debug (?debug=1) — il pulsante FASE è attivo solo in sviluppo (import.meta.env.DEV)
import { awardChest, ensureChestState, CHEST_TYPES } from '../game/chests.js';
import { saveManager } from '../game/save.js';
import { sound } from '../game/audio.js';
import { ultimiEventi } from '../game/telemetria.js';
import { varianti, impostaVarianteDebug, ripristinaVariantiDebug } from '../game/varianti.js';

export function initDebugPanel(game) {
  if (!import.meta.env.DEV) return null;
  const params = new URLSearchParams(window.location.search);
  if (params.get('debug') !== '1') return null;

  const panel = document.createElement('div');
  panel.id = 'debug-panel';
  panel.innerHTML = `
    <div class="dbg-title">DEBUG (?debug=1)</div>
    <div id="dbg-stats" class="dbg-stats">FPS: -- | 1%: -- | -- ms</div>
    <div id="dbg-draw" class="dbg-stats">Draw: -- | Tri: -- | Obj: --</div>
    <div id="dbg-mem" class="dbg-stats">Geo: -- | Tex: -- | Prog: --</div>
    <div id="dbg-cam" class="dbg-stats">Cam: -- °/s (max 3s: --)</div>
    <canvas id="dbg-cam-chart" width="120" height="40" style="display:block;margin-top:4px;background:rgba(0,0,0,0.45);border-radius:4px;"></canvas>
    <div class="dbg-actions">
      <button data-pw="magnet">🧲</button>
      <button data-pw="shield">🛡️</button>
      <button data-pw="rocket">🚀 Dai razzo</button>
      <button data-pw="slowmo">⏱️</button>
      <button data-pw="heart">❤️</button>
      <button id="dbg-coins">+100🪙</button>
      <button id="dbg-rain">🌧️ Pioggia di oggetti</button>
      <button id="dbg-next-refuge">🏛️ Prossimo Rifugio</button>
      <button id="dbg-refuge-zone">🔲 Zona protetta: OFF</button>
    </div>
    <div class="dbg-actions">
      <button data-cpdeath="10">💀 CP +10m</button>
      <button data-cpdeath="30">💀 CP +30m</button>
      <button data-cpdeath="45">💀 CP +45m</button>
    </div>
    <div class="dbg-actions">
      <button data-chest="legno">+Legno</button>
      <button data-chest="argento">+Arg</button>
      <button data-chest="oro">+Oro</button>
      <button data-chest="cristallo">+Cris</button>
    </div>
    <div class="dbg-actions">
      <button id="dbg-chest-complete">Completa sblocco</button>
      <button id="dbg-chest-fill">Riempi slot con bauli pronti</button>
      <button id="dbg-chest-reset">Azzera bauli</button>
      <button id="dbg-sounds-toggle">🔊 Suoni</button>
      <button id="dbg-tel-toggle">📊 Telemetria</button>
      <button id="dbg-var-toggle">🎛️ Varianti</button>
      <label style="font-size:10px;display:inline-flex;align-items:center;gap:4px;"><input id="dbg-count-obj" type="checkbox" /> Conta oggetti</label>
    </div>
    <div id="dbg-sounds-box" style="display:none;max-height:180px;overflow-y:auto;margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.2);"></div>
    <div id="dbg-tel-box" style="display:none;max-height:200px;overflow-y:auto;margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.2);font-size:10px;"></div>
    <div id="dbg-var-box" style="display:none;margin-top:6px;padding-top:6px;border-top:1px solid rgba(255,255,255,0.2);font-size:10px;"></div>
  `;
  document.getElementById('game-shell')?.appendChild(panel);

  panel.querySelectorAll('button[data-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.blur();
      game.activatePowerup(btn.dataset.pw);
    });
  });

  const coinsBtn = panel.querySelector('#dbg-coins');
  coinsBtn?.addEventListener('click', () => {
    coinsBtn.blur();
    game.runCoins += 100;
    game.updateHUD();
  });

  const rainBtn = panel.querySelector('#dbg-rain');
  rainBtn?.addEventListener('click', () => {
    rainBtn.blur();
    for (let i = 0; i < 5; i++) {
      game.hazardManager.spawnFallingHazard(
        game.player.s + (i - 2) * 0.25,
        game.player.y + 7 + i * 1.4,
        game.currentBiomeId,
        1.0
      );
    }
  });

  const nextRefugeBtn = panel.querySelector('#dbg-next-refuge');
  nextRefugeBtn?.addEventListener('click', () => {
    nextRefugeBtn.blur();
    const target = game.debugTeleportNextRefuge?.();
    if (target) {
      game.onShowToast?.(`Rifugio a ${Math.floor(target.y)} m`);
    }
  });

  let showRefugeZone = false;
  const refugeZoneBtn = panel.querySelector('#dbg-refuge-zone');
  refugeZoneBtn?.addEventListener('click', () => {
    refugeZoneBtn.blur();
    showRefugeZone = !showRefugeZone;
    game.setDebugShowRefugeZone?.(showRefugeZone);
    refugeZoneBtn.textContent = showRefugeZone ? '🔲 Zona protetta: ON' : '🔲 Zona protetta: OFF';
  });

  panel.querySelectorAll('button[data-cpdeath]').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.blur();
      const offset = Number(btn.dataset.cpdeath || 30);
      game.debugSimulateDeathAboveCheckpoint?.(offset);
    });
  });

  panel.querySelectorAll('button[data-chest]').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.blur();
      const res = awardChest(btn.dataset.chest);
      game.onReturnHome?.();
      if (res?.status === 'converted') {
        game.onShowToast?.(`Slot pieni: baule convertito in ${res.coins} monete`);
      } else if (res) {
        game.onShowToast?.(`Debug: ${res.name} aggiunto`);
      }
    });
  });

  panel.querySelector('#dbg-chest-complete')?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    const ch = ensureChestState();
    const target = ch.slots.find((s) => s && s.unlocking) || ch.slots.find(Boolean);
    if (target) {
      target.unlockedMeters = CHEST_TYPES[target.type]?.meters || 60;
      target.unlocking = false;
      saveManager.save();
      game.onReturnHome?.();
      game.onShowToast?.('Debug: sblocco baule completato');
    }
  });

  panel.querySelector('#dbg-chest-fill')?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    const ch = ensureChestState();
    const order = ['legno', 'argento', 'oro', 'cristallo'];
    for (let i = 0; i < 4; i++) {
      const type = order[i];
      ch.slots[i] = {
        id: ch.nextId++,
        type,
        unlockedMeters: CHEST_TYPES[type].meters,
        unlocking: false,
        obtainedAt: Date.now(),
      };
    }
    saveManager.save();
    game.onReturnHome?.();
    game.onShowToast?.('Debug: 4 bauli pronti negli slot');
  });

  panel.querySelector('#dbg-chest-reset')?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    const ch = ensureChestState();
    ch.slots = [null, null, null, null];
    ch.queue = [];
    ch.chestsSinceNewItem = 0;
    saveManager.save();
    game.onReturnHome?.();
    game.onShowToast?.('Debug: bauli azzerati');
  });

  const soundsBox = panel.querySelector('#dbg-sounds-box');
  panel.querySelector('#dbg-sounds-toggle')?.addEventListener('click', (e) => {
    e.currentTarget.blur();
    if (!soundsBox) return;
    const isOpen = soundsBox.style.display !== 'none';
    soundsBox.style.display = isOpen ? 'none' : 'block';
    if (!soundsBox.dataset.built) {
      soundsBox.dataset.built = '1';
      const sfxList = [
        ['Salto', () => sound.jump(false)],
        ['Atterraggio pietra', () => sound.land('balcony', 'balconies')],
        ['Atterraggio stoffa', () => sound.land('awning', 'awnings')],
        ['Atterraggio metallo', () => sound.land('moving', 'industrial')],
        ['Atterraggio vetro', () => sound.land('ice_glass', 'stratosphere')],
        ['Perfetto ×3', () => sound.perfectNote(3, 'balconies')],
        ['Traguardo combo', () => sound.comboMilestone()],
        ['Calcio spigolo', () => sound.wallKick()],
        ['Tenda', () => sound.bounce()],
        ['Ventola', () => sound.fan()],
        ['Tenda fragile', () => sound.crack()],
        ['Blink avviso', () => sound.blinkWarn()],
        ['Blink off', () => sound.blinkOff()],
        ['Moneta', () => sound.coin()],
        ['Cuore', () => sound.heart()],
        ['Magnete', () => sound.magnet()],
        ['Scudo +', () => sound.shieldPickup()],
        ['Scudo rotto', () => sound.shieldBreak()],
        ['Razzo start', () => sound.rocketStart()],
        ['Razzo fine', () => sound.rocketEnd()],
        ['Slowmo start', () => sound.slowmoStart()],
        ['Slowmo fine', () => sound.slowmoEnd()],
        ['Caduta avviso ←', () => sound.hazardWarn(-0.8)],
        ['Caduta avviso →', () => sound.hazardWarn(0.8)],
        ['Impatto vaso', () => sound.fallingImpact('balconies')],
        ['Impatto legno', () => sound.fallingImpact('awnings')],
        ['Impatto metallo', () => sound.fallingImpact('industrial')],
        ['Rifugio blocca', () => sound.refugeBlock()],
        ['Rifugio entra', () => sound.refugeEnter()],
        ['Rifugio esci', () => sound.refugeExit()],
        ['Barricata avviso', () => sound.barricadeWarn()],
        ['Barricata attiva', () => sound.barricadeActivate()],
        ['Trave avviso', () => sound.giantWarn()],
        ['Trave whoosh', () => sound.giantWhoosh(0.5)],
        ['Vento avviso', () => sound.windWarn()],
        ['Vento raffica', () => sound.windGust()],
        ['Lava', () => sound.lavaTick(0.8)],
        ['Colpo', () => sound.hit()],
        ['Battito 1 vita', () => sound.heartbeatTick()],
        ['Cambio bioma', () => sound.zoneUp('neon')],
        ['Checkpoint', () => sound.checkpointReached()],
        ['Continua CP', () => sound.checkpointContinue()],
        ['Giardino', () => sound.gardenEnter()],
        ['Baule visto', () => sound.chestSpotted()],
        ['Baule preso', () => sound.chestCollected()],
        ['Nuovo record', () => sound.newRecord()],
        ['3-2-1', () => sound.countdownBeep(false)],
        ['Via!', () => sound.countdownBeep(true)],
        ['Pausa', () => sound.pauseSound()],
        ['Ripresa', () => sound.resumeSound()],
        ['Game Over', () => sound.gameOver()],
        ['UI click', () => sound.uiClick()],
        ['Acquisto', () => sound.shopBuy()],
        ['Monete insuff.', () => sound.shopFail()],
        ['Skin', () => sound.equipSkin()],
        ['Missione', () => sound.missionComplete()],
        ['Traguardo', () => sound.achievementUnlock()],
        ['Giornaliero', () => sound.dailyReward()],
        ['Baule rimbalzo', () => sound.chestBounce()],
        ['Baule carica', () => sound.chestCharge(2)],
        ['Baule scoppia', () => sound.chestBurst()],
        ['Baule Leggendario', () => sound.chestReveal('leggendario')],
      ];
      const musicList = [
        ['🎵 Home', () => sound.setMusicState({ mode: 'home' })],
        ['🎵 Balconi S1', () => sound.setMusicState({ mode: 'playing', biomeId: 'balconies', layer: 1 })],
        ['🎵 Balconi S2', () => sound.setMusicState({ mode: 'playing', biomeId: 'balconies', layer: 2 })],
        ['🎵 Balconi S3', () => sound.setMusicState({ mode: 'playing', biomeId: 'balconies', layer: 3 })],
        ['🎵 Tende', () => sound.setMusicState({ mode: 'playing', biomeId: 'awnings', layer: 3 })],
        ['🎵 Cantiere', () => sound.setMusicState({ mode: 'playing', biomeId: 'industrial', layer: 3 })],
        ['🎵 Grattacielo', () => sound.setMusicState({ mode: 'playing', biomeId: 'neon', layer: 3 })],
        ['🎵 Stratosfera', () => sound.setMusicState({ mode: 'playing', biomeId: 'stratosphere', layer: 3 })],
        ['🎵 Tempesta', () => sound.setMusicState({ mode: 'playing', biomeId: 'storm', layer: 3 })],
        ['🎵 Vulcano', () => sound.setMusicState({ mode: 'playing', biomeId: 'volcano', layer: 3 })],
        ['🎵 Giardino', () => sound.setMusicState({ mode: 'playing', biomeId: 'garden', layer: 3 })],
        ['🎵 Pausa', () => sound.setMusicState({ mode: 'paused' })],
        ['🎵 Stop', () => sound.setMusicState({ mode: 'off' })],
      ];
      const all = [...musicList, ...sfxList];
      soundsBox.className = 'dbg-actions';
      for (const [label, fn] of all) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.addEventListener('click', () => {
          b.blur();
          sound.ensureContext();
          fn();
        });
        soundsBox.appendChild(b);
      }
    }
  });

  const varToggleBtn = panel.querySelector('#dbg-var-toggle');
  const varBox = panel.querySelector('#dbg-var-box');
  function renderVarBox() {
    if (!varBox) return;
    const camOpts = ['attuale', 'B', 'C']
      .map(
        (c) =>
          `<button data-vcam="${c}" style="font-weight:${varianti.camera === c ? '700' : '400'};border:${varianti.camera === c ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.2)'};">${c}</button>`
      )
      .join(' ');
    const boolKeys = [
      ['avvisiCompatti', 'Avvisi compatti'],
      ['minaccia', 'Minaccia che sale'],
      ['furia', 'Furia'],
      ['bersaglio', 'Bersaglio'],
      ['ripartenzaRapida', 'Ripartenza rapida'],
      ['spigoloCostante', 'Spigolo senza accelerazione'],
      ['zonaPerfettaLarga', 'Zona perfetta larga'],
      ['tettoRifugioElastico', 'Tetto Rifugio elastico'],
    ];
    const boolRows = boolKeys
      .map(
        ([k, label]) =>
          `<label style="display:flex;justify-content:space-between;align-items:center;margin:2px 0;gap:6px;">
            <span>${label}</span>
            <input type="checkbox" data-vkey="${k}" ${varianti[k] ? 'checked' : ''} />
          </label>`
      )
      .join('');
    varBox.innerHTML = `
      <div style="margin-bottom:4px;">Camera: ${camOpts}</div>
      <div style="margin-bottom:4px;">Ombre Media:
        <select id="dbg-med-shadow" style="background:#0f172a;color:#e2e8f0;border:1px solid rgba(255,255,255,0.2);font-size:10px;">
          <option value="alternate" ${game.mediumShadowMode === 'alternate' ? 'selected' : ''}>ogni 2 frame</option>
          <option value="every" ${game.mediumShadowMode === 'every' ? 'selected' : ''}>ogni frame</option>
          <option value="off" ${game.mediumShadowMode === 'off' ? 'selected' : ''}>spente</option>
        </select>
      </div>
      ${boolRows}
      <div style="display:flex;gap:4px;margin-top:4px;">
        <button id="dbg-var-all-off" type="button">Tutte OFF</button>
        <button id="dbg-var-reset" type="button">Predefinite</button>
      </div>
    `;
    varBox.querySelectorAll('button[data-vcam]').forEach((b) => {
      b.addEventListener('click', () => {
        impostaVarianteDebug('camera', b.dataset.vcam);
        renderVarBox();
      });
    });
    varBox.querySelector('#dbg-med-shadow')?.addEventListener('change', (e) => {
      game.mediumShadowMode = e.target.value;
      if (game.graphicsQuality === 'medium') {
        game.renderer.shadowMap.enabled = game.mediumShadowMode !== 'off';
        game.renderer.shadowMap.autoUpdate = game.mediumShadowMode === 'every';
      }
    });
    varBox.querySelectorAll('input[data-vkey]').forEach((inp) => {
      inp.addEventListener('change', () => {
        impostaVarianteDebug(inp.dataset.vkey, inp.checked);
      });
    });
    varBox.querySelector('#dbg-var-all-off')?.addEventListener('click', () => {
      impostaVarianteDebug('camera', 'attuale');
      for (const [k] of boolKeys) impostaVarianteDebug(k, false);
      renderVarBox();
    });
    varBox.querySelector('#dbg-var-reset')?.addEventListener('click', () => {
      ripristinaVariantiDebug();
      renderVarBox();
    });
  }
  varToggleBtn?.addEventListener('click', () => {
    varToggleBtn.blur();
    if (!varBox) return;
    const show = varBox.style.display === 'none';
    varBox.style.display = show ? 'block' : 'none';
    if (show) renderVarBox();
  });

  const telToggleBtn = panel.querySelector('#dbg-tel-toggle');
  const telBox = panel.querySelector('#dbg-tel-box');
  function renderTelBox() {
    if (!telBox || telBox.style.display === 'none') return;
    const evs = ultimiEventi();
    const ultimi10 = evs.slice(-10).reverse();
    const righe = ultimi10
      .map((ev) => {
        const datiStr = JSON.stringify(ev.dati || {});
        const abbr = datiStr.length > 64 ? `${datiStr.slice(0, 61)}...` : datiStr;
        return `<div style="margin:2px 0;word-break:break-all;"><strong>${ev.nome}</strong> <span style="opacity:0.75">${abbr}</span></div>`;
      })
      .join('');
    telBox.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
        <span>Buffer: <strong>${evs.length}</strong> eventi</span>
        <button id="dbg-tel-copy" type="button">Copia JSON</button>
      </div>
      ${righe || '<div style="opacity:0.6">Nessun evento</div>'}
    `;
    telBox.querySelector('#dbg-tel-copy')?.addEventListener('click', () => {
      const json = JSON.stringify(ultimiEventi(), null, 2);
      navigator.clipboard?.writeText(json).catch(() => {});
      game.onShowToast?.('JSON telemetria copiato');
    });
  }
  telToggleBtn?.addEventListener('click', () => {
    telToggleBtn.blur();
    if (!telBox) return;
    const show = telBox.style.display === 'none';
    telBox.style.display = show ? 'block' : 'none';
    if (show) renderTelBox();
  });

  const statsEl = panel.querySelector('#dbg-stats');
  const drawEl = panel.querySelector('#dbg-draw');
  const memEl = panel.querySelector('#dbg-mem');
  const camEl = panel.querySelector('#dbg-cam');
  const chartCanvas = panel.querySelector('#dbg-cam-chart');
  const chartCtx = chartCanvas?.getContext('2d');

  let lastFrameTime = performance.now();
  let lastCheck = performance.now();
  let lastObjCountTime = 0;
  let deepObjCount = 0;
  const frameSamples = []; // { t, dtMs }
  const camSamples = []; // { t, deg }
  let warnedScroll = false;

  const debugSnapshot = {
    fpsAvg: 0,
    fps1Pct: 0,
    frameMs: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    deepObjects: 0,
    camDeg: 0,
    camMax3s: 0,
  };
  window.__TOWER_DEBUG__ = debugSnapshot;

  return {
    tick(now) {
      const dtMs = Math.max(0.1, now - lastFrameTime);
      lastFrameTime = now;
      frameSamples.push({ t: now, dtMs });
      while (frameSamples.length > 0 && now - frameSamples[0].t > 5000) {
        frameSamples.shift();
      }

      const deg = game.cameraAngVelDeg || 0;
      camSamples.push({ t: now, deg });
      while (camSamples.length > 0 && now - camSamples[0].t > 3000) {
        camSamples.shift();
      }

      const countObjChk = panel.querySelector('#dbg-count-obj');
      if (countObjChk?.checked && now - lastObjCountTime >= 2000) {
        lastObjCountTime = now;
        let count = 0;
        game.scene.traverse(() => {
          count += 1;
        });
        deepObjCount = count;
      } else if (!countObjChk?.checked) {
        deepObjCount = '--';
      }

      const elapsed = now - lastCheck;
      if (elapsed >= 500) {
        lastCheck = now;
        let totalMs = 0;
        const dts = [];
        for (let i = 0; i < frameSamples.length; i++) {
          const v = frameSamples[i].dtMs;
          totalMs += v;
          dts.push(v);
        }
        const avgMs = dts.length ? totalMs / dts.length : 16.6;
        const fpsAvg = Math.round(1000 / avgMs);
        dts.sort((a, b) => b - a);
        const topCount = Math.max(1, Math.ceil(dts.length * 0.01));
        let slowSum = 0;
        for (let i = 0; i < topCount; i++) slowSum += dts[i];
        const fps1Pct = Math.round(1000 / (slowSum / topCount));

        const { geometries, textures } = game.renderer.info.memory;
        const { calls, triangles } = game.renderer.info.render;
        const programs = game.renderer.info.programs ? game.renderer.info.programs.length : 0;

        const shell = document.querySelector('#game-shell');
        if (shell && shell.scrollWidth > shell.clientWidth && !warnedScroll) {
          warnedScroll = true;
          console.warn(
            `[DEBUG] #game-shell overflow orizzontale: scrollWidth=${shell.scrollWidth} > clientWidth=${shell.clientWidth}`
          );
        } else if (shell && shell.scrollWidth <= shell.clientWidth) {
          warnedScroll = false;
        }
        if (statsEl) {
          statsEl.textContent = `FPS: ${fpsAvg} | 1%: ${fps1Pct} | ${avgMs.toFixed(1)} ms`;
        }
        if (drawEl) {
          drawEl.textContent = `Draw: ${calls} | Tri: ${triangles} | Obj: ${deepObjCount}`;
        }
        if (memEl) {
          const p0 = game.precompiledProgramsCount || 0;
          const extraProg = Math.max(0, programs - p0);
          memEl.textContent = `Geo: ${geometries} | Tex: ${textures} | Prog: ${programs} (+${extraProg})`;
        }
        let maxDeg = 0;
        for (let i = 0; i < camSamples.length; i++) {
          if (camSamples[i].deg > maxDeg) maxDeg = camSamples[i].deg;
        }
        if (camEl) {
          camEl.textContent = `Cam: ${Math.round(deg)} °/s (max 3s: ${Math.round(maxDeg)})`;
        }
        renderTelBox();

        debugSnapshot.fpsAvg = fpsAvg;
        debugSnapshot.fps1Pct = fps1Pct;
        debugSnapshot.frameMs = Number(avgMs.toFixed(2));
        debugSnapshot.drawCalls = calls;
        debugSnapshot.triangles = triangles;
        debugSnapshot.geometries = geometries;
        debugSnapshot.textures = textures;
        debugSnapshot.programs = programs;
        debugSnapshot.deepObjects = deepObjCount;
        debugSnapshot.camDeg = Math.round(deg);
        debugSnapshot.camMax3s = Math.round(maxDeg);
        if (chartCtx && chartCanvas) {
          const w = chartCanvas.width;
          const h = chartCanvas.height;
          chartCtx.clearRect(0, 0, w, h);
          // Linea soglia 150 °/s
          const limitY = h - (150 / 200) * h;
          chartCtx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
          chartCtx.lineWidth = 1;
          chartCtx.beginPath();
          chartCtx.moveTo(0, limitY);
          chartCtx.lineTo(w, limitY);
          chartCtx.stroke();

          if (camSamples.length > 1) {
            chartCtx.strokeStyle = '#38bdf8';
            chartCtx.lineWidth = 1.5;
            chartCtx.beginPath();
            const n = camSamples.length;
            for (let i = 0; i < n; i++) {
              const x = (i / (n - 1)) * w;
              const y = h - Math.min(1, camSamples[i].deg / 200) * h;
              if (i === 0) chartCtx.moveTo(x, y);
              else chartCtx.lineTo(x, y);
            }
            chartCtx.stroke();
          }
        }
      }
    },
  };
}
