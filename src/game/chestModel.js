import * as THREE from 'three';
import { CHEST_TYPES } from './chests.js';

/**
 * Costruisce un baule voxel 3D con coperchio incernierato (lidPivot)
 * coerente con lo stile del personaggio.
 */
export function createVoxelChest(type = 'legno', scale = 1) {
  const cfg = CHEST_TYPES[type] || CHEST_TYPES.legno;
  const root = new THREE.Group();
  root.scale.setScalar(scale);

  const isCrystal = type === 'cristallo';
  const bodyMat = new THREE.MeshStandardMaterial({
    color: cfg.colorHex,
    roughness: isCrystal ? 0.2 : 0.55,
    metalness: type === 'argento' || type === 'oro' ? 0.45 : 0.1,
    emissive: isCrystal ? 0x0ea5e9 : 0x000000,
    emissiveIntensity: isCrystal ? 0.45 : 0,
    transparent: isCrystal,
    opacity: isCrystal ? 0.88 : 1,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: cfg.trimHex,
    roughness: 0.35,
    metalness: 0.5,
    emissive: type === 'argento' || type === 'cristallo' ? cfg.trimHex : 0x000000,
    emissiveIntensity: type === 'cristallo' ? 0.4 : type === 'argento' ? 0.2 : 0,
  });

  const lockMat = new THREE.MeshStandardMaterial({
    color: type === 'oro' ? 0xa855f7 : 0xfacc15,
    emissive: type === 'oro' ? 0x9333ea : 0xca8a04,
    emissiveIntensity: 0.4,
    roughness: 0.3,
  });

  // Base
  const baseGroup = new THREE.Group();
  const baseBox = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.44, 0.6), bodyMat);
  baseBox.position.y = 0.22;
  baseBox.castShadow = true;
  baseGroup.add(baseBox);

  // Bande laterali sulla base
  for (const bx of [-0.34, 0.34]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.63), trimMat);
    band.position.set(bx, 0.22, 0);
    baseGroup.add(band);
  }
  root.add(baseGroup);

  // Coperchio incernierato sul retro (-Z)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0.44, -0.3);
  root.add(lidPivot);

  const lidBox = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.26, 0.62), bodyMat);
  lidBox.position.set(0, 0.13, 0.3);
  lidBox.castShadow = true;
  lidPivot.add(lidBox);

  for (const bx of [-0.34, 0.34]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.28, 0.64), trimMat);
    band.position.set(bx, 0.13, 0.3);
    lidPivot.add(band);
  }

  // Serratura / gemma frontale (+Z)
  const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.2, 0.08), lockMat);
  clasp.position.set(0, 0.02, 0.62);
  lidPivot.add(clasp);

  if (type === 'oro' || type === 'cristallo') {
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.12, 0),
      new THREE.MeshStandardMaterial({
        color: type === 'oro' ? 0xc084fc : 0xfef08a,
        emissive: type === 'oro' ? 0xa855f7 : 0xfacc15,
        emissiveIntensity: 0.75,
        roughness: 0.15,
      })
    );
    gem.position.set(0, 0.3, 0.3);
    lidPivot.add(gem);
  }

  return { root, baseGroup, lidPivot, bodyMat, trimMat };
}
