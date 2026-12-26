import * as THREE from 'three';

export function hexLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0.2;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getStickerHex(furColor: string): string {
  return hexLuminance(furColor) > 0.85 ? '#353944' : '#f2f2ee';
}

export function getHaloHex(furColor: string): string {
  return hexLuminance(furColor) > 0.85 ? '#484c55' : '#26262c';
}

export function applyPlushFurColor(mat: THREE.MeshStandardMaterial, furColor: string): void {
  mat.color.set(furColor);
  // Subtle velvety emissive bounce keeps Snow white fur bright & creamy instead of muddy gray
  mat.emissive.set(furColor).multiplyScalar(0.14);
}

export function createPlushFurMaterial(furColor: string): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(furColor),
    emissive: new THREE.Color(furColor).multiplyScalar(0.14),
    roughness: 0.96,
    metalness: 0.0,
  });
  return mat;
}

export function createSoftOutlineMaterial(furColor: string): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color: new THREE.Color(getStickerHex(furColor)),
    side: THREE.BackSide,
    // Must stay opaque (transparent: false) so renderOrder=5 draws BEFORE renderOrder=10 body fills!
    transparent: false,
    depthWrite: false,
    depthTest: false,
  });
}

export function createFeatheredHaloMaterials(): {
  inner: THREE.MeshBasicMaterial;
  outer: THREE.MeshBasicMaterial;
} {
  return {
    inner: new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x18181d),
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
      // depthTest: true masks out the halo everywhere behind the opaque body fill so it only glows outside!
      depthTest: true,
    }),
    outer: new THREE.MeshBasicMaterial({
      color: new THREE.Color(0x18181d),
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.035,
      depthWrite: false,
      depthTest: true,
    }),
  };
}
