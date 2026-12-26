import './style.css';
import {
  applyPreset,
  CAT_MODELS,
  CAT_PRESETS,
  CatController,
  createDefaultConfig,
  getTranslations,
  type CatConfig,
  type CatState,
  type CoatPattern,
  type CursorToy,
  type ManualAction,
} from '@purrcursor/cat-engine';

const STORAGE_KEY = 'purrcursor_playground_config_v1';

function loadSavedConfig(): CatConfig {
  const defaults = createDefaultConfig({ soundEnabled: false });
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<CatConfig>;
    return { ...defaults, ...parsed, paused: false };
  } catch {
    return defaults;
  }
}

function saveConfig(config: CatConfig): void {
  try {
    const toStore: Partial<CatConfig> = { ...config };
    // Avoid exceeding localStorage quota with large audio files
    if (toStore.customSoundDataUrl && toStore.customSoundDataUrl.length > 200_000) {
      toStore.customSoundDataUrl = null;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
  } catch {
    // Ignore storage quota errors
  }
}

const el = {
  stage: document.getElementById('stage') as HTMLCanvasElement,
  panel: document.getElementById('panel') as HTMLElement,
  tagline: document.getElementById('tagline') as HTMLElement,
  stageHint: document.getElementById('stage-hint') as HTMLElement,
  statePill: document.getElementById('state-pill') as HTMLElement,
  fpsPill: document.getElementById('fps-pill') as HTMLElement,
  langBtn: document.getElementById('lang-btn') as HTMLButtonElement,
  togglePanelBtn: document.getElementById('toggle-panel-btn') as HTMLButtonElement,
  lblModels: document.getElementById('lbl-models') as HTMLElement,
  modelGrid: document.getElementById('model-grid') as HTMLElement,
  toyGrid: document.getElementById('toy-grid') as HTMLElement,
  presetGrid: document.getElementById('preset-grid') as HTMLElement,
  inputFur: document.getElementById('input-fur') as HTMLInputElement,
  inputEye: document.getElementById('input-eye') as HTMLInputElement,
  inputSecondary: document.getElementById('input-secondary') as HTMLInputElement,
  inputPattern: document.getElementById('input-pattern') as HTMLSelectElement,
  inputSize: document.getElementById('input-size') as HTMLInputElement,
  outSize: document.getElementById('out-size') as HTMLOutputElement,
  inputSpeed: document.getElementById('input-speed') as HTMLInputElement,
  outSpeed: document.getElementById('out-speed') as HTMLOutputElement,
  inputDot: document.getElementById('input-dot') as HTMLInputElement,
  inputClickToMove: document.getElementById('input-click-to-move') as HTMLInputElement,
  inputHideCursor: document.getElementById('input-hide-cursor') as HTMLInputElement,
  inputPowerSave: document.getElementById('input-power-save') as HTMLInputElement,
  inputSound: document.getElementById('input-sound') as HTMLInputElement,
  inputVolume: document.getElementById('input-volume') as HTMLInputElement,
  outVolume: document.getElementById('out-volume') as HTMLOutputElement,
  inputSoundFile: document.getElementById('input-sound-file') as HTMLInputElement,
  btnResetSound: document.getElementById('btn-reset-sound') as HTMLButtonElement,
  customSoundNote: document.getElementById('custom-sound-note') as HTMLElement,
  actionGrid: document.getElementById('action-grid') as HTMLElement,
  btnPause: document.getElementById('btn-pause') as HTMLButtonElement,
  lblPresets: document.getElementById('lbl-presets') as HTMLElement,
  lblCustomColors: document.getElementById('lbl-custom-colors') as HTMLElement,
  lblFur: document.getElementById('lbl-fur') as HTMLElement,
  lblEye: document.getElementById('lbl-eye') as HTMLElement,
  lblSecondary: document.getElementById('lbl-secondary') as HTMLElement,
  lblPattern: document.getElementById('lbl-pattern') as HTMLElement,
  lblSize: document.getElementById('lbl-size') as HTMLElement,
  lblSpeed: document.getElementById('lbl-speed') as HTMLElement,
  lblCursor: document.getElementById('lbl-cursor') as HTMLElement,
  lblShowDot: document.getElementById('lbl-show-dot') as HTMLElement,
  lblClickToMove: document.getElementById('lbl-click-to-move') as HTMLElement,
  lblHideCursor: document.getElementById('lbl-hide-cursor') as HTMLElement,
  lblPowerSave: document.getElementById('lbl-power-save') as HTMLElement,
  lblSound: document.getElementById('lbl-sound') as HTMLElement,
  lblSoundEnabled: document.getElementById('lbl-sound-enabled') as HTMLElement,
  lblVolume: document.getElementById('lbl-volume') as HTMLElement,
  lblUploadSound: document.getElementById('lbl-upload-sound') as HTMLElement,
  lblActions: document.getElementById('lbl-actions') as HTMLElement,
};

let config: CatConfig = loadSavedConfig();
let currentState: CatState = 'idle';
let panelCollapsed = false;

const controller = new CatController(el.stage, config, {
  onStateChange(next) {
    currentState = next;
    renderStatus();
  },
  onFpsUpdate(fps) {
    el.fpsPill.textContent = `${fps} FPS`;
  },
});

function renderStatus(): void {
  const t = getTranslations(config.locale);
  el.statePill.textContent = config.paused ? t.pausedBadge : t.states[currentState];
}

function renderModels(): void {
  const t = getTranslations(config.locale);
  el.modelGrid.innerHTML = '';
  for (const model of CAT_MODELS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `model-btn${config.modelId === model.id ? ' active' : ''}`;
    btn.textContent = t.models[model.id] ?? model.id;
    btn.addEventListener('click', () => {
      updateConfig({ modelId: model.id });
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
      updateConfig({ cursorToy: toy, showDot: true });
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
      updateConfig(applyPreset(config, preset.id));
    });
    el.presetGrid.appendChild(btn);
  }
}

function renderUI(): void {
  const t = getTranslations(config.locale);
  el.tagline.textContent = t.tagline;
  el.stageHint.textContent = t.previewHint;
  el.langBtn.textContent = config.locale === 'en' ? 'VI' : 'EN';
  el.togglePanelBtn.textContent = panelCollapsed ? t.controlsExpand : t.controlsCollapse;
  el.panel.classList.toggle('collapsed', panelCollapsed);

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
  el.lblHideCursor.textContent = t.hideBrowserCursor;
  el.lblPowerSave.textContent = t.powerSave;
  el.lblSound.textContent = t.soundTitle;
  el.lblSoundEnabled.textContent = t.soundEnabled;
  el.lblVolume.textContent = t.volume;
  el.lblUploadSound.textContent = t.uploadSound;
  el.btnResetSound.textContent = t.resetSound;
  el.customSoundNote.textContent = t.customSoundActive;
  el.lblActions.textContent = t.actionsTitle;
  el.btnPause.textContent = config.paused ? t.resume : t.pause;

  for (const option of Array.from(el.inputPattern.options)) {
    option.textContent = t.patterns[option.value] ?? option.value;
  }

  for (const chip of Array.from(el.actionGrid.querySelectorAll<HTMLButtonElement>('.chip'))) {
    const action = chip.dataset.action as CatState;
    chip.textContent = t.states[action] ?? action;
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

  document.documentElement.classList.toggle('hide-cursor', config.hideOsCursor && !config.paused);
  renderModels();
  renderToys();
  renderPresets();
  renderStatus();
}

function updateConfig(partial: Partial<CatConfig>): void {
  config = { ...config, ...partial };
  controller.updateConfig(config);
  saveConfig(config);
  renderUI();
}

// Pointer & click events on the whole viewport
window.addEventListener(
  'pointermove',
  (event) => {
    controller.setPointer(event.clientX, event.clientY);
  },
  { passive: true }
);

window.addEventListener('pointerdown', (event) => {
  const target = event.target;
  if (event.button === 0) {
    if (!(target instanceof Element) || !target.closest('button, input, select, label, a')) {
      controller.onLeftClick(event.clientX, event.clientY);
    }
  }
});

window.addEventListener('contextmenu', (event) => {
  const target = event.target;
  if (target instanceof Element && target.closest('input, select, textarea')) return;
  event.preventDefault();
  controller.onRightClick(event.clientX, event.clientY);
});

window.addEventListener(
  'wheel',
  (event) => {
    const target = event.target;
    if (target instanceof Element && target.closest('.panel')) return;
    controller.onScroll(event.deltaY);
  },
  { passive: true }
);

window.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
    event.preventDefault();
    updateConfig({ paused: !config.paused });
    return;
  }
  controller.onTyping();
});

