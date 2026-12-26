import './settings.css';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import {
  applyPreset,
  CAT_MODELS,
  CAT_PRESETS,
  CatController,
  createDefaultConfig,
  getTranslations,
  type CatConfig,
  type CoatPattern,
  type CursorToy,
} from '@purrcursor/cat-engine';

interface PlatformInfo {
  os: string;
  isWayland: boolean;
  accessibilityTrusted: boolean;
}

const el = {
  previewCanvas: document.getElementById('preview-canvas') as HTMLCanvasElement,
  lblStatus: document.getElementById('lbl-status') as HTMLElement,
  btnLang: document.getElementById('btn-lang') as HTMLButtonElement,
  bannerWayland: document.getElementById('banner-wayland') as HTMLElement,
  lblWaylandTitle: document.getElementById('lbl-wayland-title') as HTMLElement,
  lblWaylandHint: document.getElementById('lbl-wayland-hint') as HTMLElement,
  bannerAx: document.getElementById('banner-ax') as HTMLElement,
  lblAxTitle: document.getElementById('lbl-ax-title') as HTMLElement,
  lblAxHint: document.getElementById('lbl-ax-hint') as HTMLElement,
  btnOpenAx: document.getElementById('btn-open-ax') as HTMLButtonElement,
  lblPreviewHint: document.getElementById('lbl-preview-hint') as HTMLElement,
  lblModels: document.getElementById('lbl-models') as HTMLElement,
  modelGrid: document.getElementById('model-grid') as HTMLElement,
  lblPresets: document.getElementById('lbl-presets') as HTMLElement,
  presetGrid: document.getElementById('preset-grid') as HTMLElement,
  lblCustomColors: document.getElementById('lbl-custom-colors') as HTMLElement,
  lblFur: document.getElementById('lbl-fur') as HTMLElement,
  lblEye: document.getElementById('lbl-eye') as HTMLElement,
  lblSecondary: document.getElementById('lbl-secondary') as HTMLElement,
  lblPattern: document.getElementById('lbl-pattern') as HTMLElement,
  inputFur: document.getElementById('input-fur') as HTMLInputElement,
  inputEye: document.getElementById('input-eye') as HTMLInputElement,
  inputSecondary: document.getElementById('input-secondary') as HTMLInputElement,
  inputPattern: document.getElementById('input-pattern') as HTMLSelectElement,
  lblSize: document.getElementById('lbl-size') as HTMLElement,
  outSize: document.getElementById('out-size') as HTMLOutputElement,
  inputSize: document.getElementById('input-size') as HTMLInputElement,
  lblSpeed: document.getElementById('lbl-speed') as HTMLElement,
  outSpeed: document.getElementById('out-speed') as HTMLOutputElement,
  inputSpeed: document.getElementById('input-speed') as HTMLInputElement,
  lblCursor: document.getElementById('lbl-cursor') as HTMLElement,
  toyGrid: document.getElementById('toy-grid') as HTMLElement,
  lblShowDot: document.getElementById('lbl-show-dot') as HTMLElement,
  lblClickToMove: document.getElementById('lbl-click-to-move') as HTMLElement,
  lblHideCursor: document.getElementById('lbl-hide-cursor') as HTMLElement,
  lblPowerSave: document.getElementById('lbl-power-save') as HTMLElement,
  lblHotkey: document.getElementById('lbl-hotkey') as HTMLElement,
  hotkeyKbd: document.getElementById('hotkey-kbd') as HTMLElement,
  inputDot: document.getElementById('input-dot') as HTMLInputElement,
  inputClickToMove: document.getElementById('input-click-to-move') as HTMLInputElement,
  inputHideCursor: document.getElementById('input-hide-cursor') as HTMLInputElement,
  inputPowerSave: document.getElementById('input-power-save') as HTMLInputElement,
  lblSound: document.getElementById('lbl-sound') as HTMLElement,
  lblSoundEnabled: document.getElementById('lbl-sound-enabled') as HTMLElement,
  lblVolume: document.getElementById('lbl-volume') as HTMLElement,
  outVolume: document.getElementById('out-volume') as HTMLOutputElement,
  inputSound: document.getElementById('input-sound') as HTMLInputElement,
  inputVolume: document.getElementById('input-volume') as HTMLInputElement,
  lblUploadSound: document.getElementById('lbl-upload-sound') as HTMLElement,
  inputSoundFile: document.getElementById('input-sound-file') as HTMLInputElement,
  btnResetSound: document.getElementById('btn-reset-sound') as HTMLButtonElement,
  customSoundNote: document.getElementById('custom-sound-note') as HTMLElement,
  btnPause: document.getElementById('btn-pause') as HTMLButtonElement,
};

let config: CatConfig = createDefaultConfig();
let platform: PlatformInfo = { os: 'macos', isWayland: false, accessibilityTrusted: true };

