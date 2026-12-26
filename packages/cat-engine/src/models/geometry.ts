import * as THREE from 'three';
import type { CursorToy } from '../types.js';

export interface BodyProfilePoint {
  radius: number;
  y: number;
}

/**
 * Builds a smooth continuous sculpted 3D torso via LatheGeometry (no glued spheres!),
 * with gentle anatomical depth scaling so it reads warmly from every 360° angle.
 */
export function createSculptedBodyGeometry(
  profile: BodyProfilePoint[],
  depthScaleZ = 0.92,
  radialSegments = 36
): THREE.BufferGeometry {
  const controlPts = profile.map((p) => new THREE.Vector2(Math.max(0.01, p.radius), p.y));
  const curve = new THREE.SplineCurve(controlPts);
  const smoothPts = curve.getPoints(40).map((p, i, arr) => {
    const isPole = i === 0 || i === arr.length - 1;
    return new THREE.Vector2(isPole ? 0.01 : Math.max(0.01, p.x), p.y);
  });
  const geom = new THREE.LatheGeometry(smoothPts, radialSegments);
  geom.scale(1, 1, depthScaleZ);
  geom.computeVertexNormals();
  return geom;
}

function smoothProfileRadii(pts: THREE.Vector2[], passes = 2): THREE.Vector2[] {
  let current = pts.map((p) => p.clone());
  for (let pass = 0; pass < passes; pass++) {
    const next = current.map((p) => p.clone());
    for (let i = 2; i < current.length - 2; i++) {
      next[i].x = Math.max(0.01, 0.25 * current[i - 1].x + 0.5 * current[i].x + 0.25 * current[i + 1].x);
    }
    current = next;
  }
  return current;
}

/**
 * Builds a smooth continuous horizontal 3D quadruped torso oriented along the Z axis
 * (pelvis at -Z, chest/shoulders at +Z), uniformly arc-length sampled and binomially smoothed
 * so the back, rump, chest, and belly shade seamlessly with zero concentric rings!
 */
export function createHorizontalTorsoGeometry(
  profile: Array<{ radius: number; z: number }>,
  heightScaleY = 0.94,
  widthScaleX = 0.88,
  radialSegments = 40
): THREE.BufferGeometry {
  const controlPts = profile.map((p) => new THREE.Vector2(Math.max(0.01, p.radius), p.z));
  const curve = new THREE.SplineCurve(controlPts);
  const rawPts = curve.getSpacedPoints(56).map((p, i, arr) => {
    const isPole = i === 0 || i === arr.length - 1;
    return new THREE.Vector2(isPole ? 0.01 : Math.max(0.01, p.x), p.y);
  });
  const smoothPts = smoothProfileRadii(rawPts, 2);
  const geom = new THREE.LatheGeometry(smoothPts, Math.max(40, radialSegments));
  // Rotate Lathe Y axis -> +Z (forward chest), then shape width/height
  geom.rotateX(Math.PI / 2);
  geom.scale(widthScaleX, heightScaleY, 1);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a smooth sculpted feline head with subtle wider cheeks and soft rounded muzzle
 * (significantly more expressive and organic than a raw sphere).
 */
export function createSculptedHeadGeometry(
  radius = 12,
  widthScale = 1.16,
  heightScale = 0.96,
  depthScale = 1.0
): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(radius, 36, 28);
  const pos = geom.attributes.position as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ny = y / radius; // -1 bottom, +1 top
    const nz = z / radius; // +1 front face

    // Subtle plump lower cheeks (kitten chubbiness!)
    const cheek = Math.max(0, 1 - Math.abs(ny + 0.22) * 1.8) * 0.14;
    x *= widthScale * (1 + cheek);

    // Gentle soft forehead flattening & rounded chin
    y *= heightScale;
    if (ny > 0.35) {
      y -= (ny - 0.35) * radius * 0.14;
    }

    // Slight forward muzzle puff on the lower front hemisphere
    const muzzle = nz > 0.2 ? Math.max(0, 1 - Math.abs(ny + 0.28) * 2.2) * (nz - 0.2) * 2.2 : 0;
    z = z * depthScale + muzzle;

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a smooth organic 3D pointed curved ear mesh with rounded tip and wide base
 * that blends naturally into the head mesh.
 */
export function createSculptedEarGeometry(
  height = 17,
  baseWidth = 10.5,
  depth = 5.4,
  curveBack = 1.2
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = baseWidth * 0.5;
  shape.moveTo(-hw, 0);
  shape.bezierCurveTo(-hw * 0.94, height * 0.45, -hw * 0.42, height * 0.96, 0, height * 1.0);
  shape.bezierCurveTo(hw * 0.42, height * 0.96, hw * 0.94, height * 0.45, hw, 0);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: depth * 0.45,
    bevelEnabled: true,
    bevelThickness: depth * 0.35,
    bevelSize: baseWidth * 0.08,
    bevelSegments: 10,
    curveSegments: 28,
  });

  // Center depth around z=0 and gently curve ear tip backward
  geom.translate(0, 0, -(depth * 0.45) * 0.5);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = Math.max(0, Math.min(1, y / height));
    const taper = 1 - t * 0.55;
    pos.setZ(i, z * taper - t * t * curveBack);
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a smooth tapered 3D leg with a rounded kitten paw at the bottom (pivot at hip y=0).
 */
