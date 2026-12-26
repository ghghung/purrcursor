import type { CatConfig, CatPreset, Locale } from './types.js';

export const CAT_PRESETS: readonly CatPreset[] = [
  {
    id: 'midnight',
    furColor: '#111113',
    secondaryColor: '#252529',
    eyeColor: '#e9b53a',
    pattern: 'solid',
  },
  {
    id: 'tabby',
    furColor: '#df8838',
    secondaryColor: '#9e5019',
    accentColor: '#f7d8b4',
    eyeColor: '#7eb64a',
    pattern: 'tabby',
  },
  {
    id: 'tuxedo',
    furColor: '#141418',
    secondaryColor: '#f4f4f6',
    eyeColor: '#e6b843',
    pattern: 'tuxedo',
  },
  {
    id: 'calico',
    furColor: '#f4ede1',
    secondaryColor: '#de7c34',
    accentColor: '#201d1b',
    eyeColor: '#b58d3d',
    pattern: 'calico',
  },
  {
    id: 'siamese',
    furColor: '#ede2d1',
    secondaryColor: '#4c382b',
    eyeColor: '#56a8e8',
    pattern: 'siamese',
  },
  {
    id: 'snow',
    furColor: '#f7f7f9',
    secondaryColor: '#e1e4ea',
    eyeColor: '#5da9e9',
    pattern: 'solid',
  },
  {
    id: 'misty',
    furColor: '#737b88',
    secondaryColor: '#4e5561',
    eyeColor: '#59b88b',
    pattern: 'solid',
  },
] as const;

export function getPresetById(id: string): CatPreset {
  return CAT_PRESETS.find((preset) => preset.id === id) ?? CAT_PRESETS[0];
}

export function detectLocale(): Locale {
  if (typeof navigator !== 'undefined' && navigator.language) {
    return navigator.language.toLowerCase().startsWith('vi') ? 'vi' : 'en';
  }
  return 'en';
}

export function createDefaultConfig(overrides?: Partial<CatConfig>): CatConfig {
  const base = CAT_PRESETS[0];
  return {
    modelId: 'jiji',
    presetId: base.id,
    furColor: base.furColor,
    secondaryColor: base.secondaryColor,
    accentColor: base.accentColor,
    eyeColor: base.eyeColor,
    pattern: base.pattern,
    size: 1.0,
    speed: 1.0,
    showDot: true,
    cursorToy: 'yarn',
    clickToMove: false,
    hideOsCursor: false,
    soundEnabled: false,
    volume: 0.45,
    customSoundDataUrl: null,
    locale: detectLocale(),
    paused: false,
    powerSaveEnabled: true,
    ...overrides,
  };
}

export function applyPreset(config: CatConfig, presetId: string): CatConfig {
  const preset = getPresetById(presetId);
  return {
    ...config,
    presetId: preset.id,
    furColor: preset.furColor,
    secondaryColor: preset.secondaryColor,
    accentColor: preset.accentColor,
    eyeColor: preset.eyeColor,
    pattern: preset.pattern,
  };
}