const preview = new CatController(el.previewCanvas, {
  ...config,
  paused: false,
  showDot: true,
});

function renderModels(): void {
  const t = getTranslations(config.locale);
  el.modelGrid.innerHTML = '';
  for (const model of CAT_MODELS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `model-btn${config.modelId === model.id ? ' active' : ''}`;
    btn.textContent = t.models[model.id] ?? model.id;
    btn.addEventListener('click', () => {
      void pushConfig({ modelId: model.id });
    });
    el.modelGrid.appendChild(btn);
  }
}

const CURSOR_TOYS: readonly CursorToy[] = ['yarn', 'laser', 'bell', 'tennis', 'dot'];

function renderToys(): void {
  const t = getTranslations(config.locale);
  el.toyGrid.innerHTML = '';
  for (const toy of CURSOR_TOYS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `toy-btn${config.cursorToy === toy ? ' active' : ''}`;
    btn.textContent = t.toys[toy] ?? toy;
    btn.addEventListener('click', () => {
      void pushConfig({ cursorToy: toy, showDot: true });
    });
    el.toyGrid.appendChild(btn);
  }
}

function renderPresets(): void {
  const t = getTranslations(config.locale);
  el.presetGrid.innerHTML = '';
  for (const preset of CAT_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `preset-btn${config.presetId === preset.id ? ' active' : ''}`;
    btn.innerHTML = `
      <span class="swatch" style="background:${preset.furColor}">
        <span class="swatch-dot" style="background:${preset.eyeColor}"></span>
      </span>
      <span>${t.presets[preset.id]}</span>
    `;
    btn.addEventListener('click', () => {
      void pushConfig(applyPreset(config, preset.id));
    });
    el.presetGrid.appendChild(btn);
  }
}

function renderUI(): void {
  const t = getTranslations(config.locale);
  el.lblStatus.textContent = config.paused ? t.pausedBadge : t.activeBadge;
  el.btnLang.textContent = config.locale === 'en' ? 'VI' : 'EN';
  el.lblPreviewHint.textContent = t.previewHint;

  el.bannerWayland.hidden = !platform.isWayland;
  el.lblWaylandTitle.textContent = t.waylandTitle;
  el.lblWaylandHint.textContent = t.waylandHint;

  const showAx = platform.os === 'macos' && !platform.accessibilityTrusted;
  el.bannerAx.hidden = !showAx;
  el.lblAxTitle.textContent = `${t.accessibilityTitle}: ${t.accessibilityMissing}`;
  el.lblAxHint.textContent = t.accessibilityHint;
  el.btnOpenAx.textContent = t.accessibilityOpenBtn;

  el.lblModels.textContent = t.modelTitle;
  el.lblPresets.textContent = t.presetsTitle;
  el.lblCustomColors.textContent = t.customColorsTitle;
  el.lblFur.textContent = t.furColor;
  el.lblEye.textContent = t.eyeColor;
  el.lblSecondary.textContent = t.secondaryColor;
  el.lblPattern.textContent = t.pattern;
  el.lblSize.textContent = t.size;
  el.lblSpeed.textContent = t.speed;
  el.lblCursor.textContent = t.cursorTitle;
  el.lblShowDot.textContent = t.showDot;
  el.lblClickToMove.textContent = t.clickToMove;
  el.lblHideCursor.textContent = t.hideOsCursor;
  el.lblPowerSave.textContent = t.powerSave;
  el.lblHotkey.textContent = t.hotkeyLabel;
  el.hotkeyKbd.textContent = platform.os === 'macos' ? '⌘⇧C' : 'Ctrl+Shift+C';
  el.lblSound.textContent = t.soundTitle;
  el.lblSoundEnabled.textContent = t.soundEnabled;
  el.lblVolume.textContent = t.volume;
  el.lblUploadSound.textContent = t.uploadSound;
  el.btnResetSound.textContent = t.resetSound;
  el.customSoundNote.textContent = t.customSoundActive;
  el.btnPause.textContent = config.paused ? t.resume : t.pause;

  for (const opt of Array.from(el.inputPattern.options)) {
    opt.textContent = t.patterns[opt.value] ?? opt.value;
  }

  el.inputFur.value = config.furColor;
  el.inputEye.value = config.eyeColor;
  el.inputSecondary.value = config.secondaryColor;
  el.inputPattern.value = config.pattern;
  el.inputSize.value = String(config.size);
  el.outSize.textContent = `${Math.round(config.size * 100)}%`;
  el.inputSpeed.value = String(config.speed);
  el.outSpeed.textContent = `${Math.round(config.speed * 100)}%`;
  el.inputDot.checked = config.showDot;
  el.inputClickToMove.checked = Boolean(config.clickToMove);
  el.inputHideCursor.checked = config.hideOsCursor;
  el.inputPowerSave.checked = config.powerSaveEnabled;
  el.inputSound.checked = config.soundEnabled;
  el.inputVolume.value = String(config.volume);
  el.outVolume.textContent = `${Math.round(config.volume * 100)}%`;

  const hasCustom = Boolean(config.customSoundDataUrl);
  el.btnResetSound.hidden = !hasCustom;
  el.customSoundNote.hidden = !hasCustom;

  preview.updateConfig({
    ...config,
    paused: false,
    size: Math.min(1.5, Math.max(0.75, config.size)),
  });

  renderModels();
  renderToys();
  renderPresets();
}

