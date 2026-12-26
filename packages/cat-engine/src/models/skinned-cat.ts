import * as THREE from 'three';
import type { CatConfig, Vec3 } from '../types.js';
import { createInvertedHullGeometry } from './geometry.js';
import {
  applyPlushFurColor,
  createFeatheredHaloMaterials,
  createPlushFurMaterial,
  createSoftOutlineMaterial,
  getStickerHex,
} from './shared.js';

export interface SkinnedCatParams {
  modelId: string;
  bodyWidth?: number;
  headScale?: number;
  earHeight?: number;
  earWidth?: number;
  legX?: number;
  legThickness?: number;
  tailBaseR?: number;
  tailTipR?: number;
  cheekTufts?: boolean;
  chestTuft?: boolean;
  stickerThickness?: number;
  outlineOnly?: boolean;
  lineThickness?: number;
  haloThickness?: number;
  gridStep?: number;
}

export interface NormalizedCatParams {
  modelId: string;
  bodyWidth: number;
  headScale: number;
  earHeight: number;
  earWidth: number;
  legX: number;
  legThickness: number;
  tailBaseR: number;
  tailTipR: number;
  cheekTufts: boolean;
  chestTuft: boolean;
  stickerThickness: number;
  outlineOnly: boolean;
  lineThickness: number;
  haloThickness: number;
  gridStep: number;
}

export interface SkinnedCatParts {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  skeleton: THREE.Skeleton;
  fillMesh: THREE.SkinnedMesh;
  outlineGeom: THREE.BufferGeometry;
  haloGeom1: THREE.BufferGeometry | null;
  outlineMesh: THREE.SkinnedMesh | null;
  haloMesh1: THREE.SkinnedMesh | null;
  haloMesh2: THREE.SkinnedMesh | null;
  furMat: THREE.MeshStandardMaterial;
  outlineMat: THREE.MeshBasicMaterial;
  haloMat1: THREE.MeshBasicMaterial;
  haloMat2: THREE.MeshBasicMaterial;
  pelvisBone: THREE.Bone;
  midSpineBone: THREE.Bone;
  chestBone: THREE.Bone;
  neckBone: THREE.Bone;
  headBone: THREE.Bone;
  earLBone: THREE.Bone;
  earRBone: THREE.Bone;
  legFL: THREE.Bone;
  kneeFL: THREE.Bone;
  pawFL: THREE.Bone;
  legFR: THREE.Bone;
  kneeFR: THREE.Bone;
  pawFR: THREE.Bone;
  legBL: THREE.Bone;
  kneeBL: THREE.Bone;
  pawBL: THREE.Bone;
  legBR: THREE.Bone;
  kneeBR: THREE.Bone;
  pawBR: THREE.Bone;
  tailBones: THREE.Bone[];
  surfaceZ: (x: number, y: number, zStart?: number, zMin?: number) => number;
  setColors: (cfg: CatConfig) => void;
  updateTail: (points3D: Vec3[], radiusScale: number) => void;
  legUpperLen: number;
  legLowerLen: number;
  legBaseY: number;
  legFrontZ: number;
  headSeatedPos: Vec3;
  headQuadPos: Vec3;
  headCenterWorld: Vec3;
  headRadiusX: number;
  headRadiusY: number;
  headRadiusZ: number;
}

const TAIL_SEG_COUNT = 6;
export const TAIL_SEG_LEN = 3.9;
export const PELVIS_BONE_Y = 13.0;
export const CHEST_BONE_Y = 14.4;
export const HEAD_BONE_Y = 21.6;
export const TAIL_ROOT_POS = new THREE.Vector3(0, 14.0, -9.8);
export const BIND_TAIL_DIR = new THREE.Vector3(0, 0.55, -0.835).normalize();

export const UPPER_LEG_LEN = 4.9;
export const LOWER_LEG_LEN = 4.0;