// Controls bindings
el.langBtn.addEventListener('click', () => {
  updateConfig({ locale: config.locale === 'en' ? 'vi' : 'en' });
});

el.togglePanelBtn.addEventListener('click', () => {
  panelCollapsed = !panelCollapsed;
  renderUI();
});

el.inputFur.addEventListener('input', () => {
  updateConfig({ presetId: 'custom', furColor: el.inputFur.value });
});

el.inputEye.addEventListener('input', () => {
  updateConfig({ presetId: 'custom', eyeColor: el.inputEye.value });
});

el.inputSecondary.addEventListener('input', () => {
  updateConfig({ presetId: 'custom', secondaryColor: el.inputSecondary.value });
});

el.inputPattern.addEventListener('change', () => {
  updateConfig({ presetId: 'custom', pattern: el.inputPattern.value as CoatPattern });
});

el.inputSize.addEventListener('input', () => {
  updateConfig({ size: parseFloat(el.inputSize.value) });
});

el.inputSpeed.addEventListener('input', () => {
  updateConfig({ speed: parseFloat(el.inputSpeed.value) });
});

el.inputDot.addEventListener('change', () => {
  updateConfig({ showDot: el.inputDot.checked });
});

el.inputClickToMove.addEventListener('change', () => {
  updateConfig({ clickToMove: el.inputClickToMove.checked });
});

