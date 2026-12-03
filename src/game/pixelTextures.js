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
  const tex = makePixelCanvas(16, (ctx) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 16, 16);

    // Subtle pixel noise
    ctx.fillStyle = 'rgba(0,0,0,0.03)';
    for (let y = 0; y < 16; y += 2) {
      for (let x = (y % 4 === 0 ? 0 : 1); x < 16; x += 3) {
        ctx.fillRect(x, y, 1, 1);
      }
    }

    // Brick mortar lines
    ctx.fillStyle = mortarHex;
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 8, 16, 1);
    ctx.fillRect(7, 0, 1, 8);
    ctx.fillRect(15, 8, 1, 8);
  });
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

export function createWindowTexture(paneHex, frameHex) {
  return makePixelCanvas(16, (ctx) => {
    ctx.fillStyle = frameHex;
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = paneHex;
    ctx.fillRect(2, 2, 5, 5);
    ctx.fillRect(9, 2, 5, 5);
    ctx.fillRect(2, 9, 5, 5);
    ctx.fillRect(9, 9, 5, 5);

    // Retro pixel shine
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(3, 3, 2, 1);
    ctx.fillRect(10, 3, 2, 1);
  });
}

export function createStripeTexture(colorA, colorB) {
  const tex = makePixelCanvas(16, (ctx) => {
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = colorB;
    ctx.fillRect(0, 0, 4, 16);
    ctx.fillRect(8, 0, 4, 16);
  });
  tex.repeat.set(2, 1);
  return tex;
}

export function createGridTexture(bgHex, lineHex) {
  const tex = makePixelCanvas(16, (ctx) => {
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, 16, 16);
    ctx.fillStyle = lineHex;
    ctx.fillRect(0, 0, 16, 1);
    ctx.fillRect(0, 0, 1, 16);
    ctx.fillRect(8, 8, 2, 2);
  });
  tex.repeat.set(4, 4);
  return tex;
}