// ---- Fast SDF Primitives ----

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Smooth polynomial minimum (quadratic) — creates silky organic anatomical fillets. */
function smin(a: number, b: number, k: number): number {
  if (k <= 0) return a < b ? a : b;
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/** Exact tapered capsule (round cone) between A (radius ra) and B (radius rb). */
function sdCapsule(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  ra: number,
  rb: number
): number {
  const bax = bx - ax;
  const bay = by - ay;
  const baz = bz - az;
  const pax = px - ax;
  const pay = py - ay;
  const paz = pz - az;
  const baDot = bax * bax + bay * bay + baz * baz;
  const t = baDot > 1e-8 ? clamp((pax * bax + pay * bay + paz * baz) / baDot, 0, 1) : 0;
  const dx = pax - bax * t;
  const dy = pay - bay * t;
  const dz = paz - baz * t;
  const r = ra + (rb - ra) * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
}

/** Approximate smooth ellipsoid centered at (cx, cy, cz) with radii (rx, ry, rz). */
function sdEllipsoid(
  px: number,
  py: number,
  pz: number,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number
): number {
  const dx = px - cx;
  const dy = py - cy;
  const dz = pz - cz;
  const k0x = dx / rx;
  const k0y = dy / ry;
  const k0z = dz / rz;
  const k0 = Math.sqrt(k0x * k0x + k0y * k0y + k0z * k0z);
  if (k0 < 1e-6) return -Math.min(rx, ry, rz);
  const k1x = dx / (rx * rx);
  const k1y = dy / (ry * ry);
  const k1z = pz === cz ? 0 : dz / (rz * rz);
  const k1 = Math.sqrt(k1x * k1x + k1y * k1y + k1z * k1z);
  return (k0 * (k0 - 1.0)) / Math.max(k1, 1e-6);
}

/** Flattened triangular feline ear capsule (wider in X, flatter in Z, softly rounded tip). */
function sdEar(
  px: number,
  py: number,
  pz: number,
  bx: number,
  by: number,
  bz: number,
  tx: number,
  ty: number,
  tz: number,
  rBase: number,
  rTip: number,
  flattenZ = 0.58
): number {
  // Squash Z around ear midline to shape realistic feline pinna instead of a tubular horn
  const mx = (bx + tx) * 0.5;
  const mz = (bz + tz) * 0.5;
  const sz = mz + (pz - mz) / flattenZ;
  // Slightly tilt base thickness outward for soft outer rim
  const d = sdCapsule(px, py, sz, bx, by, bz, tx, ty, tz, rBase, rTip);
  void mx;
  return d * flattenZ;
}

function normalizeParams(input: SkinnedCatParams): NormalizedCatParams {
  return {
    modelId: input.modelId,
    bodyWidth: input.bodyWidth ?? 1.0,
    headScale: input.headScale ?? 1.0,
    earHeight: input.earHeight ?? 10.2,
    earWidth: input.earWidth ?? 1.0,
    legX: input.legX ?? 3.5,
    legThickness: input.legThickness ?? 1.0,
    tailBaseR: input.tailBaseR ?? 1.55,
    tailTipR: input.tailTipR ?? 1.18,
    cheekTufts: input.cheekTufts ?? false,
    chestTuft: input.chestTuft ?? false,
    stickerThickness: input.stickerThickness ?? 1.2,
    outlineOnly: input.outlineOnly ?? false,
    lineThickness: input.lineThickness ?? 1.35,
    haloThickness: input.haloThickness ?? 2.1,
    gridStep: input.gridStep ?? 0.68,
  };
}

interface CatAnatomySDF {
  params: NormalizedCatParams;
  sdf: (x: number, y: number, z: number) => number;
  sdfBodyHead: (x: number, y: number, z: number) => number;
  sdfLegFL: (x: number, y: number, z: number) => number;
  sdfLegFR: (x: number, y: number, z: number) => number;
  sdfLegBL: (x: number, y: number, z: number) => number;
  sdfLegBR: (x: number, y: number, z: number) => number;
  sdfEarL: (x: number, y: number, z: number) => number;
  sdfEarR: (x: number, y: number, z: number) => number;
  sdfTail: (x: number, y: number, z: number) => number;
  headCenter: THREE.Vector3;
  headRX: number;
  headRY: number;
  headRZ: number;
  tailPoints: THREE.Vector3[];
}

function buildCatAnatomy(p: NormalizedCatParams): CatAnatomySDF {
  const bw = p.bodyWidth;
  const hs = p.headScale;
  const lt = p.legThickness;
  const lxF = p.legX;
  const lxB = p.legX + 0.2;

  const headCenter = new THREE.Vector3(0, 23.8, 8.2);
  const headRX = 9.2 * hs;
  const headRY = 7.7 * hs;
  const headRZ = 7.8 * hs;

  const earBaseX = 5.1 * hs;
  const earBaseY = 28.4;
  const earBaseZ = 7.6;
  const earTipX = 6.7 * hs;
  const earTipY = 28.4 + p.earHeight;
  const earTipZ = 7.1;
  const earBaseR = 3.25 * p.earWidth * hs;
  const earTipR = 1.05 * hs;

  const tailPoints: THREE.Vector3[] = [];
  for (let i = 0; i <= TAIL_SEG_COUNT; i++) {
    tailPoints.push(TAIL_ROOT_POS.clone().addScaledVector(BIND_TAIL_DIR, i * TAIL_SEG_LEN));
  }

  const sdfTorsoNeck = (x: number, y: number, z: number): number => {
    if (z < -15.5 || y > 25.3 || Math.abs(x) > 10.5) return 100;
    const pelvis = sdEllipsoid(x, y, z, 0, 13.0, -7.2, 5.2 * bw, 5.0 * bw, 5.8);
    const waist = sdEllipsoid(x, y, z, 0, 12.8, -1.2, 4.4 * bw, 4.35 * bw, 6.2);
    const chest = sdEllipsoid(x, y, z, 0, 14.4, 5.4, 5.0 * bw, 5.2 * bw, 5.6);
    let d = smin(pelvis, waist, 2.8);
    d = smin(d, chest, 2.8);

    const neck = sdCapsule(x, y, z, 0, 15.2, 6.2, 0, 20.6, 7.6, 4.4 * bw, 4.0 * hs);
    d = smin(d, neck, 2.6);

    if (p.chestTuft) {
      const tuft = sdCapsule(x, y, z, 0, 13.8, 9.8, 0, 11.4, 11.4, 2.6, 0.9);
      d = smin(d, tuft, 1.2);
    }
    return d;
  };

  const sdfHead = (x: number, y: number, z: number): number => {
    // Cheap AABB reject when far from head
    if (y < 14.8 || z < -2.5) return 100;
    const ax = Math.abs(x);
    let d = sdEllipsoid(
      x,
      y,
      z,
      headCenter.x,
      headCenter.y,
      headCenter.z,
      headRX,
      headRY,
      headRZ
    );
    // Soft plush feline cheek puffs (wide, adorable cat face — zero rodent cone!)
    const cheek = sdEllipsoid(
      ax,
      y,
      z,
      5.3 * hs,
      21.9,
      9.5,
      4.5 * hs,
      3.5 * hs,
      3.9 * hs
    );
    d = smin(d, cheek, 2.6);
    // Gentle rounded chin / kitten muzzle pad
    const chin = sdEllipsoid(x, y, z, 0, 20.3, 11.0, 3.0 * hs, 2.2 * hs, 2.4 * hs);
    d = smin(d, chin, 2.2);

    if (p.cheekTufts) {
      const t1 = sdCapsule(ax, y, z, 8.2 * hs, 22.6, 8.0, 11.4 * hs, 23.2, 7.2, 1.85, 0.72);
      const t2 = sdCapsule(ax, y, z, 8.0 * hs, 21.2, 8.2, 10.8 * hs, 20.6, 7.6, 1.65, 0.65);
      d = smin(d, Math.min(t1, t2), 1.2);
    }
    return d;
  };

  const sdfBodyHead = (x: number, y: number, z: number): number => {
    const t = sdfTorsoNeck(x, y, z);
    if (y < 14.8 || z < -2.5) return t;
    const h = sdfHead(x, y, z);
    return smin(t, h, 2.4);
  };

  const sdfEarL = (x: number, y: number, z: number): number => {
    if (x > 2.0 || y < 23.8) return 100;
    return sdEar(x, y, z, -earBaseX, earBaseY, earBaseZ, -earTipX, earTipY, earTipZ, earBaseR, earTipR, 0.58);
  };

  const sdfEarR = (x: number, y: number, z: number): number => {
    if (x < -2.0 || y < 23.8) return 100;
    return sdEar(x, y, z, earBaseX, earBaseY, earBaseZ, earTipX, earTipY, earTipZ, earBaseR, earTipR, 0.58);
  };

  const makeLegSdf = (lx: number, zBase: number, rTop: number, rMid: number, rAnkle: number) => {
    return (x: number, y: number, z: number): number => {
      if (y > 15.3) return 100;
      const upper = sdCapsule(x, y, z, lx, 11.4, zBase, lx, 6.5, zBase, rTop * lt, rMid * lt);
      const lower = sdCapsule(x, y, z, lx, 6.5, zBase, lx, 2.5, zBase, rMid * lt, rAnkle * lt);
      // Soft vertical inline -Y paw droplet (no protruding L-boot shoe when leg lifts!)
      const paw = sdCapsule(x, y, z, lx, 2.5, zBase, lx, 1.35, zBase, 1.48 * lt, 1.35 * lt);
      return smin(smin(upper, lower, 1.0), paw, 0.7);
    };
  };

  const sdfLegFL = makeLegSdf(-lxF, 5.4, 2.65, 1.95, 1.55);
  const sdfLegFR = makeLegSdf(lxF, 5.4, 2.65, 1.95, 1.55);
  const sdfLegBL = makeLegSdf(-lxB, -6.4, 3.05, 2.05, 1.55);
  const sdfLegBR = makeLegSdf(lxB, -6.4, 3.05, 2.05, 1.55);

  const sdfTail = (x: number, y: number, z: number): number => {
    if (z > -5.5 || y < 9.8) return 100;
    let d = 100;
    for (let i = 0; i < TAIL_SEG_COUNT; i++) {
      const a = tailPoints[i];
      const b = tailPoints[i + 1];
      const t0 = i / TAIL_SEG_COUNT;
      const t1 = (i + 1) / TAIL_SEG_COUNT;
      const r0 = p.tailBaseR + (p.tailTipR - p.tailBaseR) * t0;
      const r1 = p.tailBaseR + (p.tailTipR - p.tailBaseR) * t1;
      const segD = sdCapsule(x, y, z, a.x, a.y, a.z, b.x, b.y, b.z, r0, r1);
      d = i === 0 ? segD : Math.min(d, segD);
    }
    return d;
  };

  const sdf = (x: number, y: number, z: number): number => {
    let d = sdfBodyHead(x, y, z);

    // Smooth-union ears into skull
    if (y >= 23.8) {
      const eMin = Math.min(sdfEarL(x, y, z), sdfEarR(x, y, z));
      if (eMin < 20) d = smin(d, eMin, 1.5);
    }

    // Hard-min BETWEEN distinct legs so left/right and front/back NEVER form webbing!
    if (y <= 15.3) {
      const frontMin = Math.min(sdfLegFL(x, y, z), sdfLegFR(x, y, z));
      const backMin = Math.min(sdfLegBL(x, y, z), sdfLegBR(x, y, z));
      if (frontMin < 20) d = smin(d, frontMin, 2.4);
      if (backMin < 20) d = smin(d, backMin, 2.6);
    }

    // Smooth-union tail into pelvis (tighter 1.8 fillet keeps slimmer tail neat with no root bulb)
    if (z <= -5.5 && y >= 9.8) {
      const td = sdfTail(x, y, z);
      if (td < 20) {
        d = z > -13.0 ? smin(d, td, 1.8) : Math.min(d, td);
      }
    }

    return d;
  };

  return {
    params: p,
    sdf,
    sdfBodyHead,
    sdfLegFL,
    sdfLegFR,
    sdfLegBL,
    sdfLegBR,
    sdfEarL,
    sdfEarR,
    sdfTail,
    headCenter,
    headRX,
    headRY,
    headRZ,
    tailPoints,
  };
}

// ---- Surface Nets Isosurface Extractor + Taubin Smooth + Newton Projection ----

const CUBE_CORNERS: ReadonlyArray<[number, number, number]> = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];