export function createTaperedLimbGeometry(
  length = 16,
  topR = 4.2,
  pawR = 3.8
): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -length - pawR * 0.65),
    new THREE.Vector2(pawR * 0.72, -length - pawR * 0.5),
    new THREE.Vector2(pawR * 1.06, -length - pawR * 0.08),
    new THREE.Vector2(pawR * 0.92, -length + pawR * 0.45),
    new THREE.Vector2(topR * 0.86, -length * 0.48),
    new THREE.Vector2(topR, -topR * 0.2),
    new THREE.Vector2(topR * 0.75, topR * 0.48),
    new THREE.Vector2(0.01, topR * 0.65),
  ];
  const curve = new THREE.SplineCurve(profile);
  const smoothPts = curve.getPoints(32).map((p, i, arr) => {
    const isPole = i === 0 || i === arr.length - 1;
    return new THREE.Vector2(isPole ? 0.01 : Math.max(0.01, p.x), p.y);
  });
  const geom = new THREE.LatheGeometry(smoothPts, 28);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the upper segment of a 2-bone articulated feline leg (pivot at hip/shoulder y=0)
 * with overlapping spherical joint caps at both hip and knee so bends up to 115° stay seamless.
 */
export function createUpperLimbGeometry(
  length = 5.6,
  topR = 4.0,
  kneeR = 3.2
): THREE.BufferGeometry {
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -length - kneeR * 0.76),
    new THREE.Vector2(kneeR * 0.78, -length - kneeR * 0.48),
    new THREE.Vector2(kneeR * 1.0, -length),
    new THREE.Vector2(kneeR * 0.96, -length * 0.55),
    new THREE.Vector2(topR * 0.94, -length * 0.16),
    new THREE.Vector2(topR * 0.88, 0),
    new THREE.Vector2(topR * 0.62, topR * 0.18),
    new THREE.Vector2(0.01, topR * 0.26),
  ];
  const curve = new THREE.SplineCurve(profile);
  const rawPts = curve.getPoints(24).map((p, i, arr) => {
    const isPole = i === 0 || i === arr.length - 1;
    return new THREE.Vector2(isPole ? 0.01 : Math.max(0.01, p.x), p.y);
  });
  const smoothPts = smoothProfileRadii(rawPts, 2);
  const geom = new THREE.LatheGeometry(smoothPts, 24);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds the lower shin segment of a 3-segment articulated feline leg (pivot at knee/elbow y=0)
 * tapering smoothly to a compact rounded ankle joint cap at y=-length.
 */
