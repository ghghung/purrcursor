import type { CatState, Locale } from './types.js';

export interface Translations {
  appName: string;
  tagline: string;
  language: string;
  modelTitle: string;
  presetsTitle: string;
  customColorsTitle: string;
  furColor: string;
  eyeColor: string;
  secondaryColor: string;
  pattern: string;
  size: string;
  speed: string;
  cursorTitle: string;
  cursorToyTitle: string;
  showDot: string;
  clickToMove: string;
  hideOsCursor: string;
  hideBrowserCursor: string;
  powerSave: string;
  soundTitle: string;
  soundEnabled: string;
  volume: string;
  customSound: string;
  uploadSound: string;
  resetSound: string;
  customSoundActive: string;
  actionsTitle: string;
  pause: string;
  resume: string;
  pausedBadge: string;
  activeBadge: string;
  fpsLabel: string;
  stateLabel: string;
  hotkeyLabel: string;
  settingsTitle: string;
  openSettings: string;
  quit: string;
  muteSounds: string;
  unmuteSounds: string;
  showOsCursor: string;
  hideOsCursorMenu: string;
  controlsCollapse: string;
  controlsExpand: string;
  previewHint: string;
  accessibilityTitle: string;
  accessibilityOk: string;
  accessibilityMissing: string;
  accessibilityHint: string;
  accessibilityOpenBtn: string;
  waylandTitle: string;
  waylandHint: string;
  models: Record<string, string>;
  toys: Record<string, string>;
  presets: Record<string, string>;
  states: Record<CatState, string>;
  patterns: Record<string, string>;
}

const en: Translations = {
  appName: 'PurrCursor',
  tagline: 'A tiny animated cat that follows your cursor everywhere.',
  language: 'Language',
  modelTitle: 'Cat Style',
  presetsTitle: 'Coat Presets',
  customColorsTitle: 'Custom Colors',
  furColor: 'Fur',
  eyeColor: 'Eyes',
  secondaryColor: 'Markings',
  pattern: 'Pattern',
  size: 'Size',
  speed: 'Follow Speed',
  cursorTitle: 'Cursor & Performance',
  cursorToyTitle: 'Cursor Toy',
  showDot: 'Show cursor toy',
  clickToMove: 'Click-to-move only (don\'t follow hover)',
  hideOsCursor: 'Hide system cursor',
  hideBrowserCursor: 'Hide browser cursor',
  powerSave: 'Power-saving FPS when napping',
  soundTitle: 'Sound Effects',
  soundEnabled: 'Enable cat sounds',
  volume: 'Volume',
  customSound: 'Custom Meow Sound',
  uploadSound: 'Upload audio',
  resetSound: 'Use synth',
  customSoundActive: 'Custom audio loaded',
  actionsTitle: 'Try Behaviors',
  pause: 'Pause',
  resume: 'Resume',
  pausedBadge: 'Paused',
  activeBadge: 'Active',
  fpsLabel: 'FPS',
  stateLabel: 'Mood',
  hotkeyLabel: 'Global shortcut',
  settingsTitle: 'Settings',
  openSettings: 'Open Settings',
  quit: 'Quit PurrCursor',
  muteSounds: 'Mute Sounds',
  unmuteSounds: 'Unmute Sounds',
  showOsCursor: 'Show System Cursor',
  hideOsCursorMenu: 'Hide System Cursor',
  controlsCollapse: 'Hide panel',
  controlsExpand: 'Customize',
  previewHint: 'Left click: left paw · Right click: right paw · Scroll: roll',
  accessibilityTitle: 'macOS Accessibility',
  accessibilityOk: 'Granted',
  accessibilityMissing: 'Optional for click precision',
  accessibilityHint: 'Grant Accessibility permission if global click reactions or cursor hiding are blocked.',
  accessibilityOpenBtn: 'Open System Settings',
  waylandTitle: 'Wayland Session Detected',
  waylandHint: 'Global pointer tracking on Linux requires an X11 (Xorg) session. Wayland restricts global cursor access.',
  models: {
    jiji: 'Slender (Jiji)',
    doodle: 'Comic Doodle',
    sketch: 'Line Sketch',
    classic: 'Classic Sticker',
    starry: 'Starry Fluffy',
  },
  toys: {
    yarn: 'Yarn',
    laser: 'Laser',
    bell: 'Bell',
    tennis: 'Tennis',
    dot: 'Dot',
  },
  presets: {
    midnight: 'Midnight',
    tabby: 'Tabby',
    tuxedo: 'Tuxedo',
    calico: 'Calico',
    siamese: 'Siamese',
    snow: 'Snow',
    misty: 'Misty',
  },
  states: {
    idle: 'Idle',
    stalk: 'Stalking',
    walk: 'Walking',
    run: 'Running',
    leap: 'Leaping',
    swat: 'Swatting',
    pounce: 'Pouncing',
    roll: 'Rolling',
    groom: 'Grooming',
    yawn: 'Yawning',
    nap: 'Napping',
    stretch: 'Stretching',
    meow: 'Meowing',
    knead: 'Kneading',
    startle: 'Startled!',
    typing: 'Watching you type',
  },
  patterns: {
    solid: 'Solid',
    tabby: 'Tabby',
    tuxedo: 'Tuxedo',
    calico: 'Calico',
    siamese: 'Siamese',
  },
};

