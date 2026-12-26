import * as THREE from 'three';
import type { CatConfig } from '../types.js';
import { createSpiralEyeTexture, disposeObjectTree } from './geometry.js';
import { hexLuminance } from './shared.js';
import { createSkinnedCatRig, HEAD_BONE_Y } from './skinned-cat.js';
import type { CatModelDefinition, CatRig3D } from './types.js';

/**
 * 3D Model 3 — True 3D Depth-Masked Seamless Outline-Only SkinnedMesh Cat ("Sketch").
 * Transparent depth-writing SDF Surface Nets silhouette (`colorWrite: false, depthWrite: true`)
 * + crisp exterior ink contour sharing the exact same 25-bone skeleton — zero internal seams!
 */
export const sketchModel: CatModelDefinition = {
  id: 'sketch',
  createRig(initialConfig: CatConfig): CatRig3D {
    const parts = createSkinnedCatRig(
      {
        modelId: 'sketch',
        bodyWidth: 1.0,
        headScale: 1.04,
        earHeight: 9.8,
        earWidth: 1.04,
        legX: 3.6,
        legThickness: 1.04,
        tailBaseR: 1.55,
        tailTipR: 1.2,
        outlineOnly: true,
        lineThickness: 1.35,
        haloThickness: 2.1,
      },
      initialConfig
    );

    const inkHex = hexLuminance(initialConfig.furColor) > 0.72 ? '#1a1a20' : initialConfig.furColor;

    const maskMat = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
    });
    const inkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(inkHex),
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 2,
    });
    const whiteBackingMat = new THREE.MeshBasicMaterial({
      color: 0xfbfbfa,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 2,
    });
    const faceInkMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(inkHex),
    });
    const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const mouthMat = new THREE.MeshBasicMaterial({ color: 0xf290a0 });
    const spiralTex = createSpiralEyeTexture(inkHex);
    const spiralMat = new THREE.MeshBasicMaterial({
      map: spiralTex,
      transparent: true,
      side: THREE.DoubleSide,
    });

    // Replace opaque fur material on fillMesh with depth mask + attach halo & ink SkinnedMeshes
    parts.fillMesh.material = maskMat;
    parts.fillMesh.renderOrder = 1;

    if (parts.haloGeom1) {
      const haloMesh = new THREE.SkinnedMesh(parts.haloGeom1, whiteBackingMat);
      haloMesh.frustumCulled = false;
      haloMesh.renderOrder = 2;
      haloMesh.bind(parts.skeleton);
      parts.bodyPivot.add(haloMesh);
    }

    const inkMesh = new THREE.SkinnedMesh(parts.outlineGeom, inkMat);
    inkMesh.frustumCulled = false;
    inkMesh.renderOrder = 3;
    inkMesh.bind(parts.skeleton);
    parts.bodyPivot.add(inkMesh);

    const headBone = parts.headBone;
    const hY = HEAD_BONE_Y;
    const hZ = 7.8;

    // Sparkling big anime-doodle 3D eyes seated flush on the face
    const eyeWorldX = 4.2;
    const eyeWorldY = 23.2;
    const eyeSurfZ = parts.surfaceZ(eyeWorldX, eyeWorldY, 22, 6);
    const eyeLocalZ = eyeSurfZ - hZ + 0.35;
    const eyeLocalY = eyeWorldY - hY;

    const eyesOpenGroup = new THREE.Group();
    const eyeGeom = new THREE.SphereGeometry(3.25, 16, 14);
    eyeGeom.scale(0.95, 1.06, 0.34);
    const spBigGeom = new THREE.SphereGeometry(1.18, 10, 8);
    const spSmallGeom = new THREE.SphereGeometry(0.58, 8, 6);

    const makeSparkleEye = (side: number) => {
      const g = new THREE.Mesh(eyeGeom, faceInkMat);
      g.position.set(side * eyeWorldX, eyeLocalY, eyeLocalZ);
      g.rotation.y = side * 0.34;
      g.renderOrder = 22;
      const s1 = new THREE.Mesh(spBigGeom, sparkleMat);
      s1.position.set(-0.88, 1.08, 0.98);
      s1.renderOrder = 23;
      const s2 = new THREE.Mesh(spSmallGeom, sparkleMat);
      s2.position.set(0.92, -0.92, 0.98);
      s2.renderOrder = 23;
      g.add(s1, s2);
      return g;
    };
    eyesOpenGroup.add(makeSparkleEye(-1), makeSparkleEye(1));
    headBone.add(eyesOpenGroup);

    // Closed sleeping eye arcs
    const eyesClosedGroup = new THREE.Group();
    const arcGeom = new THREE.TorusGeometry(2.85, 0.58, 8, 16, Math.PI * 0.75);
    const closedL = new THREE.Mesh(arcGeom, faceInkMat);
    closedL.position.set(-eyeWorldX, eyeLocalY + 0.35, eyeLocalZ + 0.2);
    closedL.rotation.set(0, -0.34, Math.PI * 1.12);
    closedL.renderOrder = 22;
    const closedR = new THREE.Mesh(arcGeom, faceInkMat);
    closedR.position.set(eyeWorldX, eyeLocalY + 0.35, eyeLocalZ + 0.2);
    closedR.rotation.set(0, 0.34, Math.PI * 1.12);
    closedR.renderOrder = 22;
    eyesClosedGroup.add(closedL, closedR);
    eyesClosedGroup.visible = false;
    headBone.add(eyesClosedGroup);

    // Happy ^ ^ arcs
    const eyesHappyGroup = new THREE.Group();
    const happyL = new THREE.Mesh(arcGeom, faceInkMat);
    happyL.position.set(-eyeWorldX, eyeLocalY - 0.85, eyeLocalZ + 0.2);
    happyL.rotation.set(0, -0.34, Math.PI * 0.12);
    happyL.renderOrder = 22;
    const happyR = new THREE.Mesh(arcGeom, faceInkMat);
    happyR.position.set(eyeWorldX, eyeLocalY - 0.85, eyeLocalZ + 0.2);
    happyR.rotation.set(0, 0.34, Math.PI * 0.12);
    happyR.renderOrder = 22;
    eyesHappyGroup.add(happyL, happyR);
    eyesHappyGroup.visible = false;
    headBone.add(eyesHappyGroup);

    // Dizzy spiral eyes when rolling
    const eyesDizzyGroup = new THREE.Group();
    const spiralPlane = new THREE.PlaneGeometry(6.4, 6.4);
    const spL = new THREE.Mesh(spiralPlane, spiralMat);
    spL.position.set(-eyeWorldX, eyeLocalY, eyeLocalZ + 0.4);
    spL.rotation.y = -0.34;
    spL.renderOrder = 22;
    const spR = new THREE.Mesh(spiralPlane, spiralMat);
    spR.position.set(eyeWorldX, eyeLocalY, eyeLocalZ + 0.4);
    spR.rotation.y = 0.34;
    spR.renderOrder = 22;
    eyesDizzyGroup.add(spL, spR);
    eyesDizzyGroup.visible = false;
    headBone.add(eyesDizzyGroup);

    // Cute tiny ω mouth
    const noseWorldY = 20.8;
    const noseSurfZ = parts.surfaceZ(0, noseWorldY, 22, 8);
    const wArcGeom = new THREE.TorusGeometry(1.05, 0.34, 6, 12, Math.PI);
    const wL = new THREE.Mesh(wArcGeom, faceInkMat);
    wL.position.set(-1.02, noseWorldY - hY, noseSurfZ - hZ + 0.35);
    wL.rotation.z = Math.PI;
    wL.renderOrder = 22;
    const wR = new THREE.Mesh(wArcGeom, faceInkMat);
    wR.position.set(1.02, noseWorldY - hY, noseSurfZ - hZ + 0.35);
    wR.rotation.z = Math.PI;
    wR.renderOrder = 22;
    headBone.add(wL, wR);

    // Open mouth for meow / wide yawn
    const mouthGeom = new THREE.SphereGeometry(1.9, 12, 10);
    mouthGeom.scale(1.0, 1.25, 0.35);
    const mouthMesh = new THREE.Mesh(mouthGeom, mouthMat);
    mouthMesh.position.set(0, noseWorldY - hY - 1.5, noseSurfZ - hZ + 0.25);
    mouthMesh.renderOrder = 23;
    mouthMesh.visible = false;
    headBone.add(mouthMesh);

    const setColors = (cfg: CatConfig) => {
      parts.setColors(cfg);
      const hex = hexLuminance(cfg.furColor) > 0.72 ? '#1a1a20' : cfg.furColor;
      inkMat.color.set(hex);
      faceInkMat.color.set(hex);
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