export function createLowerLimbGeometry(
  length = 4.9,
  kneeR = 3.0,
  ankleR = 2.15
): THREE.BufferGeometry {
  const midR = kneeR * 0.56 + ankleR * 0.44;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -length - ankleR * 0.72),
    new THREE.Vector2(ankleR * 0.72, -length - ankleR * 0.48),
    new THREE.Vector2(ankleR * 0.96, -length),
    new THREE.Vector2(midR, -length * 0.48),
    new THREE.Vector2(kneeR * 0.96, -kneeR * 0.12),
    new THREE.Vector2(kneeR * 0.92, kneeR * 0.36),
    new THREE.Vector2(kneeR * 0.64, kneeR * 0.62),
    new THREE.Vector2(0.01, kneeR * 0.74),
  ];
  const curve = new THREE.SplineCurve(profile);
  const rawPts = curve.getPoints(22).map((p, i, arr) => {
    const isPole = i === 0 || i === arr.length - 1;
    const clampedR = isPole ? 0.01 : Math.min(kneeR * 0.98, Math.max(0.01, p.x));
    return new THREE.Vector2(clampedR, p.y);
  });
  const smoothPts = smoothProfileRadii(rawPts, 2);
  const geom = new THREE.LatheGeometry(smoothPts, 22);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a cute, plush, rounded feline paw droplet (pivot at ankle y=0, extending to -pawLen)
 * with an overlapping spherical ankle cap so flexing between straight-in-air and gentle-on-floor
 * stays seamless with zero gaps or seams.
 */
export function createPawGeometry(ankleR = 2.15, pawLen = 2.2): THREE.BufferGeometry {
  const tipR = ankleR * 0.98;
  const profile: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -pawLen - tipR * 0.55),
    new THREE.Vector2(tipR * 0.74, -pawLen - tipR * 0.36),
    new THREE.Vector2(tipR * 1.0, -pawLen * 0.68),
    new THREE.Vector2(ankleR * 0.96, -pawLen * 0.18),
    new THREE.Vector2(ankleR * 0.94, 0),
    new THREE.Vector2(ankleR * 0.72, ankleR * 0.58),
    new THREE.Vector2(0.01, ankleR * 0.82),
  ];
  const curve = new THREE.SplineCurve(profile);
  const rawPts = curve.getPoints(20).map((p, i, arr) => {
    const isPole = i === 0 || i === arr.length - 1;
    return new THREE.Vector2(isPole ? 0.01 : Math.max(0.01, p.x), p.y);
  });
  const smoothPts = smoothProfileRadii(rawPts, 2);
  const geom = new THREE.LatheGeometry(smoothPts, 20);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Builds a watertight smooth-normal BackSide inverted-hull outline geometry!
 * Averages vertex normals across coincident positions so ears, paws, and bevel seams
 * extrude smoothly with zero jagged splits or hard spikes.
 */
export function createInvertedHullGeometry(
  source: THREE.BufferGeometry,
  thickness: number
): THREE.BufferGeometry {
  const geom = source.clone();
  geom.computeVertexNormals();
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const norm = geom.attributes.normal as THREE.BufferAttribute;

  const avgNormals = new Map<string, THREE.Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 100)},${Math.round(pos.getY(i) * 100)},${Math.round(pos.getZ(i) * 100)}`;
    let acc = avgNormals.get(key);
    if (!acc) {
      acc = new THREE.Vector3();
      avgNormals.set(key, acc);
    }
    acc.x += norm.getX(i);
    acc.y += norm.getY(i);
    acc.z += norm.getZ(i);
  }
  for (const acc of avgNormals.values()) {
    if (acc.lengthSq() > 1e-8) acc.normalize();
  }

  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 100)},${Math.round(pos.getY(i) * 100)},${Math.round(pos.getZ(i) * 100)}`;
    const sn = avgNormals.get(key)!;
    pos.setXYZ(
      i,
      pos.getX(i) + sn.x * thickness,
      pos.getY(i) + sn.y * thickness,
      pos.getZ(i) + sn.z * thickness
    );
  }
  pos.needsUpdate = true;
  return geom;
}

/**
 * Helper to create a mesh paired with its smooth BackSide outline (sticker or ink contour)
 * and a 2-tier feathered soft ambient halo.
 * ALL halos/outlines draw FIRST (renderOrder=3/4/5, depthTest=false, depthWrite=false),
 * then ALL solid fills draw AFTER (renderOrder=10, depthTest=true, depthWrite=true).
 */
