import * as THREE from 'three';

function makePixelCanvas(size, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  drawFn(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBrickTexture(baseHex, mortarHex, repeatX = 4, repeatY = 4) {
  const tex = makePixelCanvas(64, (ctx) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 64, 64);

    // Mattoni con 3-4 tonalità diverse e qualche mattone scheggiato
    const tones = ['rgba(255,255,255,0.06)', 'rgba(0,0,0,0.05)', 'rgba(0,0,0,0.09)', 'rgba(255,255,255,0.03)'];
    for (let row = 0; row < 8; row++) {
      const y = row * 8;
      const offset = (row % 2) * 8;
      for (let col = -1; col < 4; col++) {
        const x = col * 16 + offset;
        ctx.fillStyle = tones[(row * 3 + col + 4) % tones.length];
        ctx.fillRect(x + 1, y + 1, 14, 6);
        if ((row + col * 2) % 7 === 0) {
          ctx.fillStyle = 'rgba(0,0,0,0.14)';
          ctx.fillRect(x + 2, y + 2, 3, 2);
        }
      }
    }

    // Colature e sporco sottile
    ctx.fillStyle = 'rgba(0,0,0,0.07)';
    ctx.fillRect(10, 16, 2, 18);
    ctx.fillRect(42, 8, 2, 22);
    ctx.fillRect(26, 36, 1, 16);

    // Linee di malta
    ctx.fillStyle = mortarHex;
    for (let row = 0; row < 8; row++) {
      const y = row * 8;
      ctx.fillRect(0, y, 64, 1);
      const offset = (row % 2) * 8;
      for (let col = 0; col < 4; col++) {
        ctx.fillRect((col * 16 + offset) % 64, y, 1, 8);
      }
    }

    // Ombreggiatura più scura in basso (finto ambient occlusion)
    const grad = ctx.createLinearGradient(0, 44, 0, 64);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 44, 64, 20);
  });
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

export function createWindowTexture(paneHex, frameHex) {
  return makePixelCanvas(64, (ctx) => {
    ctx.fillStyle = frameHex;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(2, 2, 60, 60);

    // 4 vetri con riflesso e davanzale
    ctx.fillStyle = paneHex;
    ctx.fillRect(6, 6, 24, 22);
    ctx.fillRect(34, 6, 24, 22);
    ctx.fillRect(6, 32, 24, 22);
    ctx.fillRect(34, 32, 24, 22);

    // Tende laterali interne
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(6, 6, 6, 22);
    ctx.fillRect(52, 6, 6, 22);

    // Riflesso pixel
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.fillRect(9, 9, 8, 3);
    ctx.fillRect(37, 9, 8, 3);
    ctx.fillRect(9, 35, 6, 2);

    // Davanzale in basso
    ctx.fillStyle = frameHex;
    ctx.fillRect(0, 56, 64, 8);
  });
}

export function createStripeTexture(colorA, colorB) {
  const tex = makePixelCanvas(64, (ctx) => {
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = colorB;
    for (let x = 0; x < 64; x += 16) {
      ctx.fillRect(x, 0, 8, 64);
    }
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(0, 52, 64, 12);
  });
  tex.repeat.set(3, 1);
  return tex;
}

export function createFragileAwningTexture(colorA, colorB) {
  const tex = makePixelCanvas(64, (ctx) => {
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = colorB;
    for (let x = 0; x < 64; x += 16) {
      ctx.fillRect(x, 0, 8, 64);
    }
    // Toppe e strappi visibili (anche per daltonici)
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(10, 14, 14, 12);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(38, 28, 12, 10);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(14, 42);
    ctx.lineTo(26, 54);
    ctx.moveTo(42, 8);
    ctx.lineTo(54, 22);
    ctx.stroke();
  });
  tex.repeat.set(2, 1);
  return tex;
}

export function createBlinkStripeTexture(bgHex, stripeHex) {
  const tex = makePixelCanvas(64, (ctx) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 64, 64);
    ctx.fillStyle = stripeHex;
    for (let i = -64; i < 128; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 8, 0);
      ctx.lineTo(i - 24, 64);
      ctx.lineTo(i - 32, 64);
      ctx.closePath();
      ctx.fill();
    }
  });
  tex.repeat.set(2, 1);
  return tex;
}

export function createGridTexture(bgHex, lineHex) {
  const tex = makePixelCanvas(64, (ctx) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 64, 64);
    // Finto riflesso diagonale sui pannelli
    const grad = ctx.createLinearGradient(0, 0, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.08)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    ctx.fillStyle = lineHex;
    for (let i = 0; i < 64; i += 16) {
      ctx.fillRect(0, i, 64, 1);
      ctx.fillRect(i, 0, 1, 64);
    }
    ctx.fillRect(31, 31, 3, 3);
  });
  tex.repeat.set(4, 4);
  return tex;
}

export function createRadialGlowTexture(innerRgba = 'rgba(255,255,255,0.9)', outerRgba = 'rgba(255,255,255,0)') {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(1, outerRgba);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