const CUBE_EDGES: ReadonlyArray<[number, number]> = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];

function extractSurfaceNets(
  sdf: (x: number, y: number, z: number) => number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  step: number
): THREE.BufferGeometry {
  const nx = Math.ceil((maxX - minX) / step) + 1;
  const ny = Math.ceil((maxY - minY) / step) + 1;
  const nz = Math.ceil((maxZ - minZ) / step) + 1;
  const nxy = nx * ny;
  const grid = new Float32Array(nx * ny * nz);

  for (let k = 0; k < nz; k++) {
    const z = minZ + k * step;
    const kOff = k * nxy;
    for (let j = 0; j < ny; j++) {
      const y = minY + j * step;
      const jkOff = kOff + j * nx;
      for (let i = 0; i < nx; i++) {
        grid[jkOff + i] = sdf(minX + i * step, y, z);
      }
    }
  }

  const cx = nx - 1;
  const cy = ny - 1;
  const cz = nz - 1;
  const cellVert = new Int32Array(cx * cy * cz).fill(-1);
  const positions: number[] = [];

  const cornerVals = new Float32Array(8);
  for (let k = 0; k < cz; k++) {
    for (let j = 0; j < cy; j++) {
      for (let i = 0; i < cx; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          const [ox, oy, oz] = CUBE_CORNERS[c];
          const v = grid[(k + oz) * nxy + (j + oy) * nx + (i + ox)];
          cornerVals[c] = v;
          if (v < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;

        let sx = 0;
        let sy = 0;
        let sz = 0;
        let count = 0;
        for (let e = 0; e < 12; e++) {
          const [a, b] = CUBE_EDGES[e];
          const va = cornerVals[a];
          const vb = cornerVals[b];
          if ((va < 0) === (vb < 0)) continue;
          const denom = va - vb;
          const t = Math.abs(denom) > 1e-6 ? va / denom : 0.5;
          const ca = CUBE_CORNERS[a];
          const cb = CUBE_CORNERS[b];
          sx += ca[0] + (cb[0] - ca[0]) * t;
          sy += ca[1] + (cb[1] - ca[1]) * t;
          sz += ca[2] + (cb[2] - ca[2]) * t;
          count++;
        }
        const inv = 1 / Math.max(1, count);
        const vIdx = positions.length / 3;
        positions.push(
          minX + (i + sx * inv) * step,
          minY + (j + sy * inv) * step,
          minZ + (k + sz * inv) * step
        );
        cellVert[k * cx * cy + j * cx + i] = vIdx;
      }
    }
  }

  const indices: number[] = [];
  const cIdx = (i: number, j: number, k: number) => cellVert[k * cx * cy + j * cx + i];
  const gVal = (i: number, j: number, k: number) => grid[k * nxy + j * nx + i];

  const emitQuad = (v0: number, v1: number, v2: number, v3: number, flip: boolean) => {
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return;
    if (!flip) {
      indices.push(v0, v1, v2, v0, v2, v3);
    } else {
      indices.push(v0, v2, v1, v0, v3, v2);
    }
  };

  // X-edges: (+Y) x (+Z) = +X outward
  for (let k = 1; k < cz; k++) {
    for (let j = 1; j < cy; j++) {
      for (let i = 0; i < cx; i++) {
        const va = gVal(i, j, k);
        const vb = gVal(i + 1, j, k);
        if ((va < 0) === (vb < 0)) continue;
        emitQuad(
          cIdx(i, j - 1, k - 1),
          cIdx(i, j, k - 1),
          cIdx(i, j, k),
          cIdx(i, j - 1, k),
          va >= 0
        );
      }
    }
  }

  // Y-edges: (+Z) x (+X) = +Y outward
  for (let k = 1; k < cz; k++) {
    for (let j = 0; j < cy; j++) {
      for (let i = 1; i < cx; i++) {
        const va = gVal(i, j, k);
        const vb = gVal(i, j + 1, k);
        if ((va < 0) === (vb < 0)) continue;
        emitQuad(
          cIdx(i - 1, j, k - 1),
          cIdx(i - 1, j, k),
          cIdx(i, j, k),
          cIdx(i, j, k - 1),
          va >= 0
        );
      }
    }
  }

  // Z-edges: (+X) x (+Y) = +Z outward
  for (let k = 0; k < cz; k++) {
    for (let j = 1; j < cy; j++) {
      for (let i = 1; i < cx; i++) {
        const va = gVal(i, j, k);
        const vb = gVal(i, j, k + 1);
        if ((va < 0) === (vb < 0)) continue;
        emitQuad(
          cIdx(i - 1, j - 1, k),
          cIdx(i, j - 1, k),
          cIdx(i, j, k),
          cIdx(i - 1, j, k),
          va >= 0
        );
      }
    }
  }

  const vertCount = positions.length / 3;
  const posArr = new Float32Array(positions);

  // Build vertex adjacency once for fast Taubin smoothing
  const neighbors: number[][] = Array.from({ length: vertCount }, () => []);
  const addEdge = (a: number, b: number) => {
    if (!neighbors[a].includes(b)) neighbors[a].push(b);
    if (!neighbors[b].includes(a)) neighbors[b].push(a);
  };
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t];
    const b = indices[t + 1];
    const c = indices[t + 2];
    addEdge(a, b);
    addEdge(b, c);
    addEdge(c, a);
  }

  const tmp = new Float32Array(posArr.length);
  const laplaceStep = (weight: number) => {
    for (let i = 0; i < vertCount; i++) {
      const nb = neighbors[i];
      const base = i * 3;
      if (nb.length === 0) {
        tmp[base] = posArr[base];
        tmp[base + 1] = posArr[base + 1];
        tmp[base + 2] = posArr[base + 2];
        continue;
      }
      let ax = 0;
      let ay = 0;
      let az = 0;
      for (let m = 0; m < nb.length; m++) {
        const nbBase = nb[m] * 3;
        ax += posArr[nbBase];
        ay += posArr[nbBase + 1];
        az += posArr[nbBase + 2];
      }
      const inv = 1 / nb.length;
      tmp[base] = posArr[base] + (ax * inv - posArr[base]) * weight;
      tmp[base + 1] = posArr[base + 1] + (ay * inv - posArr[base + 1]) * weight;
      tmp[base + 2] = posArr[base + 2] + (az * inv - posArr[base + 2]) * weight;
    }
    posArr.set(tmp);
  };

  // 3 passes of shrinkage-free Taubin smoothing (lambda=0.50, mu=-0.53)
  for (let pass = 0; pass < 3; pass++) {
    laplaceStep(0.5);
    laplaceStep(-0.53);
  }

  // 1 damped Newton projection onto f(p) = 0 for razor-accurate crisp silhouettes
  const eps = 0.08;
  const maxMove = 0.35 * step;
  for (let i = 0; i < vertCount; i++) {
    const base = i * 3;
    const x = posArr[base];
    const y = posArr[base + 1];
    const z = posArr[base + 2];
    const f = sdf(x, y, z);
    const gx = sdf(x + eps, y, z) - sdf(x - eps, y, z);
    const gy = sdf(x, y + eps, z) - sdf(x, y - eps, z);
    const gz = sdf(x, y, z + eps) - sdf(x, y, z - eps);
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz);
    if (gl > 1e-5) {
      const d = clamp(f, -maxMove, maxMove) / gl;
      posArr[base] = x - gx * d;
      posArr[base + 1] = y - gy * d;
      posArr[base + 2] = z - gz * d;
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/** Ray-marches backward along -Z from zStart onto the SDF zero-surface f(p) = 0. */
function findSurfaceZ(
  sdf: (x: number, y: number, z: number) => number,
  x: number,
  y: number,
  zStart = 20,
  zMin = 0
): number {
  let z = zStart;
  for (let i = 0; i < 48 && z > zMin; i++) {
    const d = sdf(x, y, z);
    if (d <= 0.02) return z;
    z -= Math.max(0.08, Math.min(0.6, d * 0.7));
  }
  return Math.max(zMin, z);
}

// ---- Bone Indices & Region-Aware Skinning ----

const BONE = {
  pelvis: 0,
  midSpine: 1,
  chest: 2,
  neck: 3,
  head: 4,
  earL: 5,
  earR: 6,
  legFL: 7,
  kneeFL: 8,
  pawFL: 9,
  legFR: 10,
  kneeFR: 11,
  pawFR: 12,
  legBL: 13,
  kneeBL: 14,
  pawBL: 15,
  legBR: 16,
  kneeBR: 17,
  pawBR: 18,
  tail0: 19,
  tail1: 20,
  tail2: 21,
  tail3: 22,
  tail4: 23,
  tail5: 24,
} as const;

function segDistSq(
  px: number,
  py: number,
  pz: number,
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const abLenSq = abx * abx + aby * aby + abz * abz;
  const t = abLenSq > 1e-8 ? clamp(((px - ax) * abx + (py - ay) * aby + (pz - az) * abz) / abLenSq, 0, 1) : 0;
  const dx = px - (ax + abx * t);
  const dy = py - (ay + aby * t);
  const dz = pz - (az + abz * t);
  return dx * dx + dy * dy + dz * dz;
}

function assignRegionSkinWeights(geom: THREE.BufferGeometry, anatomy: CatAnatomySDF): void {
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const count = pos.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  const p = anatomy.params;
  const hs = p.headScale;
  const lxF = p.legX;
  const lxB = p.legX + 0.2;

  const boneSegs: Array<{ id: number; a: [number, number, number]; b: [number, number, number]; sigma: number }> = [
    { id: BONE.pelvis, a: [0, 13.0, -9.8], b: [0, 12.9, -4.0], sigma: 4.5 },
    { id: BONE.midSpine, a: [0, 12.9, -4.0], b: [0, 13.6, 2.2], sigma: 4.2 },
    { id: BONE.chest, a: [0, 13.6, 2.2], b: [0, 15.2, 6.4], sigma: 4.2 },
    { id: BONE.neck, a: [0, 15.2, 6.4], b: [0, 20.8, 7.6], sigma: 3.0 },
    { id: BONE.head, a: [0, 21.2, 7.8], b: [0, 27.2, 8.2], sigma: 5.5 },
    { id: BONE.earL, a: [-5.1 * hs, 28.4, 7.6], b: [-6.7 * hs, 28.4 + p.earHeight, 7.1], sigma: 2.2 },
    { id: BONE.earR, a: [5.1 * hs, 28.4, 7.6], b: [6.7 * hs, 28.4 + p.earHeight, 7.1], sigma: 2.2 },
    { id: BONE.legFL, a: [-lxF, 11.4, 5.4], b: [-lxF, 6.5, 5.4], sigma: 2.1 },
    { id: BONE.kneeFL, a: [-lxF, 6.5, 5.4], b: [-lxF, 2.5, 5.4], sigma: 1.8 },
    { id: BONE.pawFL, a: [-lxF, 2.5, 5.4], b: [-lxF, 0.9, 5.4], sigma: 1.55 },
    { id: BONE.legFR, a: [lxF, 11.4, 5.4], b: [lxF, 6.5, 5.4], sigma: 2.1 },
    { id: BONE.kneeFR, a: [lxF, 6.5, 5.4], b: [lxF, 2.5, 5.4], sigma: 1.8 },
    { id: BONE.pawFR, a: [lxF, 2.5, 5.4], b: [lxF, 0.9, 5.4], sigma: 1.55 },
    { id: BONE.legBL, a: [-lxB, 11.4, -6.4], b: [-lxB, 6.5, -6.4], sigma: 2.1 },
    { id: BONE.kneeBL, a: [-lxB, 6.5, -6.4], b: [-lxB, 2.5, -6.4], sigma: 1.8 },
    { id: BONE.pawBL, a: [-lxB, 2.5, -6.4], b: [-lxB, 0.9, -6.4], sigma: 1.55 },
    { id: BONE.legBR, a: [lxB, 11.4, -6.4], b: [lxB, 6.5, -6.4], sigma: 2.1 },
    { id: BONE.kneeBR, a: [lxB, 6.5, -6.4], b: [lxB, 2.5, -6.4], sigma: 1.8 },
    { id: BONE.pawBR, a: [lxB, 2.5, -6.4], b: [lxB, 0.9, -6.4], sigma: 1.55 },
  ];

  for (let i = 0; i < TAIL_SEG_COUNT; i++) {
    const a = anatomy.tailPoints[i];
    const b = anatomy.tailPoints[i + 1];
    boneSegs.push({ id: BONE.tail0 + i, a: [a.x, a.y, a.z], b: [b.x, b.y, b.z], sigma: 2.4 });
  }

  const candSpine = [BONE.pelvis, BONE.midSpine, BONE.chest, BONE.neck, BONE.head];
  const candEarL = [BONE.head, BONE.earL];
  const candEarR = [BONE.head, BONE.earR];
  const candFL = [BONE.chest, BONE.legFL, BONE.kneeFL, BONE.pawFL];
  const candFR = [BONE.chest, BONE.legFR, BONE.kneeFR, BONE.pawFR];
  const candBL = [BONE.pelvis, BONE.legBL, BONE.kneeBL, BONE.pawBL];
  const candBR = [BONE.pelvis, BONE.legBR, BONE.kneeBR, BONE.pawBR];
  const candTail = [BONE.pelvis, BONE.tail0, BONE.tail1, BONE.tail2, BONE.tail3, BONE.tail4, BONE.tail5];

  const writeTop4 = (vIdx: number, x: number, y: number, z: number, candidates: number[]) => {
    const scored: Array<{ id: number; w: number }> = [];
    for (let c = 0; c < candidates.length; c++) {
      const seg = boneSegs[candidates[c]];
      const d2 = segDistSq(x, y, z, seg.a[0], seg.a[1], seg.a[2], seg.b[0], seg.b[1], seg.b[2]);
      const inv2s2 = 0.5 / (seg.sigma * seg.sigma);
      const w = Math.exp(-d2 * inv2s2);
      scored.push({ id: seg.id, w });
    }
    // Special hard anatomical clamps so head/face stay crisp and paws bend cleanly
    scored.sort((a, b) => b.w - a.w);
    const k = Math.min(4, scored.length);
    let sum = 0;
    for (let m = 0; m < k; m++) sum += scored[m].w;
    const base = vIdx * 4;
    if (sum < 1e-8) {
      skinIndices[base] = candidates[0];
      skinWeights[base] = 1;
      return;
    }
    for (let m = 0; m < k; m++) {
      skinIndices[base + m] = scored[m].id;
      skinWeights[base + m] = scored[m].w / sum;
    }
  };

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    // Keep ears cleanly attached to head + ear bone (strictly in front head region z >= 2.0 so tall tail tip never binds to ears!)
    if (y >= 26.8 && z >= 2.0) {
      const dHead = anatomy.sdfBodyHead(x, y, z);
      const dEL = anatomy.sdfEarL(x, y, z);
      const dER = anatomy.sdfEarR(x, y, z);
      if (dEL < dHead + 0.5 && dEL < dER) {
        writeTop4(i, x, y, z, candEarL);
        continue;
      }
      if (dER < dHead + 0.5) {
        writeTop4(i, x, y, z, candEarR);
        continue;
      }
    }

    // Keep head & cheeks crisp on headBone so eyes/whiskers/nose never shear from face!
    if (y >= 20.6 && z >= 2.2) {
      const base = i * 4;
      const neckBlend = clamp((22.8 - y) / 2.2, 0, 1) * 0.25;
      skinIndices[base] = BONE.head;
      skinIndices[base + 1] = BONE.neck;
      skinWeights[base] = 1 - neckBlend;
      skinWeights[base + 1] = neckBlend;
      continue;
    }

    // Tail vertices blend strictly along tail chain + pelvis
    if (z <= -9.0 && y >= 11.0) {
      const dTail = anatomy.sdfTail(x, y, z);
      const dBody = anatomy.sdfBodyHead(x, y, z);
      if (dTail <= dBody + 1.2) {
        writeTop4(i, x, y, z, candTail);
        continue;
      }
    }

    // Leg vertices blend strictly within their own leg + attaching torso bone (ZERO cross-leg tearing!)
    if (y <= 13.3) {
      const dFL = anatomy.sdfLegFL(x, y, z);
      const dFR = anatomy.sdfLegFR(x, y, z);
      const dBL = anatomy.sdfLegBL(x, y, z);
      const dBR = anatomy.sdfLegBR(x, y, z);
      const dMinLeg = Math.min(dFL, dFR, dBL, dBR);
      const dBody = anatomy.sdfBodyHead(x, y, z);
      if (dMinLeg <= dBody + 1.8) {
        if (dFL === dMinLeg) writeTop4(i, x, y, z, candFL);
        else if (dFR === dMinLeg) writeTop4(i, x, y, z, candFR);
        else if (dBL === dMinLeg) writeTop4(i, x, y, z, candBL);
        else writeTop4(i, x, y, z, candBR);
        continue;
      }
    }

    // Torso & neck spine chain
    writeTop4(i, x, y, z, candSpine);
  }

  geom.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geom.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
}