export function createOutlinedMesh(
  geometry: THREE.BufferGeometry,
  fillMaterial: THREE.Material,
  outlineThickness: number,
  outlineMaterial: THREE.Material,
  outerHaloMaterial?: THREE.Material,
  haloExtra = 0.75,
  outerHaloMaterial2?: THREE.Material
): THREE.Group {
  const group = new THREE.Group();
  const fill = new THREE.Mesh(geometry, fillMaterial);
  fill.renderOrder = 10;
  group.add(fill);

  if (outlineThickness > 0) {
    const outGeom = createInvertedHullGeometry(geometry, outlineThickness);
    const outMesh = new THREE.Mesh(outGeom, outlineMaterial);
    outMesh.renderOrder = 5;
    group.add(outMesh);
  }
  if (outerHaloMaterial && haloExtra > 0) {
    const haloGeom = createInvertedHullGeometry(geometry, outlineThickness + haloExtra);
    const haloMesh = new THREE.Mesh(haloGeom, outerHaloMaterial);
    haloMesh.renderOrder = 4;
    group.add(haloMesh);

    if (outerHaloMaterial2) {
      const haloGeom2 = createInvertedHullGeometry(geometry, outlineThickness + haloExtra + 0.85);
      const haloMesh2 = new THREE.Mesh(haloGeom2, outerHaloMaterial2);
      haloMesh2.renderOrder = 3;
      group.add(haloMesh2);
    }
  }
  return group;
}

/**
 * Generates a tapered TubeGeometry along a 3D CatmullRomCurve3 from physics tail points.
 */
export function buildTailTubeGeometry(
  points: Array<{ x: number; y: number; z: number }>,
  baseRadius: number,
  tipRadius: number,
  tubularSegments = 36,
  radialSegments = 16
): THREE.BufferGeometry {
  const segT = Math.max(36, tubularSegments);
  const segR = Math.max(16, radialSegments);
  const vecs = points.map((p) => new THREE.Vector3(p.x, p.y, p.z));
  const curve = new THREE.CatmullRomCurve3(vecs);
  const geom = new THREE.TubeGeometry(curve, segT, 1, segR, false);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  const v = new THREE.Vector3();

  for (let i = 0; i <= segT; i++) {
    const t = i / segT;
    curve.getPointAt(t, center);
    // Smooth hemispherical rounded dome over the final 16% of the tail tip!
    let r = baseRadius + (tipRadius - baseRadius) * t;
    if (t > 0.84) {
      const u = (t - 0.84) / 0.16;
      r = Math.max(0.08, tipRadius * Math.sqrt(Math.max(0, 1 - u * u)));
    }
    for (let j = 0; j <= segR; j++) {
      const idx = i * (segR + 1) + j;
      v.fromBufferAttribute(pos, idx).sub(center).multiplyScalar(r).add(center);
      pos.setXYZ(idx, v.x, v.y, v.z);
    }
  }
  pos.needsUpdate = true;
  geom.computeVertexNormals();
  return geom;
}

/**
 * Creates a smooth 3D curved whisker line tube.
 */
export function createWhiskerGeometry(side: number, index: number): THREE.BufferGeometry {
  const dy = (index - 1) * 2.2;
  const pts = [
    new THREE.Vector3(side * 9.5, -1.5 + dy * 0.5, 8.8),
    new THREE.Vector3(side * 16.5, -1.2 + dy * 0.85, 7.6),
    new THREE.Vector3(side * 23.0, -0.5 + dy * 1.45, 5.2),
  ];
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 8, 0.42, 6, false);
}

/**
 * Creates crisp high-resolution textures for customizable cursor toys (yarn ball, laser, bell, tennis, dot).
 */
