import * as THREE from 'three';

let _defaultAnisotropy = 1;
const _managedTextures = new Set();

export function setGlobalTextureAnisotropy(val) {
  _defaultAnisotropy = Math.max(1, val || 1);
  _managedTextures.forEach((tex) => {
    tex.anisotropy = _defaultAnisotropy;
    tex.needsUpdate = true;
  });
}

export function configurePixelTexture(tex, isColor = true) {
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = _defaultAnisotropy;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  _managedTextures.add(tex);
  return tex;
}

export function createNormalMapFromTexture(colorTex, strength = 1.6) {
  const srcCanvas = colorTex?.image;
  if (!srcCanvas) return null;
  const w = srcCanvas.width || 64;
  const h = srcCanvas.height || 64;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) return null;
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d');
  const outImg = outCtx.createImageData(w, h);
  const outData = outImg.data;

  const lum = (x, y) => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    const idx = (cy * w + cx) * 4;
    return (srcData[idx] * 0.299 + srcData[idx + 1] * 0.587 + srcData[idx + 2] * 0.114) / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (lum(x + 1, y) - lum(x - 1, y)) * strength;
      const dy = (lum(x, y + 1) - lum(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * w + x) * 4;
      outData[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      outData[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      outData[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      outData[idx + 3] = 255;
    }
  }
  outCtx.putImageData(outImg, 0, 0);

  const nTex = new THREE.CanvasTexture(outCanvas);
  nTex.magFilter = THREE.NearestFilter;
  nTex.minFilter = THREE.LinearMipmapLinearFilter;
  nTex.generateMipmaps = true;
  nTex.anisotropy = _defaultAnisotropy;
  nTex.wrapS = colorTex.wrapS;
  nTex.wrapT = colorTex.wrapT;
  nTex.repeat.copy(colorTex.repeat);
  _managedTextures.add(nTex);
  return nTex;
}

function makePixelCanvas(size, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  drawFn(ctx, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return configurePixelTexture(tex, true);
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

export function createFragileSlabTexture(biomeId = 'awnings') {
  const tex = makePixelCanvas(64, (ctx) => {
    const isIndustrial = biomeId === 'industrial';
    const isVolcano = biomeId === 'volcano';
    const base = isVolcano ? '#292524' : isIndustrial ? '#a8a29e' : '#78716c';
    const grain = isVolcano ? '#1c1917' : isIndustrial ? '#78716c' : '#57534e';
    const crack = isVolcano ? '#f97316' : '#1c1917';

    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 64, 64);

    // Venature / scanalature longitudinali
    ctx.fillStyle = grain;
    for (let y = 6; y < 64; y += 12) {
      ctx.fillRect(0, y, 64, 2);
    }

    // Nastro bianco-rosso consumato sul bordo frontale in Cantiere
    if (isIndustrial) {
      for (let x = 0; x < 64; x += 16) {
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(x, 48, 8, 12);
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(x + 8, 48, 8, 12);
      }
      ctx.fillStyle = 'rgba(28,25,23,0.45)';
      ctx.fillRect(12, 48, 8, 12);
      ctx.fillRect(44, 50, 10, 10);
    }

    // Crepe evidenti su tutta la superficie (distinguibili anche senza colore)
    ctx.strokeStyle = crack;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(6, 4);
    ctx.lineTo(18, 22);
    ctx.lineTo(12, 38);
    ctx.lineTo(24, 58);
    ctx.moveTo(36, 2);
    ctx.lineTo(30, 20);
    ctx.lineTo(44, 34);
    ctx.lineTo(38, 60);
    ctx.moveTo(52, 8);
    ctx.lineTo(48, 28);
    ctx.lineTo(58, 46);
    ctx.stroke();
  });
  tex.repeat.set(2, 1);
  return tex;
}

export function createFragileAwningTexture(colorA, colorB) {
  return createFragileSlabTexture(colorA === '#292524' ? 'volcano' : 'awnings');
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

export function createRefugeShieldTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 64);

  // Scudo stilizzato con contorno scuro
  ctx.beginPath();
  ctx.moveTo(32, 6);
  ctx.lineTo(54, 14);
  ctx.lineTo(54, 32);
  ctx.quadraticCurveTo(54, 49, 32, 58);
  ctx.quadraticCurveTo(10, 49, 10, 32);
  ctx.lineTo(10, 14);
  ctx.closePath();

  ctx.fillStyle = '#5eead4';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#0f172a';
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(32, 13);
  ctx.lineTo(47, 19);
  ctx.lineTo(47, 31);
  ctx.quadraticCurveTo(47, 43, 32, 50);
  ctx.quadraticCurveTo(17, 43, 17, 31);
  ctx.lineTo(17, 19);
  ctx.closePath();
  ctx.fillStyle = '#fbbf24';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createFasciaPerfettaTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 16);
  ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
  ctx.fillRect(0, 0, 64, 16);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 3, 16);
  ctx.fillRect(61, 0, 3, 16);
  ctx.fillStyle = '#fef08a';
  ctx.fillRect(31, 0, 2, 16);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createEmblemaRifugioTexture(colorblind = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 72;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 64, 72);

  const traceShield = (inset) => {
    const l = 6 + inset;
    const r = 58 - inset;
    const t = 6 + inset;
    const m = 40 - inset * 0.3;
    const b = 66 - inset;
    ctx.beginPath();
    ctx.moveTo(32, t);
    ctx.lineTo(r, t + 8);
    ctx.lineTo(r, m);
    ctx.quadraticCurveTo(r, b - 10, 32, b);
    ctx.quadraticCurveTo(l, b - 10, l, m);
    ctx.lineTo(l, t + 8);
    ctx.closePath();
  };

  // Contorno scuro #0f172a (4 px o 6 px con Colori distinguibili)
  traceShield(0);
  ctx.fillStyle = '#0f172a';
  ctx.fill();

  // Bordo dorato #facc15
  const border = colorblind ? 6 : 4;
  traceShield(border);
  ctx.fillStyle = '#facc15';
  ctx.fill();

  // Scudo interno bianco
  traceShield(border + 6);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createLavaTexture() {
  const tex = makePixelCanvas(64, (ctx) => {
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(0, 0, 64, 64);

    // Chiazze arancioni
    ctx.fillStyle = '#f97316';
    for (let i = 0; i < 16; i++) {
      const x = (i * 17) % 64;
      const y = (i * 29) % 64;
      ctx.fillRect(x, y, 8, 8);
    }
    ctx.fillStyle = '#fb923c';
    for (let i = 0; i < 12; i++) {
      const x = (i * 23 + 7) % 64;
      const y = (i * 19 + 5) % 64;
      ctx.fillRect(x, y, 5, 5);
    }

    // Croste scure
    ctx.fillStyle = '#7c2d12';
    for (let i = 0; i < 10; i++) {
      const x = (i * 31 + 3) % 64;
      const y = (i * 13 + 9) % 64;
      ctx.fillRect(x, y, 6, 4);
    }

    // Bolle gialle
    ctx.fillStyle = '#fde047';
    for (let i = 0; i < 10; i++) {
      const x = (i * 19 + 11) % 64;
      const y = (i * 37 + 3) % 64;
      ctx.fillRect(x, y, 3, 3);
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(30, 30);
  return tex;
}

export function createLavaGlowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 64, 0, 0);
  grad.addColorStop(0, 'rgba(251, 146, 60, 0.75)');
  grad.addColorStop(1, 'rgba(251, 146, 60, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
