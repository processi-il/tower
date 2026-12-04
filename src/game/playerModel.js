import * as THREE from 'three';

/**
 * Builds an articulated, high-contrast original voxel climber character.
 * Feet rest at y = 0, total height ~0.95 units.
 * Facing +X by default (aligned with perimeter +s direction).
 */
export function createVoxelPlayer() {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const jacketMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0xca8a04,
    emissiveIntensity: 0.15,
    roughness: 0.45,
  });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xfed7aa, roughness: 0.7 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 });

  // Rim light finto (Fresnel) sul materiale principale
  const addRimLight = (mat) => {
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        float rim = 1.0 - max(0.0, dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)));
        gl_FragColor.rgb += vec3(0.28, 0.36, 0.48) * pow(rim, 2.5) * 0.45;
        #include <dithering_fragment>
        `
      );
    };
  };
  addRimLight(jacketMat);
  addRimLight(accentMat);

  const outlineMat = new THREE.MeshBasicMaterial({ color: 0x090d16, side: THREE.BackSide });

  // Torso (crisp white climber jacket + yellow chest stripe)
  const torsoGeo = new THREE.BoxGeometry(0.28, 0.3, 0.34);
  const torso = new THREE.Mesh(torsoGeo, jacketMat);
  torso.position.y = 0.43;
  torso.castShadow = true;
  const torsoOutline = new THREE.Mesh(torsoGeo, outlineMat);
  torsoOutline.scale.setScalar(1.06);
  torso.add(torsoOutline);
  bodyPivot.add(torso);

  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.08, 0.35), accentMat);
  stripe.position.y = 0.48;
  bodyPivot.add(stripe);

  // Small backpack on back (-X) for silhouette readability
  const packGeo = new THREE.BoxGeometry(0.14, 0.24, 0.24);
  const pack = new THREE.Mesh(packGeo, accentMat);
  pack.position.set(-0.19, 0.45, 0);
  pack.castShadow = true;
  const packOutline = new THREE.Mesh(packGeo, outlineMat);
  packOutline.scale.setScalar(1.06);
  pack.add(packOutline);
  bodyPivot.add(pack);

  // Head + Beanie + Goggles/Eyes
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.72, 0);
  bodyPivot.add(headGroup);

  const headGeo = new THREE.BoxGeometry(0.3, 0.27, 0.3);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.castShadow = true;
  const headOutline = new THREE.Mesh(headGeo, outlineMat);
  headOutline.scale.setScalar(1.06);
  head.add(headOutline);
  headGroup.add(head);

  // Dark visor / eyes facing +X
  const eyes = [];
  for (const ez of [-0.065, 0.065]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.075, 0.055), visorMat);
    eye.position.set(0.15, 0.01, ez);
    headGroup.add(eye);
    eyes.push(eye);
  }

  // Clean yellow/gold climber beanie
  const beanie = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.32), accentMat);
  beanie.position.set(0, 0.16, 0);
  beanie.castShadow = true;
  headGroup.add(beanie);

  // Accessori opzionali per le skin
  const crown = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.14, 0.28),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.35 })
  );
  crown.position.set(0, 0.24, 0);
  crown.visible = false;
  headGroup.add(crown);

  const chefHat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.15, 0.22, 8),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 })
  );
  chefHat.position.set(0, 0.26, 0);
  chefHat.visible = false;
  headGroup.add(chefHat);

  const visorBar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.28), visorMat);
  visorBar.position.set(0.15, 0.02, 0);
  visorBar.visible = false;
  headGroup.add(visorBar);

  // Accessori esclusivi per skin dei bauli
  const explorerHat = new THREE.Group();
  const expMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.75 });
  const expBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.29, 0.29, 0.04, 12), expMat);
  expBrim.position.y = 0.14;
  const expCrown = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.24), expMat);
  expCrown.position.y = 0.21;
  explorerHat.add(expBrim, expCrown);
  explorerHat.visible = false;
  headGroup.add(explorerHat);

  const knightHelm = new THREE.Group();
  const helmMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.35 });
  const helmTop = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.34), helmMat);
  helmTop.position.y = 0.11;
  const helmCrest = new THREE.Mesh(
    new THREE.BoxGeometry(0.26, 0.1, 0.07),
    new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 })
  );
  helmCrest.position.set(-0.02, 0.23, 0);
  knightHelm.add(helmTop, helmCrest);
  knightHelm.visible = false;
  headGroup.add(knightHelm);

  const cape = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.36, 0.32),
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.7 })
  );
  cape.position.set(-0.2, 0.36, 0);
  cape.rotation.z = -0.18;
  cape.visible = false;
  bodyPivot.add(cape);

  const topHat = new THREE.Group();
  const topHatMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.65 });
  const thBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.03, 12), topHatMat);
  thBrim.position.y = 0.15;
  const thBody = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.24, 10), topHatMat);
  thBody.position.y = 0.28;
  topHat.add(thBrim, thBody);
  topHat.visible = false;
  headGroup.add(topHat);

  const scarf = new THREE.Group();
  const scarfMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.65 });
  const scarfRing = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.32), scarfMat);
  scarfRing.position.set(0, 0.58, 0);
  const scarfTail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.1), scarfMat);
  scarfTail.position.set(-0.18, 0.47, 0.1);
  scarfTail.rotation.z = -0.25;
  scarf.add(scarfRing, scarfTail);
  scarf.visible = false;
  bodyPivot.add(scarf);

  const wizardHat = new THREE.Group();
  const wizMat = new THREE.MeshStandardMaterial({
    color: 0x6d28d9,
    emissive: 0x4c1d95,
    emissiveIntensity: 0.25,
    roughness: 0.55,
  });
  const wizBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.03, 12), wizMat);
  wizBrim.position.y = 0.14;
  const wizCone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.38, 10), wizMat);
  wizCone.position.y = 0.33;
  const wizBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.19, 0.05, 10),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.3 })
  );
  wizBand.position.y = 0.18;
  wizardHat.add(wizBrim, wizCone, wizBand);
  wizardHat.visible = false;
  headGroup.add(wizardHat);

  // Articulated Arms (pivoted at shoulders y = 0.54)
  const makeArm = (zOffset) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.54, zOffset);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.18, 0.11), jacketMat);
    sleeve.position.y = -0.09;
    sleeve.castShadow = true;
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.11), pantsMat);
    glove.position.y = -0.22;
    pivot.add(sleeve, glove);
    bodyPivot.add(pivot);
    return pivot;
  };
  const armL = makeArm(0.22);
  const armR = makeArm(-0.22);

  // Articulated Legs (pivoted at hips y = 0.28)
  const makeLeg = (zOffset) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, 0.28, zOffset);
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.13), pantsMat);
    leg.position.y = -0.09;
    leg.castShadow = true;
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.14), shoeMat);
    shoe.position.set(0.02, -0.23, 0);
    shoe.castShadow = true;
    pivot.add(leg, shoe);
    bodyPivot.add(pivot);
    return pivot;
  };
  const legL = makeLeg(0.09);
  const legR = makeLeg(-0.09);

  return {
    root,
    bodyPivot,
    headGroup,
    pack,
    eyes,
    armL,
    armR,
    legL,
    legR,
    beanie,
    crown,
    chefHat,
    visorBar,
    explorerHat,
    knightHelm,
    cape,
    topHat,
    scarf,
    wizardHat,
    materials: { jacketMat, accentMat, pantsMat, skinMat, visorMat, shoeMat },
    walkPhase: 0,
    blinkTimer: 2.5,
  };
}

export function animateVoxelPlayer(rig, { dt, speedRatio, grounded, vy, squash, spin, moveDir = 0 }) {
  const sy = 1 + squash;
  const sxz = 1 / Math.sqrt(Math.max(0.55, sy));
  rig.bodyPivot.scale.set(sxz, sy, sxz);

  if (rig.eyes && rig.eyes.length) {
    rig.blinkTimer = (rig.blinkTimer ?? 2.5) - dt;
    if (rig.blinkTimer <= -0.11) rig.blinkTimer = 2.8;
    const eyeScaleY = rig.blinkTimer < 0 ? 0.12 : 1.0;
    for (let i = 0; i < rig.eyes.length; i++) {
      rig.eyes[i].scale.y = eyeScaleY;
    }
  }
  if (rig.pack) {
    rig.pack.rotation.z = grounded && speedRatio > 0.1 ? Math.sin(rig.walkPhase * 2) * 0.07 : 0;
    // Piccolo rimbalzo a molla dello zaino
    const targetPackY = 0.45 - THREE.MathUtils.clamp(vy * 0.003, -0.035, 0.035);
    rig.packY = rig.packY ?? 0.45;
    rig.packVel = (rig.packVel ?? 0) + ((targetPackY - rig.packY) * 180 - (rig.packVel ?? 0) * 16) * dt;
    rig.packY += rig.packVel * dt;
    rig.pack.position.y = rig.packY;
  }

  const blend = Math.min(1, dt * 12);
  const moveLean = moveDir !== 0 ? -Math.sign(moveDir) * Math.min(1, speedRatio) * 0.14 : 0;

  if (!grounded) {
    const airFactor = THREE.MathUtils.clamp(vy / 12, -1, 1);
    rig.legL.rotation.z = THREE.MathUtils.lerp(rig.legL.rotation.z, 0.65, dt * 14);
    rig.legR.rotation.z = THREE.MathUtils.lerp(rig.legR.rotation.z, -0.45, dt * 14);
    rig.armL.rotation.z = THREE.MathUtils.lerp(rig.armL.rotation.z, 2.2, dt * 14);
    rig.armR.rotation.z = THREE.MathUtils.lerp(rig.armR.rotation.z, -0.55, dt * 14);
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, 0, blend);
    rig.bodyPivot.rotation.z = THREE.MathUtils.lerp(
      rig.bodyPivot.rotation.z,
      -0.08 * airFactor + moveLean,
      blend
    );
    rig.headGroup.rotation.z = THREE.MathUtils.lerp(rig.headGroup.rotation.z, 0.12 * airFactor, dt * 10);
  } else if (speedRatio > 0.08) {
    rig.walkPhase += dt * (11 + speedRatio * 7);
    const swing = Math.sin(rig.walkPhase) * 0.92 * Math.min(1, speedRatio + 0.35);
    const bob = Math.abs(Math.sin(rig.walkPhase)) * 0.075;

    rig.legL.rotation.z = THREE.MathUtils.lerp(rig.legL.rotation.z, swing, blend);
    rig.legR.rotation.z = THREE.MathUtils.lerp(rig.legR.rotation.z, -swing, blend);
    rig.armL.rotation.z = THREE.MathUtils.lerp(rig.armL.rotation.z, -swing * 0.85, blend);
    rig.armR.rotation.z = THREE.MathUtils.lerp(rig.armR.rotation.z, swing * 0.85, blend);
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, bob, blend);
    rig.bodyPivot.rotation.z = THREE.MathUtils.lerp(rig.bodyPivot.rotation.z, -0.09 + moveLean, blend);
    rig.headGroup.rotation.z = THREE.MathUtils.lerp(
      rig.headGroup.rotation.z,
      Math.sin(rig.walkPhase * 2) * 0.04,
      blend
    );
  } else {
    rig.walkPhase += dt * 3.0;
    rig.legL.rotation.z = THREE.MathUtils.lerp(rig.legL.rotation.z, 0, dt * 14);
    rig.legR.rotation.z = THREE.MathUtils.lerp(rig.legR.rotation.z, 0, dt * 14);
    rig.armL.rotation.z = THREE.MathUtils.lerp(rig.armL.rotation.z, 0.06 * Math.sin(rig.walkPhase), dt * 10);
    rig.armR.rotation.z = THREE.MathUtils.lerp(rig.armR.rotation.z, -0.06 * Math.sin(rig.walkPhase), dt * 10);
    rig.bodyPivot.position.y = THREE.MathUtils.lerp(rig.bodyPivot.position.y, Math.sin(rig.walkPhase) * 0.02, blend);
    rig.bodyPivot.rotation.z = THREE.MathUtils.lerp(rig.bodyPivot.rotation.z, 0, blend);
    rig.headGroup.rotation.z = THREE.MathUtils.lerp(rig.headGroup.rotation.z, 0, blend);
  }

  rig.bodyPivot.rotation.y = spin;
}