export function createToyTexture(toy: CursorToy): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  const cx = 48;
  const cy = 48;

  if (toy === 'yarn') {
    // Cozy loose yarn tail peeking out bottom-left
    ctx.strokeStyle = '#d9534f';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(28, 66);
    ctx.bezierCurveTo(14, 72, 18, 86, 8, 84);
    ctx.stroke();

    // Base soft coral-red wool ball
    const grad = ctx.createRadialGradient(38, 36, 6, cx, cy, 32);
    grad.addColorStop(0, '#ff8f80');
    grad.addColorStop(0.65, '#e85d56');
    grad.addColorStop(1, '#b63936');
    ctx.beginPath();
    ctx.arc(cx, cy, 31, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // White sticker border for crisp contrast on every wallpaper
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();

    // Crisscrossed wool strands clipped inside the ball
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 29, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255, 224, 214, 0.65)';
    ctx.lineWidth = 3.2;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.arc(cx - 12 + i * 7, cy + 8, 28, -1.2, 1.3);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(130, 26, 26, 0.45)';
    ctx.lineWidth = 2.6;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.arc(cx + 10, cy - 10 + i * 9, 28, 1.6, 3.8);
      ctx.stroke();
    }
    ctx.restore();
  } else if (toy === 'laser') {
    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 38);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.22, '#ff2e2e');
    grad.addColorStop(0.55, 'rgba(255, 42, 42, 0.45)');
    grad.addColorStop(1, 'rgba(255, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 96, 96);
  } else if (toy === 'bell') {
    const grad = ctx.createRadialGradient(38, 34, 6, cx, cy, 32);
    grad.addColorStop(0, '#fff2a6');
    grad.addColorStop(0.55, '#f0be3c');
    grad.addColorStop(1, '#b88318');
    ctx.beginPath();
    ctx.arc(cx, cy, 29, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    // Classic golden bell groove & hole
    ctx.strokeStyle = '#6c4907';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(24, 58);
    ctx.lineTo(72, 58);
    ctx.stroke();
    ctx.fillStyle = '#472f04';
    ctx.beginPath();
    ctx.arc(cx, 58, 6.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (toy === 'tennis') {
    const grad = ctx.createRadialGradient(38, 34, 6, cx, cy, 32);
    grad.addColorStop(0, '#e3ff7c');
    grad.addColorStop(0.65, '#b6dc35');
    grad.addColorStop(1, '#799c14');
    ctx.beginPath();
    ctx.arc(cx, cy, 29, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, 27, 0, Math.PI * 2);
    ctx.clip();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx - 32, cy, 26, -0.9, 0.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx + 32, cy, 26, Math.PI - 0.9, Math.PI + 0.9);
    ctx.stroke();
    ctx.restore();
  } else {
    // Classic high-contrast precision dot
    ctx.beginPath();
    ctx.arc(cx, cy, 24, 0, Math.PI * 2);
    ctx.fillStyle = '#0c0c0f';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a soft radial gradient shadow disc texture.
 */
export function createShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 58);
  grad.addColorStop(0, 'rgba(0,0,0,0.22)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.10)');
  grad.addColorStop(1, 'rgba(0,0,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a crisp 3D sprite texture for floating particles (z, Z, !, ♥, ♪).
 */
export function createTextSpriteTexture(text: string, fill: string, stroke: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 96;
  const ctx = c.getContext('2d')!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 58px -apple-system, BlinkMacSystemFont, system-ui, sans-serif';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 10;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, 48, 50);
  ctx.fillStyle = fill;
  ctx.fillText(text, 48, 50);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a crisp rounded dark-charcoal comic impact dash with white sticker outline.
 */
export function createImpactDashTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 48;
  const ctx = c.getContext('2d')!;
  ctx.lineCap = 'round';
  // Outer white sticker outline
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 24;
  ctx.beginPath();
  ctx.moveTo(22, 24);
  ctx.lineTo(74, 24);
  ctx.stroke();
  // Crisp rounded dark charcoal dash
  ctx.strokeStyle = '#3a3d45';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(22, 24);
  ctx.lineTo(74, 24);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a crisp white-rimmed soft impact shock ring.
 */
export function createImpactRingTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.beginPath();
  ctx.arc(64, 64, 42, 0, Math.PI * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 14;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(64, 64, 42, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(58, 61, 69, 0.72)';
  ctx.lineWidth = 5;
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates a crisp spiral dizzy eye texture for the Sketch model's roll animation.
 */
export function createSpiralEyeTexture(color: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  ctx.strokeStyle = color;
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let a = 0; a < Math.PI * 4.2; a += 0.2) {
    const r = 2 + a * 1.9;
    const x = 32 + Math.cos(a) * r;
    const y = 32 + Math.sin(a) * r;
    if (a === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Disposes all geometries & materials inside a Three.js Object3D tree cleanly.
 */
export function disposeObjectTree(root: THREE.Object3D): void {
  const geos = new Set<THREE.BufferGeometry>();
  const mats = new Set<THREE.Material>();
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      if (obj.geometry && !obj.geometry.userData?.sharedCached) geos.add(obj.geometry);
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) mats.add(m);
      } else if (obj.material) {
        mats.add(obj.material);
      }
    }
  });
  for (const g of geos) g.dispose();
  for (const m of mats) m.dispose();
}