el.inputHideCursor.addEventListener('change', () => {
  updateConfig({ hideOsCursor: el.inputHideCursor.checked });
});

el.inputPowerSave.addEventListener('change', () => {
  updateConfig({ powerSaveEnabled: el.inputPowerSave.checked });
});

el.inputSound.addEventListener('change', () => {
  updateConfig({ soundEnabled: el.inputSound.checked });
});

el.inputVolume.addEventListener('input', () => {
  updateConfig({ volume: parseFloat(el.inputVolume.value) });
});

el.inputSoundFile.addEventListener('change', async () => {
  const file = el.inputSoundFile.files?.[0];
  if (!file) return;
  const buf = await file.arrayBuffer();
  const ok = await controller.loadCustomSoundBuffer(buf);
  if (ok) {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : 'loaded://custom';
      updateConfig({ customSoundDataUrl: dataUrl, soundEnabled: true });
      controller.triggerAction('meow');
    };
    reader.readAsDataURL(file);
  }
});

el.btnResetSound.addEventListener('click', () => {
  controller.clearCustomSound();
  updateConfig({ customSoundDataUrl: null });
});

el.actionGrid.addEventListener('click', (event) => {
  const btn = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>('.chip');
  if (!btn) return;
  const action = btn.dataset.action as ManualAction;
  if (config.paused) {
    updateConfig({ paused: false });
  }
  controller.triggerAction(action);
});

el.btnPause.addEventListener('click', () => {
  updateConfig({ paused: !config.paused });
});

renderUI();