// ---- Geometry Cache per Model ----

interface CachedSkinnedGeometry {
  fillGeom: THREE.BufferGeometry;
  outlineGeom: THREE.BufferGeometry;
  haloGeom1: THREE.BufferGeometry | null;
  haloGeom2: THREE.BufferGeometry | null;
  anatomy: CatAnatomySDF;
}

const geometryCache = new Map<string, CachedSkinnedGeometry>();

function getOrBuildCachedGeometry(rawParams: SkinnedCatParams): CachedSkinnedGeometry {
  const cached = geometryCache.get(rawParams.modelId);
  if (cached) return cached;

  const p = normalizeParams(rawParams);
  const anatomy = buildCatAnatomy(p);

  const fillGeom = extractSurfaceNets(
    anatomy.sdf,
    -13,
    13,
    -1.0,
    42.5,
    -31.5,
    18.0,
    p.gridStep
  );
  assignRegionSkinWeights(fillGeom, anatomy);
  fillGeom.userData.sharedCached = true;

  const outT = p.outlineOnly ? p.lineThickness : p.stickerThickness;
  const outlineGeom = createInvertedHullGeometry(fillGeom, outT);
  outlineGeom.userData.sharedCached = true;

  let haloGeom1: THREE.BufferGeometry | null = null;
  let haloGeom2: THREE.BufferGeometry | null = null;
  if (p.outlineOnly) {
    haloGeom1 = createInvertedHullGeometry(fillGeom, p.haloThickness);
    haloGeom1.userData.sharedCached = true;
  } else {
    haloGeom1 = createInvertedHullGeometry(fillGeom, outT + 0.55);
    haloGeom1.userData.sharedCached = true;
    haloGeom2 = createInvertedHullGeometry(fillGeom, outT + 1.35);
    haloGeom2.userData.sharedCached = true;
  }

  const entry: CachedSkinnedGeometry = {
    fillGeom,
    outlineGeom,
    haloGeom1,
    haloGeom2,
    anatomy,
  };
  geometryCache.set(rawParams.modelId, entry);
  return entry;
}

