import * as THREE from 'three';

export const TOWER_HALF = 3.0;
export const FACE_WIDTH = TOWER_HALF * 2.0; // 6.0
export const PERIMETER = FACE_WIDTH * 4.0; // 24.0

export const GRAVITY = -32.0;
export const JUMP_VEL = 13.8;
export const REFUGE_SIDE_MARGIN = 0.5;
export const RIFUGIO_SBALZO_TETTO = 1.0;
export const OFFSET_GIOCATORE = 0.78;
export const RIFUGIO_SOTTO = 1.6;
export const RIFUGIO_SOPRA = 0.6;
export const RIFUGIO_INIZIO_TETTO = 0.4;
export const RIFUGIO_MARGINE = 0.3;

let _refugePlayerHeight = 1.45;
export function setRefugePlayerHeight(h) {
  if (Number.isFinite(h) && h > 0.5) {
    _refugePlayerHeight = h;
  }
}

export function altezzaRifugio(gravityScale = 1.0) {
  const g = Math.max(0.1, gravityScale || 1.0);
  const apicePiedi = (JUMP_VEL * JUMP_VEL) / (2 * Math.abs(GRAVITY) * g);
  return apicePiedi + _refugePlayerHeight + 0.4;
}

export function wrapS(s) {
  return ((s % PERIMETER) + PERIMETER) % PERIMETER;
}

export function shortestSDiff(fromS, toS) {
  return ((toS - fromS + PERIMETER * 1.5) % PERIMETER) - PERIMETER * 0.5;
}

const FACE_NORMALS = [
  new THREE.Vector2(0, 1),   // Face 0: +Z
  new THREE.Vector2(1, 0),   // Face 1: +X
  new THREE.Vector2(0, -1),  // Face 2: -Z
  new THREE.Vector2(-1, 0),  // Face 3: -X
];

/**
 * Returns world X, Z, outward angle (radians around Y), and face index
 * for a given perimeter coordinate `s` and radial distance `offset` from the wall.
 * Smoothly blends the outward normal near corners so turning feels fluid.
 */
export function getPerimeterTransformInto(s, offset = 0.75, out = {}) {
  const ws = wrapS(s);
  const face = Math.floor(ws / FACE_WIDTH);
  const local = ws - face * FACE_WIDTH; // 0..6
  const u = local - TOWER_HALF; // -3..+3

  let wx = 0;
  let wz = 0;
  if (face === 0) {
    wx = u;
    wz = TOWER_HALF;
  } else if (face === 1) {
    wx = TOWER_HALF;
    wz = -u;
  } else if (face === 2) {
    wx = -u;
    wz = -TOWER_HALF;
  } else {
    wx = -TOWER_HALF;
    wz = u;
  }

  // Smooth corner normal blending
  const blend = 0.55;
  const nCurr = FACE_NORMALS[face];
  let nx = nCurr.x;
  let nz = nCurr.y;

  if (local < blend) {
    const prevFace = (face + 3) % 4;
    const nPrev = FACE_NORMALS[prevFace];
    const t = 0.5 + (local / blend) * 0.5; // 0.5 at corner -> 1.0 inside face
    nx = THREE.MathUtils.lerp(nPrev.x, nCurr.x, t);
    nz = THREE.MathUtils.lerp(nPrev.y, nCurr.y, t);
  } else if (local > FACE_WIDTH - blend) {
    const nextFace = (face + 1) % 4;
    const nNext = FACE_NORMALS[nextFace];
    const distToCorner = FACE_WIDTH - local;
    const t = 0.5 + (distToCorner / blend) * 0.5; // 0.5 at corner -> 1.0 inside face
    nx = THREE.MathUtils.lerp(nNext.x, nCurr.x, t);
    nz = THREE.MathUtils.lerp(nNext.y, nCurr.y, t);
  }

  const len = Math.hypot(nx, nz) || 1;
  nx /= len;
  nz /= len;

  out.x = wx + nx * offset;
  out.z = wz + nz * offset;
  out.nx = nx;
  out.nz = nz;
  out.angle = Math.atan2(nx, nz);
  out.face = face;
  out.u = u;
  return out;
}

export function getPerimeterTransform(s, offset = 0.75) {
  return getPerimeterTransformInto(s, offset, {});
}

// Fattore di velocità attorno allo spigolo: 1 / (metri di percorso 3D per metro di s)
const ZONA_SPIGOLO = 0.55; // deve restare uguale a `blend` di getPerimeterTransformInto
const PASSI_SPIGOLO = 55;
const _fattoreSpigolo = new Float32Array(PASSI_SPIGOLO + 1);
{
  const a = {};
  const b = {};
  const h = 0.002;
  for (let i = 0; i <= PASSI_SPIGOLO; i++) {
    // l'ultimo campione resta dentro la zona: al bordo il percorso ha un gomito
    const d = Math.min(ZONA_SPIGOLO - 2 * h, (i / PASSI_SPIGOLO) * ZONA_SPIGOLO);
    const s = FACE_WIDTH - d; // spigolo tra faccia 0 e faccia 1
    getPerimeterTransformInto(s - h, OFFSET_GIOCATORE, a);
    getPerimeterTransformInto(s + h, OFFSET_GIOCATORE, b);
    const v = Math.hypot(b.x - a.x, b.z - a.z) / (2 * h);
    _fattoreSpigolo[i] = 1 / Math.max(1, v);
  }
}

export function fattoreVelocitaSpigolo(s) {
  const local = wrapS(s) % FACE_WIDTH;
  const d = Math.min(local, FACE_WIDTH - local);
  if (d >= ZONA_SPIGOLO) return 1;
  const x = (d / ZONA_SPIGOLO) * PASSI_SPIGOLO;
  const i = Math.floor(x);
  const j = Math.min(PASSI_SPIGOLO, i + 1);
  return _fattoreSpigolo[i] + (_fattoreSpigolo[j] - _fattoreSpigolo[i]) * (x - i);
}
