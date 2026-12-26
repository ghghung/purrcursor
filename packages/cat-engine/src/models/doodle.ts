import * as THREE from 'three';
import type { CatConfig } from '../types.js';
import { createSculptedEarGeometry, disposeObjectTree } from './geometry.js';
import { hexLuminance } from './shared.js';
import { createSkinnedCatRig, HEAD_BONE_Y } from './skinned-cat.js';
import type { CatModelDefinition, CatRig3D } from './types.js';

/**
 * 3D Model 2 — Bold Playful Comic Seamless SkinnedMesh Cat ("Doodle").
 * Plump cute proportions, bright white inner-ear triangles, and iconic 3D hollow white-ring eyes
 * over a seamless continuous SDF Surface Nets body.
 */
export const doodleModel: CatModelDefinition = {
  id: 'doodle',
  createRig(initialConfig: CatConfig): CatRig3D {
    const hs = 1.08;
    const parts = createSkinnedCatRig(
      {
        modelId: 'doodle',
        bodyWidth: 1.08,
        headScale: hs,
        earHeight: 9.8,
        earWidth: 1.08,
        legX: 3.8,
        legThickness: 1.12,
        tailBaseR: 1.9,
        tailTipR: 1.5,
        stickerThickness: 1.35,
      },
      initialConfig
    );

    const headBone = parts.headBone;
    const hY = HEAD_BONE_Y;
    const hZ = 7.8;

    const innerEarMat = new THREE.MeshBasicMaterial({ color: 0xfbfbf8 });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyeFillMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(initialConfig.furColor),
    });
    const mouthMat = new THREE.MeshBasicMaterial({ color: 0xf08294 });

    // Bright white inner-ear triangles mounted flush on sculpted ear bones
    const innerTriGeom = createSculptedEarGeometry(6.8, 4.4, 0.9, 0.35);
    const makeInnerEar = (side: number, earBone: THREE.Bone) => {
      const inner = new THREE.Mesh(innerTriGeom, innerEarMat);
      inner.position.set(side * 0.45, 1.3, 1.85);
      inner.rotation.set(0.05, -side * 0.1, -side * 0.15);
      inner.renderOrder = 11;
      earBone.add(inner);
    };
    makeInnerEar(-1, parts.earLBone);
    makeInnerEar(1, parts.earRBone);

    // Iconic 3D hollow white-ring eyes seated flush on the wide cheeks
    const eyeWorldX = 4.4;
    const eyeWorldY = 23.2;
    const eyeSurfZ = parts.surfaceZ(eyeWorldX, eyeWorldY, 22, 6);
    const eyeLocalZ = eyeSurfZ - hZ + 0.3;
    const eyeLocalY = eyeWorldY - hY;

    const eyesOpenGroup = new THREE.Group();
    const ringGeom = new THREE.TorusGeometry(3.25, 0.72, 10, 22);
    const discGeom = new THREE.CircleGeometry(2.95, 20);
    const dotGeom = new THREE.SphereGeometry(0.92, 10, 8);

    const makeRingEye = (side: number) => {
      const g = new THREE.Group();
      g.position.set(side * eyeWorldX, eyeLocalY, eyeLocalZ);
      g.rotation.y = side * 0.36;
      const disc = new THREE.Mesh(discGeom, eyeFillMat);
      disc.renderOrder = 12;
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.renderOrder = 13;
      const dot = new THREE.Mesh(dotGeom, ringMat);
      dot.position.set(-side * 0.62, 0.72, 0.45);
      dot.renderOrder = 13;
      g.add(disc, ring, dot);
      return g;
    };
    eyesOpenGroup.add(makeRingEye(-1), makeRingEye(1));
    headBone.add(eyesOpenGroup);

    // Closed sleeping eye arcs
    const eyesClosedGroup = new THREE.Group();
    const arcGeom = new THREE.TorusGeometry(3.0, 0.7, 8, 16, Math.PI * 0.75);
    const closedL = new THREE.Mesh(arcGeom, ringMat);
    closedL.position.set(-eyeWorldX, eyeLocalY + 0.3, eyeLocalZ + 0.25);
    closedL.rotation.set(0, -0.34, Math.PI * 1.12);
    closedL.renderOrder = 12;
    const closedR = new THREE.Mesh(arcGeom, ringMat);
    closedR.position.set(eyeWorldX, eyeLocalY + 0.3, eyeLocalZ + 0.25);
    closedR.rotation.set(0, 0.34, Math.PI * 1.12);
    closedR.renderOrder = 12;
    eyesClosedGroup.add(closedL, closedR);
    eyesClosedGroup.visible = false;
    headBone.add(eyesClosedGroup);

    // Happy ^ ^ arcs
    const eyesHappyGroup = new THREE.Group();
    const happyL = new THREE.Mesh(arcGeom, ringMat);
    happyL.position.set(-eyeWorldX, eyeLocalY - 0.9, eyeLocalZ + 0.25);
    happyL.rotation.set(0, -0.34, Math.PI * 0.12);
    happyL.renderOrder = 12;
    const happyR = new THREE.Mesh(arcGeom, ringMat);
    happyR.position.set(eyeWorldX, eyeLocalY - 0.9, eyeLocalZ + 0.25);
    happyR.rotation.set(0, 0.34, Math.PI * 0.12);
    happyR.renderOrder = 12;
    eyesHappyGroup.add(happyL, happyR);
    eyesHappyGroup.visible = false;
    headBone.add(eyesHappyGroup);

    const eyesDizzyGroup = new THREE.Group();
    eyesDizzyGroup.visible = false;
    headBone.add(eyesDizzyGroup);

    // Mouth (meow / yawn)
    const mouthSurfZ = parts.surfaceZ(0, 20.4, 22, 8);
    const mouthGeom = new THREE.SphereGeometry(2.0, 12, 10);
    mouthGeom.scale(1.0, 1.18, 0.35);
    const mouthMesh = new THREE.Mesh(mouthGeom, mouthMat);
    mouthMesh.position.set(0, 20.2 - hY, mouthSurfZ - hZ + 0.2);
    mouthMesh.renderOrder = 12;
    mouthMesh.visible = false;
    headBone.add(mouthMesh);

    const setColors = (cfg: CatConfig) => {
      parts.setColors(cfg);
      eyeFillMat.color.set(hexLuminance(cfg.furColor) > 0.7 ? '#1d1d22' : cfg.furColor);
      innerEarMat.color.set(hexLuminance(cfg.furColor) > 0.7 ? '#26262d' : '#fbfbf8');
      ringMat.color.set(cfg.presetId === 'midnight' ? '#ffffff' : cfg.eyeColor);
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
      dispose: () => disposeObjectTree(parts.root),
    };
  },
};
