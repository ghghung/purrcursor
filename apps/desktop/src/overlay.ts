import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { CatController, type CatConfig } from '@purrcursor/cat-engine';

interface CursorPayload {
  x: number;
  y: number;
}

interface ClickPayload {
  button: 'left' | 'double' | 'right';
  x: number;
  y: number;
}

interface ScrollPayload {
  deltaY: number;
}

async function boot(): Promise<void> {
  const canvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
  const initialConfig = await invoke<CatConfig>('get_config').catch(() => undefined);

  const controller = new CatController(canvas, initialConfig, {
    onStateChange(next, prev) {
      if (next === 'nap') {
        void invoke('set_power_state', { napping: true });
      } else if (prev === 'nap') {
        void invoke('set_power_state', { napping: false });
      }
    },
  });

  await listen<CursorPayload>('cat://cursor', ({ payload }) => {
    controller.setPointer(payload.x, payload.y);
  });

  await listen<ClickPayload>('cat://click', ({ payload }) => {
    if (payload.button === 'double') {
      controller.onDoubleClick(payload.x, payload.y);
    } else if (payload.button === 'right') {
      controller.onRightClick(payload.x, payload.y);
    } else {
      controller.onLeftClick(payload.x, payload.y);
    }
  });

  await listen<CatConfig>('cat://config', ({ payload }) => {
    controller.updateConfig(payload);
  });

  await listen<ScrollPayload>('cat://scroll', ({ payload }) => {
    controller.onScroll(payload.deltaY);
  });

  await listen<boolean>('cat://typing', () => {
    controller.onTyping();
  });

  await listen<boolean>('cat://pause', ({ payload }) => {
    controller.updateConfig({ paused: payload });
  });

  window.addEventListener('resize', () => controller.resize());
}

void boot();
