import * as THREE from 'three';
import type { CatConfig } from '../types.js';
import { createSculptedEarGeometry, disposeObjectTree } from './geometry.js';
import { hexLuminance } from './shared.js';
import { CHEST_BONE_Y, createSkinnedCatRig, HEAD_BONE_Y } from './skinned-cat.js';
import type { CatModelDefinition, CatRig3D } from './types.js';

function createStarGeometry(outerR = 1.45, innerR = 0.62): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 5 + Math.PI / 2;
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
}

function createLongWhisker(side: number, index: number, zAnchor: number): THREE.BufferGeometry {
  const dy = (index - 0.5) * 2.2;
  const pts = [
    new THREE.Vector3(side * 7.2, -0.2 + dy * 0.45, zAnchor - 0.2),
    new THREE.Vector3(side * 14.2, 1.0 + dy * 0.85, zAnchor - 1.5),
    new THREE.Vector3(side * 20.8, 3.6 + dy * 1.3, zAnchor - 4.0),
  ];
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 10, 0.34, 6, false);
}

/**
 * 3D Model 5 — Fluffy Ink-Wash Starry Seamless SkinnedMesh Cat ("Starry").
 * Sculpted cheek & chest fur tufts built directly into the SDF Surface Nets mesh,
 * watercolor-gray inner ears, wide white-ringed eyes, inverted-V (^) mouth,
 * long sweeping whiskers, white 5-point star accents, white paw toe arcs, and plush plume tail.
 */
