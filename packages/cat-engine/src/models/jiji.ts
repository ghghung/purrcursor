import * as THREE from 'three';
import type { CatConfig } from '../types.js';
import { disposeObjectTree } from './geometry.js';
import { applyPlushFurColor } from './shared.js';
import { CHEST_BONE_Y, createSkinnedCatRig, HEAD_BONE_Y } from './skinned-cat.js';
import type { CatModelDefinition, CatRig3D } from './types.js';

function createFittedWhisker(side: number, index: number, zAnchor: number): THREE.BufferGeometry {
  const dy = (index - 1) * 1.45;
  const pts = [
    new THREE.Vector3(side * 6.4, -0.4 + dy * 0.4, zAnchor - 0.1),
    new THREE.Vector3(side * 12.6, -0.1 + dy * 0.85, zAnchor - 1.1),
    new THREE.Vector3(side * 18.2, 0.4 + dy * 1.3, zAnchor - 3.1),
  ];
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 8, 0.32, 6, false);
}

/**
 * 3D Model 1 — Slender Ghibli-style Seamless SkinnedMesh Cat ("Jiji").
 * One continuous sculpted SDF Surface Nets body with wide kitten cheeks, proportional pointed ears,
 * slender filleted legs, and big luminous round eyes — zero glued primitive seams!
 */
