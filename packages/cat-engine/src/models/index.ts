import { classicModel } from './classic.js';
import { doodleModel } from './doodle.js';
import { jijiModel } from './jiji.js';
import { sketchModel } from './sketch.js';
import { starryModel } from './starry.js';
import type { CatModelDefinition } from './types.js';

export type { CatModelDefinition, CatRig3D } from './types.js';

const registry: CatModelDefinition[] = [
  jijiModel,
  doodleModel,
  sketchModel,
  classicModel,
  starryModel,
];

export const CAT_MODELS: readonly CatModelDefinition[] = registry;

export function getCatModel(id: string): CatModelDefinition {
  return registry.find((m) => m.id === id) ?? registry[0];
}

/**
 * Register a custom 3D cat model at runtime so new sculpted models can be plugged in easily.
 */
export function registerCatModel(model: CatModelDefinition): void {
  const idx = registry.findIndex((m) => m.id === model.id);
  if (idx >= 0) {
    registry[idx] = model;
  } else {
    registry.push(model);
  }
}
