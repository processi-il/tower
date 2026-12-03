// Pannello Debug (?debug=1) — non tocca il pulsante FASE esistente

export function initDebugPanel(game) {
  const params = new URLSearchParams(window.location.search);
  if (params.get('debug') !== '1') return null;

  const panel = document.createElement('div');
  panel.id = 'debug-panel';
  panel.innerHTML = `
    <div class="dbg-title">DEBUG (?debug=1)</div>
    <div id="dbg-stats" class="dbg-stats">FPS: -- | Obj: --</div>
    <div id="dbg-mem" class="dbg-stats">Geo: -- | Tex: -- | Seed: --</div>
    <div class="dbg-actions">
      <button data-pw="magnet">🧲</button>
      <button data-pw="shield">🛡️</button>
      <button data-pw="rocket">🚀</button>
      <button data-pw="slowmo">⏱️</button>
      <button data-pw="heart">❤️</button>
      <button id="dbg-coins">+100🪙</button>
    </div>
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

  const statsEl = panel.querySelector('#dbg-stats');
  const memEl = panel.querySelector('#dbg-mem');

  let frames = 0;
  let lastCheck = performance.now();

  return {
    tick(now) {
      frames += 1;
      const elapsed = now - lastCheck;
      if (elapsed >= 500) {
        const fps = Math.round((frames * 1000) / elapsed);
        frames = 0;
        lastCheck = now;
        const { geometries, textures } = game.renderer.info.memory;
        const { calls } = game.renderer.info.render;
        if (statsEl) {
          statsEl.textContent = `FPS: ${fps} | Obj: ${game.scene.children.length} | Draw: ${calls}`;
        }
        if (memEl) {
          memEl.textContent = `Geo: ${geometries} | Tex: ${textures} | Seed: ${game.platformManager.seed}`;
        }
      }
    },
  };
}
