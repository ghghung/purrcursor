import { describe, expect, it } from 'vitest';
import { applyPreset, CAT_PRESETS, createDefaultConfig } from '../presets.js';
import { CAT_MODELS, getCatModel, registerCatModel } from '../models/index.js';
import { I18N } from '../i18n.js';

describe('Presets and i18n', () => {
  it('defines 7 unique presets with valid hex colors', () => {
    expect(CAT_PRESETS).toHaveLength(7);
    const ids = new Set(CAT_PRESETS.map((p) => p.id));
    expect(ids.size).toBe(7);

    const hexRegex = /^#[0-9a-fA-F]{6}$/;
    for (const preset of CAT_PRESETS) {
      expect(preset.furColor).toMatch(hexRegex);
      expect(preset.secondaryColor).toMatch(hexRegex);
      expect(preset.eyeColor).toMatch(hexRegex);
      if (preset.accentColor) {
        expect(preset.accentColor).toMatch(hexRegex);
      }
    }
  });

  it('applies presets cleanly onto config', () => {
    const cfg = createDefaultConfig();
    expect(cfg.clickToMove).toBe(false);
    expect(I18N.en.clickToMove).toBeTruthy();
    expect(I18N.vi.clickToMove).toBeTruthy();
    const calico = applyPreset(cfg, 'calico');
    expect(calico.presetId).toBe('calico');
    expect(calico.pattern).toBe('calico');
    expect(calico.furColor).toBe('#f4ede1');
    expect(calico.accentColor).toBe('#201d1b');
  });

  it('has full key parity between English and Vietnamese translations', () => {
    const enKeys = Object.keys(I18N.en).sort();
    const viKeys = Object.keys(I18N.vi).sort();
    expect(viKeys).toEqual(enKeys);

    expect(Object.keys(I18N.vi.models).sort()).toEqual(Object.keys(I18N.en.models).sort());
    expect(Object.keys(I18N.vi.toys).sort()).toEqual(Object.keys(I18N.en.toys).sort());
    expect(Object.keys(I18N.vi.presets).sort()).toEqual(Object.keys(I18N.en.presets).sort());
    expect(Object.keys(I18N.vi.states).sort()).toEqual(Object.keys(I18N.en.states).sort());
    expect(Object.keys(I18N.vi.patterns).sort()).toEqual(Object.keys(I18N.en.patterns).sort());

    for (const preset of CAT_PRESETS) {
      expect(I18N.en.presets[preset.id]).toBeTruthy();
      expect(I18N.vi.presets[preset.id]).toBeTruthy();
    }
  });

  it('registers the 5 built-in cat models with EN/VI labels and allows registering custom models', () => {
    const ids = CAT_MODELS.map((m) => m.id);
    for (const id of ['jiji', 'doodle', 'sketch', 'classic', 'starry']) {
      expect(ids).toContain(id);
      expect(I18N.en.models[id]).toBeTruthy();
      expect(I18N.vi.models[id]).toBeTruthy();
    }
    expect(getCatModel('unknown-fallback').id).toBe('jiji');

    registerCatModel({
      id: 'custom-test',
      createRig: () => {
        throw new Error('stub');
      },
    });
    expect(getCatModel('custom-test').id).toBe('custom-test');
  });
});