// ---- Build Full Rig Instance ----

export function createSkinnedCatRig(rawParams: SkinnedCatParams, initialConfig: CatConfig): SkinnedCatParts {
  const cached = getOrBuildCachedGeometry(rawParams);
  const { anatomy } = cached;
  const p = anatomy.params;
  const hs = p.headScale;
  const lxF = p.legX;
  const lxB = p.legX + 0.2;

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Build 25-bone hierarchical skeleton matching exact SDF bind pose
  const pelvisBone = new THREE.Bone();
  pelvisBone.position.set(0, PELVIS_BONE_Y, -7.2);

  const midSpineBone = new THREE.Bone();
  midSpineBone.position.set(0, -0.2, 6.0);
  pelvisBone.add(midSpineBone);

  const chestBone = new THREE.Bone();
  chestBone.position.set(0, 1.6, 6.6);
  midSpineBone.add(chestBone);

  const neckBone = new THREE.Bone();
  neckBone.position.set(0, 2.2, 1.4);
  chestBone.add(neckBone);

  const headBone = new THREE.Bone();
  headBone.position.set(0, 5.0, 1.0); // world (0, HEAD_BONE_Y = 21.6, 7.8)
  neckBone.add(headBone);

  const earLBone = new THREE.Bone();
  earLBone.position.set(-5.1 * hs, 6.8, -0.2); // world (-5.1*hs, 28.4, 7.6)
  headBone.add(earLBone);

  const earRBone = new THREE.Bone();
  earRBone.position.set(5.1 * hs, 6.8, -0.2); // world (+5.1*hs, 28.4, 7.6)
  headBone.add(earRBone);

  const makeLegBones = (x: number, yRel: number, zRel: number, parent: THREE.Bone) => {
    const hip = new THREE.Bone();
    hip.position.set(x, yRel, zRel);
    const knee = new THREE.Bone();
    knee.position.set(0, -UPPER_LEG_LEN, 0);
    const paw = new THREE.Bone();
    paw.position.set(0, -LOWER_LEG_LEN, 0);
    knee.add(paw);
    hip.add(knee);
    parent.add(hip);
    return { hip, knee, paw };
  };

  const fl = makeLegBones(-lxF, -3.0, 0.0, chestBone); // world (-lxF, 11.4, 5.4)
  const fr = makeLegBones(lxF, -3.0, 0.0, chestBone);
  const bl = makeLegBones(-lxB, -1.6, 0.8, pelvisBone); // world (-lxB, 11.4, -6.4)
  const br = makeLegBones(lxB, -1.6, 0.8, pelvisBone);

  const tailBones: THREE.Bone[] = [];
  let prevTailParent: THREE.Bone = pelvisBone;
  for (let i = 0; i < TAIL_SEG_COUNT; i++) {
    const tb = new THREE.Bone();
    if (i === 0) {
      tb.position.set(0, 1.0, -2.6); // world (0, 15.2, -9.8)
    } else {
      tb.position.copy(BIND_TAIL_DIR).multiplyScalar(TAIL_SEG_LEN);
    }
    prevTailParent.add(tb);
    tailBones.push(tb);
    prevTailParent = tb;
  }

  const orderedBones: THREE.Bone[] = [
    pelvisBone,
    midSpineBone,
    chestBone,
    neckBone,
    headBone,
    earLBone,
    earRBone,
    fl.hip,
    fl.knee,
    fl.paw,
    fr.hip,
    fr.knee,
    fr.paw,
    bl.hip,
    bl.knee,
    bl.paw,
    br.hip,
    br.knee,
    br.paw,
    ...tailBones,
  ];

  // Add skeleton root BEFORE binding so matrices are properly computed
  bodyPivot.add(pelvisBone);
  bodyPivot.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(orderedBones);

  const furMat = createPlushFurMaterial(initialConfig.furColor);
  const outlineMat = createSoftOutlineMaterial(initialConfig.furColor);
  const { inner: haloMat1, outer: haloMat2 } = createFeatheredHaloMaterials();

  const fillMesh = new THREE.SkinnedMesh(cached.fillGeom, furMat);
  fillMesh.frustumCulled = false;
  fillMesh.renderOrder = p.outlineOnly ? 1 : 10;
  fillMesh.bind(skeleton);
  bodyPivot.add(fillMesh);

  let outlineMesh: THREE.SkinnedMesh | null = null;
  let haloMesh1: THREE.SkinnedMesh | null = null;
  let haloMesh2: THREE.SkinnedMesh | null = null;

  if (!p.outlineOnly) {
    outlineMesh = new THREE.SkinnedMesh(cached.outlineGeom, outlineMat);
    outlineMesh.frustumCulled = false;
    outlineMesh.renderOrder = 5;
    outlineMesh.bind(skeleton);
    bodyPivot.add(outlineMesh);

    if (cached.haloGeom1) {
      haloMesh1 = new THREE.SkinnedMesh(cached.haloGeom1, haloMat1);
      haloMesh1.frustumCulled = false;
      haloMesh1.renderOrder = 4;
      haloMesh1.bind(skeleton);
      bodyPivot.add(haloMesh1);
    }
    if (cached.haloGeom2) {
      haloMesh2 = new THREE.SkinnedMesh(cached.haloGeom2, haloMat2);
      haloMesh2.frustumCulled = false;
      haloMesh2.renderOrder = 3;
      haloMesh2.bind(skeleton);
      bodyPivot.add(haloMesh2);
    }
  }

  // Reusable scratch objects for zero-GC 60Hz tail bone updates
  const tmpSegDir = new THREE.Vector3();
  const tmpLocalDir = new THREE.Vector3();
  const tmpParentQuat = new THREE.Quaternion();
  const tmpInvQuat = new THREE.Quaternion();

  const updateTail = (points3D: Vec3[], radiusScale: number) => {
    void radiusScale;
    if (points3D.length < 3) return;
    tmpParentQuat.copy(pelvisBone.quaternion);
    const limit = Math.min(TAIL_SEG_COUNT, points3D.length - 1);
    for (let i = 0; i < limit; i++) {
      const a = points3D[i];
      const b = points3D[i + 1];
      tmpSegDir.set(b.x - a.x, b.y - a.y, b.z - a.z);
      if (tmpSegDir.lengthSq() < 1e-6) continue;
      tmpSegDir.normalize();
      tmpInvQuat.copy(tmpParentQuat).invert();
      tmpLocalDir.copy(tmpSegDir).applyQuaternion(tmpInvQuat).normalize();
      if (BIND_TAIL_DIR.dot(tmpLocalDir) < -0.999) {
        tailBones[i].quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
      } else {
        tailBones[i].quaternion.setFromUnitVectors(BIND_TAIL_DIR, tmpLocalDir);
      }
      tmpParentQuat.multiply(tailBones[i].quaternion);
    }
  };

  const setColors = (cfg: CatConfig) => {
    applyPlushFurColor(furMat, cfg.furColor);
    outlineMat.color.set(getStickerHex(cfg.furColor));
  };

  return {
    root,
    bodyPivot,
    skeleton,
    fillMesh,
    outlineGeom: cached.outlineGeom,
    haloGeom1: cached.haloGeom1,
    outlineMesh,
    haloMesh1,
    haloMesh2,
    furMat,
    outlineMat,
    haloMat1,
    haloMat2,
    pelvisBone,
    midSpineBone,
    chestBone,
    neckBone,
    headBone,
    earLBone,
    earRBone,
    legFL: fl.hip,
    kneeFL: fl.knee,
    pawFL: fl.paw,
    legFR: fr.hip,
    kneeFR: fr.knee,
    pawFR: fr.paw,
    legBL: bl.hip,
    kneeBL: bl.knee,
    pawBL: bl.paw,
    legBR: br.hip,
    kneeBR: br.knee,
    pawBR: br.paw,
    tailBones,
    surfaceZ: (x: number, y: number, zStart = 20, zMin = 0) =>
      findSurfaceZ(anatomy.sdf, x, y, zStart, zMin),
    setColors,
    updateTail,
    legUpperLen: UPPER_LEG_LEN,
    legLowerLen: LOWER_LEG_LEN,
    legBaseY: -3.0,
    legFrontZ: 0.0,
    headSeatedPos: { x: 0, y: 5.0, z: 1.0 },
    headQuadPos: { x: 0, y: 5.0, z: 1.0 },
    headCenterWorld: anatomy.headCenter.clone(),
    headRadiusX: anatomy.headRX,
    headRadiusY: anatomy.headRY,
    headRadiusZ: anatomy.headRZ,
  };
}