export const jijiModel: CatModelDefinition = {
  id: 'jiji',
  createRig(initialConfig: CatConfig): CatRig3D {
    const parts = createSkinnedCatRig(
      {
        modelId: 'jiji',
        bodyWidth: 0.94,
        headScale: 0.98,
        earHeight: 10.6,
        earWidth: 1.0,
        legX: 3.4,
        legThickness: 0.96,
        tailBaseR: 1.5,
        tailTipR: 1.15,
        stickerThickness: 1.15,
      },
      initialConfig
    );

    const headBone = parts.headBone;
    const hY = HEAD_BONE_Y;
    const hZ = 7.8;

    const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x09090b });
    const noseMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const mouthMat = new THREE.MeshBasicMaterial({ color: 0xf08294 });
    const whiskerMat = new THREE.MeshBasicMaterial({ color: 0x151518 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialConfig.secondaryColor),
      emissive: new THREE.Color(initialConfig.secondaryColor).multiplyScalar(0.14),
      roughness: 0.96,
      metalness: 0.0,
    });

    // Optional Tuxedo chest bib seamlessly nested on front chest
    const chestZ = parts.surfaceZ(0, CHEST_BONE_Y, 16, 4);
    const chestPatchGeom = new THREE.SphereGeometry(3.6, 14, 12);
    chestPatchGeom.scale(0.95, 1.25, 0.42);
    const chestPatch = new THREE.Mesh(chestPatchGeom, accentMat);
    chestPatch.position.set(0, 0.0, chestZ - 5.4 - 0.55);
    chestPatch.renderOrder = 11;
    chestPatch.visible = initialConfig.pattern === 'tuxedo';
    parts.chestBone.add(chestPatch);

    // Expressive big bright round 3D eyes seated flush on the wide kitten face
    const eyeWorldX = 3.9;
    const eyeWorldY = 23.2;
    const eyeSurfZ = parts.surfaceZ(eyeWorldX, eyeWorldY, 22, 6);
    const eyeLocalZ = eyeSurfZ - hZ + 0.15;
    const eyeLocalY = eyeWorldY - hY;

    const eyesOpenGroup = new THREE.Group();
    const eyeScleraGeom = new THREE.SphereGeometry(3.35, 16, 14);
    eyeScleraGeom.scale(0.96, 1.08, 0.34);
    const pupilGeom = new THREE.SphereGeometry(1.55, 12, 10);
    pupilGeom.scale(0.84, 1.18, 0.35);

    const makeRoundEye = (side: number) => {
      const eye = new THREE.Mesh(eyeScleraGeom, eyeWhiteMat);
      eye.position.set(side * eyeWorldX, eyeLocalY, eyeLocalZ);
      eye.rotation.y = side * 0.36;
      eye.renderOrder = 12;
      const pupil = new THREE.Mesh(pupilGeom, pupilMat);
      pupil.position.set(-side * 0.18, 0.0, 1.05);
      pupil.renderOrder = 13;
      eye.add(pupil);
      return eye;
    };
    eyesOpenGroup.add(makeRoundEye(-1), makeRoundEye(1));
    headBone.add(eyesOpenGroup);

    // Closed sleeping eye arcs
    const eyesClosedGroup = new THREE.Group();
    const arcGeom = new THREE.TorusGeometry(2.65, 0.58, 8, 16, Math.PI * 0.75);
    const closedL = new THREE.Mesh(arcGeom, eyeWhiteMat);
    closedL.position.set(-eyeWorldX, eyeLocalY + 0.35, eyeLocalZ + 0.3);
    closedL.rotation.set(0, -0.34, Math.PI * 1.12);
    closedL.renderOrder = 12;
    const closedR = new THREE.Mesh(arcGeom, eyeWhiteMat);
    closedR.position.set(eyeWorldX, eyeLocalY + 0.35, eyeLocalZ + 0.3);
    closedR.rotation.set(0, 0.34, Math.PI * 1.12);
    closedR.renderOrder = 12;
    eyesClosedGroup.add(closedL, closedR);
    eyesClosedGroup.visible = false;
    headBone.add(eyesClosedGroup);

    // Happy ^ ^ arcs
    const eyesHappyGroup = new THREE.Group();
    const happyL = new THREE.Mesh(arcGeom, eyeWhiteMat);
    happyL.position.set(-eyeWorldX, eyeLocalY - 0.85, eyeLocalZ + 0.3);
    happyL.rotation.set(0, -0.34, Math.PI * 0.12);
    happyL.renderOrder = 12;
    const happyR = new THREE.Mesh(arcGeom, eyeWhiteMat);
    happyR.position.set(eyeWorldX, eyeLocalY - 0.85, eyeLocalZ + 0.3);
    happyR.rotation.set(0, 0.34, Math.PI * 0.12);
    happyR.renderOrder = 12;
    eyesHappyGroup.add(happyL, happyR);
    eyesHappyGroup.visible = false;
    headBone.add(eyesHappyGroup);

    const eyesDizzyGroup = new THREE.Group();
    eyesDizzyGroup.visible = false;
    headBone.add(eyesDizzyGroup);

    // Tiny cute nose dash flush on rounded muzzle
    const noseWorldY = 21.1;
    const noseSurfZ = parts.surfaceZ(0, noseWorldY, 22, 8);
    const noseGeom = new THREE.CapsuleGeometry(0.42, 1.05, 4, 8);
    noseGeom.rotateZ(Math.PI / 2);
    const nose = new THREE.Mesh(noseGeom, noseMat);
    nose.position.set(0, noseWorldY - hY, noseSurfZ - hZ + 0.25);
    nose.renderOrder = 12;
    headBone.add(nose);

    // Mouth (meow / wide yawn)
    const mouthGeom = new THREE.SphereGeometry(1.75, 12, 10);
    mouthGeom.scale(1.0, 1.15, 0.35);
    const mouthMesh = new THREE.Mesh(mouthGeom, mouthMat);
    mouthMesh.position.set(0, noseWorldY - hY - 1.5, noseSurfZ - hZ + 0.1);
    mouthMesh.renderOrder = 12;
    mouthMesh.visible = false;
    headBone.add(mouthMesh);

    // Fitted 3D curved whiskers
    const whiskerSurfZ = parts.surfaceZ(6.4, 21.2, 20, 4) - hZ;
    const whiskersGroup = new THREE.Group();
    for (const side of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        const wm = new THREE.Mesh(createFittedWhisker(side, i, whiskerSurfZ), whiskerMat);
        wm.renderOrder = 12;
        whiskersGroup.add(wm);
      }
    }
    headBone.add(whiskersGroup);

    const setColors = (cfg: CatConfig) => {
      parts.setColors(cfg);
      applyPlushFurColor(accentMat, cfg.secondaryColor);
      chestPatch.visible = cfg.pattern === 'tuxedo';
      eyeWhiteMat.color.set(cfg.presetId !== 'midnight' ? cfg.eyeColor : 0xffffff);
    };
    setColors(initialConfig);

    return {
      root: parts.root,
      bodyPivot: parts.bodyPivot,
      headGroup: parts.headBone,
      earL: parts.earLBone,
      earR: parts.earRBone,
      legFL: parts.legFL,
      legFR: parts.legFR,
      legBL: parts.legBL,
      legBR: parts.legBR,
      kneeFL: parts.kneeFL,
      kneeFR: parts.kneeFR,
      kneeBL: parts.kneeBL,
      kneeBR: parts.kneeBR,
      pawFL: parts.pawFL,
      pawFR: parts.pawFR,
      pawBL: parts.pawBL,
      pawBR: parts.pawBR,
      pelvisBone: parts.pelvisBone,
      midSpineBone: parts.midSpineBone,
      chestBone: parts.chestBone,
      neckBone: parts.neckBone,
      isSkinned: true,
      legUpperLen: parts.legUpperLen,
      legLowerLen: parts.legLowerLen,
      eyesOpenGroup,
      eyesClosedGroup,
      eyesHappyGroup,
      eyesDizzyGroup,
      mouthMesh,
      whiskersGroup,
      baseHeight: 0,
      headSeatedPos: parts.headSeatedPos,
      headQuadPos: parts.headQuadPos,
      legBaseY: parts.legBaseY,
      legFrontZ: parts.legFrontZ,
      setColors,
      updateTail: parts.updateTail,
      dispose: () => disposeObjectTree(parts.root),
    };
  },
};
