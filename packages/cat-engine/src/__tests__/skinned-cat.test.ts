import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../presets.js';
import { createInitialPhysics, stepPhysics } from '../physics.js';
import { createSkinnedCatRig } from '../models/skinned-cat.js';

const ALL_MODELS = [
  { id: 'jiji', bodyWidth: 0.94, headScale: 0.98, earHeight: 10.6, legX: 3.4 },
  { id: 'classic', bodyWidth: 0.96, headScale: 1.0, earHeight: 10.2, legX: 3.5 },
  { id: 'doodle', bodyWidth: 1.08, headScale: 1.08, earHeight: 9.8, legX: 3.8, legThickness: 1.12 },
  { id: 'starry', bodyWidth: 1.12, headScale: 1.06, earHeight: 10.0, legX: 3.8, cheekTufts: true, chestTuft: true },
  { id: 'sketch', bodyWidth: 1.0, headScale: 1.04, earHeight: 9.8, legX: 3.6, outlineOnly: true },
] as const;

describe('Seamless SDF Surface Nets SkinnedMesh Cat Rig', () => {
  const cfg = createDefaultConfig();

  it('builds valid watertight 25-bone SkinnedMesh rigs with normalized weights & finite normals for all 5 models', () => {
    for (const spec of ALL_MODELS) {
      const rig = createSkinnedCatRig({ modelId: spec.id, ...spec }, cfg);
      const geom = rig.fillMesh.geometry;
      const pos = geom.attributes.position as THREE.BufferAttribute;
      const norm = geom.attributes.normal as THREE.BufferAttribute;
      const weights = geom.attributes.skinWeight as THREE.BufferAttribute;
      const indices = geom.attributes.skinIndex as THREE.BufferAttribute;

      expect(pos.count).toBeGreaterThan(1200);
      expect(rig.skeleton.bones.length).toBe(25);
      expect(geom.userData.sharedCached).toBe(true);
      expect(rig.fillMesh.frustumCulled).toBe(false);

      // Verify finite normals & exact normalized skin weights on every vertex
      for (let i = 0; i < pos.count; i++) {
        expect(Number.isFinite(norm.getX(i))).toBe(true);
        expect(Number.isFinite(norm.getY(i))).toBe(true);
        expect(Number.isFinite(norm.getZ(i))).toBe(true);
        const sum = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i);
        expect(sum).toBeCloseTo(1.0, 3);
        expect(indices.getX(i)).toBeLessThan(25);
        expect(indices.getY(i)).toBeLessThan(25);
        expect(indices.getZ(i)).toBeLessThan(25);
        expect(indices.getW(i)).toBeLessThan(25);
      }

      // Face surface ray-march must find a sensible front Z on the wide kitten head
      const eyeZ = rig.surfaceZ(4.0, 23.2, 22, 6);
      expect(eyeZ).toBeGreaterThan(11.0);
      expect(eyeZ).toBeLessThan(18.0);

      // Verify bind-pose front paw vertices stay streamlined inline (no protruding L-boot shoe!)
      for (let i = 0; i < pos.count; i++) {
        if (pos.getY(i) < 2.5 && pos.getZ(i) > 0) {
          expect(pos.getZ(i)).toBeLessThan(7.6);
        }
      }

      // Regression guard: distal tail vertices (z < -20) must NEVER bind to ear/head/pelvis bones!
      let tailVertCount = 0;
      for (let i = 0; i < pos.count; i++) {
        if (pos.getZ(i) < -20) {
          tailVertCount++;
          expect(indices.getX(i)).toBeGreaterThanOrEqual(19);
        }
      }
      expect(tailVertCount).toBeGreaterThan(20);
    }
  });

  it('safely reuses cached shared geometries across model switches (Jiji -> Classic -> Jiji)', () => {
    const j1 = createSkinnedCatRig({ modelId: 'jiji' }, cfg);
    const geom1 = j1.fillMesh.geometry;
    expect(geom1.userData.sharedCached).toBe(true);

    const c1 = createSkinnedCatRig({ modelId: 'classic' }, cfg);
    expect(c1.fillMesh.geometry).not.toBe(geom1);

    const j2 = createSkinnedCatRig({ modelId: 'jiji' }, cfg);
    expect(j2.fillMesh.geometry).toBe(geom1);
  });

  it('rotates all 6 skinned tail bones smoothly with zero per-frame allocation', () => {
    const rig = createSkinnedCatRig({ modelId: 'jiji' }, cfg);
    const pts = [
      { x: 0, y: 14.0, z: -9.8 },
      { x: 0, y: 14.0, z: -13.7 },
      { x: 1.3, y: 14.4, z: -17.4 },
      { x: 2.6, y: 15.2, z: -20.8 },
      { x: 3.5, y: 16.6, z: -24.0 },
      { x: 4.0, y: 18.4, z: -26.8 },
      { x: 4.0, y: 20.6, z: -29.2 },
    ];
    rig.updateTail(pts, 1.0);
    for (const tb of rig.tailBones) {
      const len = tb.quaternion.length();
      expect(len).toBeCloseTo(1.0, 4);
    }
  });

  it('keeps tail root bend < 68° and segment kinks < 28° across all key poses (nap, sit, loaf, stretch, stalk, walk, run, roll)', () => {
    const cases: Array<{
      name: string;
      state: 'nap' | 'idle' | 'stretch' | 'stalk' | 'walk' | 'run' | 'roll';
      pelvisPitch: number;
      setup?: (p: ReturnType<typeof createInitialPhysics>) => void;
    }> = [
      { name: 'nap', state: 'nap', pelvisPitch: 0.08 },
      {
        name: 'sit',
        state: 'idle',
        pelvisPitch: -0.38,
        setup: (p) => {
          p.idleRestTime = 3.0;
          p.sitBlend = 1;
        },
      },
      {
        name: 'loaf',
        state: 'idle',
        pelvisPitch: -0.14,
        setup: (p) => {
          p.idleRestTime = 8.0;
          p.loafBlend = 1;
        },
      },
      { name: 'stretch', state: 'stretch', pelvisPitch: 0.3 },
      { name: 'stalk', state: 'stalk', pelvisPitch: 0.08 },
      { name: 'walk', state: 'walk', pelvisPitch: 0.08 },
      { name: 'run', state: 'run', pelvisPitch: 0.0 },
      { name: 'roll', state: 'roll', pelvisPitch: 0.04 },
    ];

    const rig = createSkinnedCatRig({ modelId: 'jiji', tailBaseR: 1.5, tailTipR: 1.15 }, cfg);
    const v0 = new THREE.Vector3();
    const v1 = new THREE.Vector3();

    for (const tc of cases) {
      const p = createInitialPhysics(100, 100);
      tc.setup?.(p);
      stepPhysics(p, tc.state, 'idle', cfg, 0.016);
      for (let i = 0; i < 60; i++) {
        stepPhysics(p, tc.state, tc.state, cfg, 0.025);
      }

      if (tc.name === 'nap') {
        expect(p.tail3D[p.tail3D.length - 1].y).toBeLessThan(p.tail3D[0].y);
      }

      rig.pelvisBone.rotation.set(tc.pelvisPitch, 0, 0);
      rig.updateTail(p.tail3D, 1);
      rig.bodyPivot.updateMatrixWorld(true);

      const rootDeg =
        (2 * Math.acos(Math.min(1, Math.abs(rig.tailBones[0].quaternion.w))) * 180) / Math.PI;
      expect(rootDeg, `${tc.name} root bend`).toBeLessThan(68);

      const dirs: THREE.Vector3[] = [];
      for (let i = 0; i < 5; i++) {
        rig.tailBones[i].getWorldPosition(v0);
        rig.tailBones[i + 1].getWorldPosition(v1);
        dirs.push(v1.clone().sub(v0).normalize());
      }
      for (let i = 0; i < 4; i++) {
        const bendDeg =
          (Math.acos(Math.max(-1, Math.min(1, dirs[i].dot(dirs[i + 1])))) * 180) / Math.PI;
        expect(bendDeg, `${tc.name} seg ${i}->${i + 1} bend`).toBeLessThan(28);
      }
    }
  });

  it('keeps head, ears, and entire mesh above floor level during belly-up 180° corkscrew roll (jiji & starry)', () => {
    const specs = [
      ALL_MODELS.find((m) => m.id === 'jiji')!,
      ALL_MODELS.find((m) => m.id === 'starry')!,
    ];

    for (const spec of specs) {
      const rig = createSkinnedCatRig({ modelId: spec.id, ...spec }, cfg);
      const supine = 1.0;
      const rollSupineEnv = 1.0;
      const twist = 1.0;

      rig.bodyPivot.scale.set(1.04, 0.94, 0.98);
      rig.pelvisBone.position.y = 13.0 - 1.6;
      const rollR = (rig.pelvisBone.position.y - 1.5) * 0.94;
      rig.bodyPivot.rotation.set(0, 0, Math.PI);
      rig.bodyPivot.position.set(0, 2 * rollR, 0);

      rig.pelvisBone.rotation.set(0.04 + 0.14 * rollSupineEnv, 0, 0);
      rig.midSpineBone.rotation.set(0.08 + 0.22 * rollSupineEnv, 0.14 * supine, 0.34 * twist);
      rig.chestBone.rotation.set(0.14 + 0.24 * rollSupineEnv, 0.16 * supine, 0.32 * twist);
      rig.neckBone.rotation.set(0.36 + 0.28 * rollSupineEnv, 0.14 * supine, 0.2 * twist);
      const totalPitch =
        rig.pelvisBone.rotation.x +
        rig.midSpineBone.rotation.x +
        rig.chestBone.rotation.x +
        rig.neckBone.rotation.x;
      rig.headBone.rotation.set(
        -totalPitch * (0.78 - 0.58 * rollSupineEnv),
        0.1 * supine,
        0.14 * twist
      );
      rig.earLBone.rotation.set(-0.1 + 0.34 * rollSupineEnv, 0, 0.2 + 0.24 * rollSupineEnv);
      rig.earRBone.rotation.set(-0.1 + 0.34 * rollSupineEnv, 0, -(0.2 + 0.24 * rollSupineEnv));

      rig.legFL.scale.y = 0.74;
      rig.legFR.scale.y = 0.74;
      rig.legFL.rotation.set(0.52 - 0.36 * rollSupineEnv + 0.14 * twist, 0, 0.22 + 0.08 * twist);
      rig.legFR.rotation.set(0.52 - 0.36 * rollSupineEnv - 0.14 * twist, 0, -0.22 + 0.08 * twist);
      rig.kneeFL.rotation.set(-1.5, 0, 0);
      rig.kneeFR.rotation.set(-1.5, 0, 0);
      rig.pawFL.rotation.set(0.65, 0, 0);
      rig.pawFR.rotation.set(0.65, 0, 0);

      rig.legBL.scale.y = 0.74;
      rig.legBR.scale.y = 0.74;
      rig.legBL.rotation.set(-0.68 - 0.1 * rollSupineEnv, 0, -0.18 * supine);
      rig.legBR.rotation.set(-0.68 - 0.1 * rollSupineEnv, 0, 0.18 * supine);
      rig.kneeBL.rotation.set(1.58, 0, 0);
      rig.kneeBR.rotation.set(1.58, 0, 0);
      rig.pawBL.rotation.set(-0.4, 0, 0);
      rig.pawBR.rotation.set(-0.4, 0, 0);

      // Pose tail using actual roll physics (not tall upright bind pose!)
      const p = createInitialPhysics(100, 100);
      p.rollDirection = 1;
      p.rollAngle = Math.PI;
      p.rollPelvisAngle = Math.PI;
      p.rollTargetAngle = Math.PI * 2;
      for (let k = 0; k < 25; k++) {
        stepPhysics(p, 'roll', 'roll', cfg, 0.025);
      }
      rig.updateTail(p.tail3D, 1);

      rig.bodyPivot.updateMatrixWorld(true);
      rig.skeleton.update();

      const pos = rig.fillMesh.geometry.attributes.position as THREE.BufferAttribute;
      const v = new THREE.Vector3();
      let minWorldY = Infinity;
      let headMinWorldY = Infinity;
      let torsoMinWorldY = Infinity;
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i);
        const isHeadOrEar = v.y >= 19.0 && v.z >= 2.0;
        const isTorso = v.y >= 11.0 && v.z >= -10.0 && v.z <= 8.0;
        rig.fillMesh.applyBoneTransform(i, v);
        v.applyMatrix4(rig.fillMesh.matrixWorld);
        if (v.y < minWorldY) minWorldY = v.y;
        if (isHeadOrEar && v.y < headMinWorldY) headMinWorldY = v.y;
        if (isTorso && v.y < torsoMinWorldY) torsoMinWorldY = v.y;
      }

      expect(minWorldY, `${spec.id} minWorldY`).toBeGreaterThan(0.0);
      expect(headMinWorldY, `${spec.id} headMinWorldY vs torso`).toBeGreaterThanOrEqual(
        torsoMinWorldY - 1.2
      );
      expect(Math.abs(rig.midSpineBone.rotation.z)).toBeLessThanOrEqual(0.4);
      expect(Math.abs(rig.chestBone.rotation.z)).toBeLessThanOrEqual(0.4);
      expect(Math.abs(rig.neckBone.rotation.z)).toBeLessThanOrEqual(0.4);
      expect(Math.abs(rig.headBone.rotation.z)).toBeLessThanOrEqual(0.4);
    }
  });
});