const vi: Translations = {
  appName: 'PurrCursor',
  tagline: 'Chú mèo hoạt hình nhỏ luôn đồng hành cùng con trỏ chuột của bạn.',
  language: 'Ngôn ngữ',
  modelTitle: 'Mẫu hình mèo',
  presetsTitle: 'Mẫu lông mèo',
  customColorsTitle: 'Tự chọn màu',
  furColor: 'Màu lông',
  eyeColor: 'Màu mắt',
  secondaryColor: 'Màu vằn/đốm',
  pattern: 'Kiểu lông',
  size: 'Kích thước',
  speed: 'Tốc độ bám',
  cursorTitle: 'Con trỏ & Hiệu năng',
  cursorToyTitle: 'Đồ chơi con trỏ',
  showDot: 'Hiện bóng / chấm con trỏ',
  clickToMove: 'Chỉ chạy tới nơi nhấn chuột',
  hideOsCursor: 'Ẩn con trỏ hệ thống',
  hideBrowserCursor: 'Ẩn con trỏ trình duyệt',
  powerSave: 'Tiết kiệm pin khi mèo ngủ',
  soundTitle: 'Âm thanh',
  soundEnabled: 'Bật âm thanh mèo',
  volume: 'Âm lượng',
  customSound: 'Âm thanh Meo tùy chỉnh',
  uploadSound: 'Tải file âm thanh',
  resetSound: 'Dùng mặc định',
  customSoundActive: 'Đã nạp file tùy chỉnh',
  actionsTitle: 'Thử hành vi',
  pause: 'Tạm dừng',
  resume: 'Tiếp tục',
  pausedBadge: 'Đã tạm dừng',
  activeBadge: 'Đang chạy',
  fpsLabel: 'FPS',
  stateLabel: 'Trạng thái',
  hotkeyLabel: 'Phím tắt toàn cục',
  settingsTitle: 'Cài đặt',
  openSettings: 'Mở cài đặt',
  quit: 'Thoát PurrCursor',
  muteSounds: 'Tắt âm thanh',
  unmuteSounds: 'Bật âm thanh',
  showOsCursor: 'Hiện con trỏ gốc',
  hideOsCursorMenu: 'Ẩn con trỏ gốc',
  controlsCollapse: 'Thu gọn',
  controlsExpand: 'Tùy chỉnh',
  previewHint: 'Click trái: vỗ chân trái · Click phải: vỗ chân phải · Cuộn: lăn tròn',
  accessibilityTitle: 'Quyền Trợ năng macOS',
  accessibilityOk: 'Đã cấp quyền',
  accessibilityMissing: 'Nên bật để bắt click chính xác',
  accessibilityHint: 'Cấp quyền Trợ năng (Accessibility) nếu hệ thống chặn nhận diện click hoặc ẩn con trỏ gốc.',
  accessibilityOpenBtn: 'Mở Cài đặt hệ thống',
  waylandTitle: 'Phát hiện phiên Wayland',
  waylandHint: 'Theo dõi con trỏ toàn cục trên Linux yêu cầu phiên X11 (Xorg). Wayland giới hạn quyền đọc tọa độ chuột.',
  models: {
    jiji: 'Mảnh mai (Jiji)',
    doodle: 'Nét vẽ vui',
    sketch: 'Viền tối giản',
    classic: 'Mèo Cổ Điển',
    starry: 'Mèo Xù Sao',
  },
  toys: {
    yarn: 'Cuộn len',
    laser: 'Laser đỏ',
    bell: 'Chuông vàng',
    tennis: 'Bóng tennis',
    dot: 'Chấm tròn',
  },
  presets: {
    midnight: 'Mèo đen',
    tabby: 'Mướp vàng',
    tuxedo: 'Tuxedo',
    calico: 'Tam thể',
    siamese: 'Mèo Xiêm',
    snow: 'Bạch tuyết',
    misty: 'Xám khói',
  },
  states: {
    idle: 'Nghỉ ngơi',
    stalk: 'Rình mồi',
    walk: 'Đang đi',
    run: 'Đang chạy',
    leap: 'Bật nhảy',
    swat: 'Vồ nhẹ',
    pounce: 'Vồ mạnh',
    roll: 'Lăn tròn',
    groom: 'Liếm chân',
    yawn: 'Ngáp dài',
    nap: 'Đang ngủ',
    stretch: 'Vươn vai',
    meow: 'Kêu meo',
    knead: 'Đạp bánh mì',
    startle: 'Giật mình!',
    typing: 'Xem bạn gõ phím',
  },
  patterns: {
    solid: 'Trơn',
    tabby: 'Vằn mướp',
    tuxedo: 'Tuxedo',
    calico: 'Tam thể',
    siamese: 'Xiêm',
  },
};

export const I18N: Record<Locale, Translations> = { en, vi };

export function getTranslations(locale: Locale): Translations {
  return I18N[locale] ?? I18N.en;
}