export const starryModel: CatModelDefinition = {
  id: 'starry',
  createRig(initialConfig: CatConfig): CatRig3D {
    const hs = 1.06;
    const parts = createSkinnedCatRig(
      {
        modelId: 'starry',
        bodyWidth: 1.12,
        headScale: hs,
        earHeight: 10.0,
        earWidth: 1.06,
        legX: 3.8,
        legThickness: 1.1,
        tailBaseR: 2.35,
        tailTipR: 3.55,
        cheekTufts: true,
        chestTuft: true,
        stickerThickness: 1.25,
      },
      initialConfig
    );

    const headBone = parts.headBone;
    const hY = HEAD_BONE_Y;
    const hZ = 7.8;

    const innerEarMat = new THREE.MeshBasicMaterial({ color: 0xa7a9b0 });
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyeFillMat = new THREE.MeshBasicMaterial({ color: 0x101014 });
    const whiskerMat = new THREE.MeshBasicMaterial({ color: 0x17171c });
    const starMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    const pawLineMat = new THREE.MeshBasicMaterial({ color: 0xf4f4f6 });
    const mouthMat = new THREE.MeshBasicMaterial({ color: 0xf08294 });

    // Tiny white 5-point star accents on chest & both flanks
    const starSmallGeom = createStarGeometry(1.35, 0.58);
    const chestStarZ = parts.surfaceZ(0, CHEST_BONE_Y, 18, 4);
    const chestStar = new THREE.Mesh(starSmallGeom, starMat);
    chestStar.position.set(0, 0.2, chestStarZ - 5.4 + 0.35);
    chestStar.renderOrder = 13;
    parts.chestBone.add(chestStar);

    for (const side of [-1, 1]) {
      const flankStar = new THREE.Mesh(starSmallGeom, starMat);
      flankStar.position.set(side * 5.2, 0.4, 1.0);
      flankStar.rotation.y = side * Math.PI * 0.48;
      flankStar.renderOrder = 13;
      parts.midSpineBone.add(flankStar);
    }

    // Forehead white 5-point star between the ears
    const fhWorldY = 27.6;
    const fhSurfZ = parts.surfaceZ(0, fhWorldY, 22, 6);
    const foreheadStar = new THREE.Mesh(createStarGeometry(1.5, 0.64), starMat);
    foreheadStar.position.set(0, fhWorldY - hY, fhSurfZ - hZ + 0.35);
    foreheadStar.rotation.x = -0.34;
    foreheadStar.renderOrder = 13;
    headBone.add(foreheadStar);

    // Soft watercolor-gray inner ear triangles
    const innerTriGeom = createSculptedEarGeometry(6.8, 4.2, 0.85, 0.35);
    const makeInnerEar = (side: number, earBone: THREE.Bone) => {
      const inner = new THREE.Mesh(innerTriGeom, innerEarMat);
      inner.position.set(side * 0.45, 1.3, 1.8);
      inner.rotation.set(0.05, -side * 0.1, -side * 0.15);
      inner.renderOrder = 11;
      earBone.add(inner);
    };
    makeInnerEar(-1, parts.earLBone);
    makeInnerEar(1, parts.earRBone);

    // Wide white-ringed dark eyes seated flush on the fluffy face
    const eyeWorldX = 4.3;
    const eyeWorldY = 23.2;
    const eyeSurfZ = parts.surfaceZ(eyeWorldX, eyeWorldY, 22, 6);
    const eyeLocalZ = eyeSurfZ - hZ + 0.3;
    const eyeLocalY = eyeWorldY - hY;

    const eyesOpenGroup = new THREE.Group();
    const ringGeom = new THREE.TorusGeometry(3.6, 0.68, 10, 24);
    const discGeom = new THREE.CircleGeometry(3.35, 22);
    const glintGeom = new THREE.SphereGeometry(0.78, 10, 8);

    const makeRingEye = (side: number) => {
      const g = new THREE.Group();
      g.position.set(side * eyeWorldX, eyeLocalY, eyeLocalZ);
      g.rotation.y = side * 0.34;
      const disc = new THREE.Mesh(discGeom, eyeFillMat);
      disc.renderOrder = 12;
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.renderOrder = 13;
      const glint = new THREE.Mesh(glintGeom, ringMat);
      glint.position.set(-side * 0.88, 1.0, 0.45);
      glint.renderOrder = 14;
      g.add(disc, ring, glint);
      return g;
    };
    eyesOpenGroup.add(makeRingEye(-1), makeRingEye(1));
    headBone.add(eyesOpenGroup);

    // Closed sleeping eye arcs
    const eyesClosedGroup = new THREE.Group();
    const arcGeom = new THREE.TorusGeometry(3.0, 0.64, 8, 16, Math.PI * 0.78);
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

    // Tiny white inverted-V (^) mouth
    const noseWorldY = 21.2;
    const noseSurfZ = parts.surfaceZ(0, noseWorldY, 22, 8);
    const vStrokeGeom = new THREE.CapsuleGeometry(0.3, 1.25, 4, 6);
    const vLeft = new THREE.Mesh(vStrokeGeom, ringMat);
    vLeft.position.set(-0.52, noseWorldY - hY, noseSurfZ - hZ + 0.3);
    vLeft.rotation.z = -0.58;
    vLeft.renderOrder = 13;
    const vRight = new THREE.Mesh(vStrokeGeom, ringMat);
    vRight.position.set(0.52, noseWorldY - hY, noseSurfZ - hZ + 0.3);
    vRight.rotation.z = 0.58;
    vRight.renderOrder = 13;
    headBone.add(vLeft, vRight);

    // Mouth (meow / yawn)
    const mouthGeom = new THREE.SphereGeometry(1.9, 12, 10);
    mouthGeom.scale(1.0, 1.15, 0.35);
    const mouthMesh = new THREE.Mesh(mouthGeom, mouthMat);
    mouthMesh.position.set(0, noseWorldY - hY - 1.5, noseSurfZ - hZ + 0.15);
    mouthMesh.renderOrder = 12;
    mouthMesh.visible = false;
    headBone.add(mouthMesh);

    // Long whimsical sweeping whiskers
    const whiskerSurfZ = parts.surfaceZ(7.2, 21.6, 20, 4) - hZ;
    const whiskersGroup = new THREE.Group();
    for (const side of [-1, 1]) {
      for (let i = 0; i < 2; i++) {
        const wm = new THREE.Mesh(createLongWhisker(side, i, whiskerSurfZ), whiskerMat);
        wm.renderOrder = 12;
        whiskersGroup.add(wm);
      }
    }
    headBone.add(whiskersGroup);

    // Delicate white toe-curve line-art accents attached directly to all 4 paw bones
    const toeArcGeom = new THREE.TorusGeometry(0.55, 0.16, 6, 10, Math.PI);
    for (const pawBone of [parts.pawFL, parts.pawFR, parts.pawBL, parts.pawBR]) {
      for (const offset of [-0.62, 0, 0.62]) {
        const toe = new THREE.Mesh(toeArcGeom, pawLineMat);
        toe.position.set(offset, -1.05, 1.32);
        toe.rotation.x = 0.2;
        toe.renderOrder = 12;
        pawBone.add(toe);
      }
    }

    const setColors = (cfg: CatConfig) => {
      parts.setColors(cfg);
      const isLight = hexLuminance(cfg.furColor) > 0.7;
      innerEarMat.color.set(isLight ? '#363840' : '#a7a9b0');
      eyeFillMat.color.set(isLight ? '#18181f' : cfg.furColor);
      const accentInk = isLight ? '#232329' : '#ffffff';
      ringMat.color.set(cfg.presetId === 'midnight' ? '#ffffff' : cfg.eyeColor);
      starMat.color.set(accentInk);
      pawLineMat.color.set(isLight ? '#3a3a42' : '#f4f4f6');
      whiskerMat.color.set(isLight ? '#1f1f26' : '#17171c');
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