async function pushConfig(partial: Partial<CatConfig>): Promise<void> {
  config = { ...config, ...partial };
  renderUI();
  try {
    await invoke('save_config', { config });
  } catch (err) {
    console.error('Failed to save config:', err);
  }
}

async function boot(): Promise<void> {
  try {
    const [loaded, info] = await Promise.all([
      invoke<CatConfig>('get_config'),
      invoke<PlatformInfo>('get_platform_info_cmd'),
    ]);
    config = loaded;
    platform = info;
  } catch (err) {
    console.error('Failed to load initial state:', err);
  }
  renderUI();

  await listen<CatConfig>('cat://config', ({ payload }) => {
    config = payload;
    renderUI();
  });

  await listen<boolean>('cat://pause', ({ payload }) => {
    config = { ...config, paused: payload };
    renderUI();
  });
}

// Interactive preview canvas
el.previewCanvas.addEventListener('pointermove', (e) => {
  const rect = el.previewCanvas.getBoundingClientRect();
  preview.setPointer(e.clientX - rect.left, e.clientY - rect.top);
});
el.previewCanvas.addEventListener('pointerdown', (e) => {
  const rect = el.previewCanvas.getBoundingClientRect();
  if (e.button === 0) preview.onLeftClick(e.clientX - rect.left, e.clientY - rect.top);
});
el.previewCanvas.addEventListener('contextmenu', (e) => {
  e.preventDefault();
  const rect = el.previewCanvas.getBoundingClientRect();
  preview.onRightClick(e.clientX - rect.left, e.clientY - rect.top);
});

// UI controls
el.btnLang.addEventListener('click', () => {
  void pushConfig({ locale: config.locale === 'en' ? 'vi' : 'en' });
});
el.btnOpenAx.addEventListener('click', () => {
  void invoke('open_accessibility_settings');
});
el.inputFur.addEventListener('input', () => {
  void pushConfig({ presetId: 'custom', furColor: el.inputFur.value });
});
el.inputEye.addEventListener('input', () => {
  void pushConfig({ presetId: 'custom', eyeColor: el.inputEye.value });
});
el.inputSecondary.addEventListener('input', () => {
  void pushConfig({ presetId: 'custom', secondaryColor: el.inputSecondary.value });
});
el.inputPattern.addEventListener('change', () => {
  void pushConfig({ presetId: 'custom', pattern: el.inputPattern.value as CoatPattern });
});
el.inputSize.addEventListener('input', () => {
  void pushConfig({ size: parseFloat(el.inputSize.value) });
});
el.inputSpeed.addEventListener('input', () => {
  void pushConfig({ speed: parseFloat(el.inputSpeed.value) });
});
el.inputDot.addEventListener('change', () => {
  void pushConfig({ showDot: el.inputDot.checked });
});
el.inputClickToMove.addEventListener('change', () => {
  void pushConfig({ clickToMove: el.inputClickToMove.checked });
});
el.inputHideCursor.addEventListener('change', () => {
  void pushConfig({ hideOsCursor: el.inputHideCursor.checked });
});
el.inputPowerSave.addEventListener('change', () => {
  void pushConfig({ powerSaveEnabled: el.inputPowerSave.checked });
});
el.inputSound.addEventListener('change', () => {
  void pushConfig({ soundEnabled: el.inputSound.checked });
});
el.inputVolume.addEventListener('input', () => {
  void pushConfig({ volume: parseFloat(el.inputVolume.value) });
});
el.inputSoundFile.addEventListener('change', async () => {
  const file = el.inputSoundFile.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const dataUrl = typeof reader.result === 'string' ? reader.result : null;
    if (dataUrl) {
      void pushConfig({ customSoundDataUrl: dataUrl, soundEnabled: true });
      preview.triggerAction('meow');
    }
  };
  reader.readAsDataURL(file);
});
el.btnResetSound.addEventListener('click', () => {
  preview.clearCustomSound();
  void pushConfig({ customSoundDataUrl: null });
});
el.btnPause.addEventListener('click', () => {
  void invoke('toggle_pause');
});

void boot();
