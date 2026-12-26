import * as THREE from 'three';
import type { CatConfig } from '../types.js';
import { createSpiralEyeTexture, disposeObjectTree } from './geometry.js';
import { applyPlushFurColor, hexLuminance } from './shared.js';
import { CHEST_BONE_Y, createSkinnedCatRig, HEAD_BONE_Y } from './skinned-cat.js';
import type { CatModelDefinition, CatRig3D } from './types.js';

/**
 * 3D Model 4 — Sleek Compact Seamless Sticker Cat ("Classic").
 * Crisp white exterior sticker halo over a continuous SDF Surface Nets SkinnedMesh body,
 * golden-amber almond eyes with vertical slit pupils, sleeping arcs, and dizzy spiral roll eyes.
 */
export const classicModel: CatModelDefinition = {
  id: 'classic',
  createRig(initialConfig: CatConfig): CatRig3D {
    const parts = createSkinnedCatRig(
      {
        modelId: 'classic',
        bodyWidth: 0.96,
        headScale: 1.0,
        earHeight: 10.2,
        earWidth: 1.02,
        legX: 3.5,
        legThickness: 0.98,
        tailBaseR: 1.55,
        tailTipR: 1.18,
        stickerThickness: 1.45,
      },
      initialConfig
    );

    const headBone = parts.headBone;
    const hY = HEAD_BONE_Y;
    const hZ = 7.8;

    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xf0b83a });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x0c0c0f });
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const noseMat = new THREE.MeshBasicMaterial({ color: 0x2e2a2d });
    const mouthMat = new THREE.MeshBasicMaterial({ color: 0xf08294 });
    const spiralTex = createSpiralEyeTexture('#f0b83a');
    const spiralMat = new THREE.MeshBasicMaterial({
      map: spiralTex,
      transparent: true,
      depthTest: false,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialConfig.secondaryColor),
      emissive: new THREE.Color(initialConfig.secondaryColor).multiplyScalar(0.14),
      roughness: 0.96,
      metalness: 0.0,
    });

    // Optional Tuxedo chest bib
    const chestZ = parts.surfaceZ(0, CHEST_BONE_Y, 16, 4);
    const chestPatchGeom = new THREE.SphereGeometry(3.7, 14, 12);
    chestPatchGeom.scale(0.95, 1.2, 0.42);
    const chestPatch = new THREE.Mesh(chestPatchGeom, accentMat);
    chestPatch.position.set(0, 0.0, chestZ - 5.4 - 0.55);
    chestPatch.renderOrder = 11;
    chestPatch.visible = initialConfig.pattern === 'tuxedo';
    parts.chestBone.add(chestPatch);

    // Golden-amber almond eyes flush on head surface
    const eyeWorldX = 4.0;
    const eyeWorldY = 23.2;
    const eyeSurfZ = parts.surfaceZ(eyeWorldX, eyeWorldY, 22, 6);
    const eyeLocalZ = eyeSurfZ - hZ + 0.2;
    const eyeLocalY = eyeWorldY - hY;

    const eyesOpenGroup = new THREE.Group();
    const eyeAlmondGeom = new THREE.SphereGeometry(3.05, 16, 14);
    eyeAlmondGeom.scale(1.18, 0.78, 0.34);
    const pupilSlitGeom = new THREE.SphereGeometry(1.25, 12, 10);
    pupilSlitGeom.scale(0.55, 1.25, 0.35);
    const glintGeom = new THREE.SphereGeometry(0.56, 8, 8);

    const makeAlmondEye = (side: number) => {
      const g = new THREE.Group();
      g.position.set(side * eyeWorldX, eyeLocalY, eyeLocalZ);
      g.rotation.set(0, side * 0.34, side * 0.14);
      const iris = new THREE.Mesh(eyeAlmondGeom, eyeMat);
      iris.renderOrder = 12;
      const pupil = new THREE.Mesh(pupilSlitGeom, pupilMat);
      pupil.position.set(-side * 0.1, 0.0, 0.92);
      pupil.renderOrder = 13;
      const glint = new THREE.Mesh(glintGeom, glintMat);
      glint.position.set(-side * 0.72, 0.68, 1.18);
      glint.renderOrder = 14;
      g.add(iris, pupil, glint);
      return g;
    };
    eyesOpenGroup.add(makeAlmondEye(-1), makeAlmondEye(1));
    headBone.add(eyesOpenGroup);

    // Golden curved sleeping-eye arcs
    const eyesClosedGroup = new THREE.Group();
    const arcGeom = new THREE.TorusGeometry(2.65, 0.62, 8, 16, Math.PI * 0.78);
    const closedL = new THREE.Mesh(arcGeom, eyeMat);
    closedL.position.set(-eyeWorldX, eyeLocalY + 0.3, eyeLocalZ + 0.35);
    closedL.rotation.set(0, -0.34, Math.PI * 1.12);
    closedL.renderOrder = 12;
    const closedR = new THREE.Mesh(arcGeom, eyeMat);
    closedR.position.set(eyeWorldX, eyeLocalY + 0.3, eyeLocalZ + 0.35);
    closedR.rotation.set(0, 0.34, Math.PI * 1.12);
    closedR.renderOrder = 12;
    eyesClosedGroup.add(closedL, closedR);
    eyesClosedGroup.visible = false;
    headBone.add(eyesClosedGroup);

    // Happy ^ ^ golden arcs
    const eyesHappyGroup = new THREE.Group();
    const happyL = new THREE.Mesh(arcGeom, eyeMat);
    happyL.position.set(-eyeWorldX, eyeLocalY - 0.85, eyeLocalZ + 0.35);
    happyL.rotation.set(0, -0.34, Math.PI * 0.12);
    happyL.renderOrder = 12;
    const happyR = new THREE.Mesh(arcGeom, eyeMat);
    happyR.position.set(eyeWorldX, eyeLocalY - 0.85, eyeLocalZ + 0.35);
    happyR.rotation.set(0, 0.34, Math.PI * 0.12);
    happyR.renderOrder = 12;
    eyesHappyGroup.add(happyL, happyR);
    eyesHappyGroup.visible = false;
    headBone.add(eyesHappyGroup);

    // Dizzy spiral eyes when rolling
    const eyesDizzyGroup = new THREE.Group();
    const spiralPlaneGeom = new THREE.PlaneGeometry(5.8, 5.8);
    const dizzyL = new THREE.Mesh(spiralPlaneGeom, spiralMat);
    dizzyL.position.set(-eyeWorldX, eyeLocalY, eyeLocalZ + 0.65);
    dizzyL.rotation.y = -0.34;
    dizzyL.renderOrder = 13;
    const dizzyR = new THREE.Mesh(spiralPlaneGeom, spiralMat);
    dizzyR.position.set(eyeWorldX, eyeLocalY, eyeLocalZ + 0.65);
    dizzyR.rotation.y = 0.34;
    dizzyR.renderOrder = 13;
    eyesDizzyGroup.add(dizzyL, dizzyR);
    eyesDizzyGroup.visible = false;
    headBone.add(eyesDizzyGroup);

    // Subtle nose + meow/yawn mouth
    const noseWorldY = 21.2;
    const noseSurfZ = parts.surfaceZ(0, noseWorldY, 22, 8);
    const noseGeom = new THREE.SphereGeometry(0.8, 10, 8);
    noseGeom.scale(1.2, 0.72, 0.55);
    const nose = new THREE.Mesh(noseGeom, noseMat);
    nose.position.set(0, noseWorldY - hY, noseSurfZ - hZ + 0.2);
    nose.renderOrder = 12;
    headBone.add(nose);

    const mouthGeom = new THREE.SphereGeometry(1.75, 12, 10);
    mouthGeom.scale(1.0, 1.15, 0.35);
    const mouthMesh = new THREE.Mesh(mouthGeom, mouthMat);
    mouthMesh.position.set(0, noseWorldY - hY - 1.5, noseSurfZ - hZ + 0.1);
    mouthMesh.renderOrder = 12;
    mouthMesh.visible = false;
    headBone.add(mouthMesh);

    const setColors = (cfg: CatConfig) => {
      parts.setColors(cfg);
      applyPlushFurColor(accentMat, cfg.secondaryColor);
      chestPatch.visible = cfg.pattern === 'tuxedo';
      const activeEye = cfg.presetId === 'midnight' ? '#f0b83a' : cfg.eyeColor;
      eyeMat.color.set(activeEye);
      noseMat.color.set(hexLuminance(cfg.furColor) > 0.7 ? '#3d3438' : '#332c30');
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
      baseHeight: 0,
      headSeatedPos: parts.headSeatedPos,
      headQuadPos: parts.headQuadPos,
      legBaseY: parts.legBaseY,
      legFrontZ: parts.legFrontZ,
      setColors,
      updateTail: parts.updateTail,
      dispose: () => {
        spiralTex.dispose();
        disposeObjectTree(parts.root);
      },
    };
  },
};
