# PurrCursor

A lightweight, smooth, cross-platform **3D animated cat cursor companion** inspired by catcursor.space (100% original procedural code, meshes, and synthesized audio).

*Ứng dụng desktop đa nền tảng & Web Playground có chú mèo 3D mượt mà luôn đồng hành cùng con trỏ chuột — viết bằng Tauri v2 (Rust native) + Three.js WebGL + Web Audio API.*

## Features / Tính năng

- **Seamless Procedural 3D Rig (`Three.js` WebGL)**:
  - Watertight SDF Smooth-Union + Surface Nets meshes with a **25-bone `THREE.Skeleton`** (`pelvis`, `midSpine`, `chest`, `neck`, `head`, ears, 4× 3-joint IK legs, and 6-bone smooth tail).
  - Pure longitudinal spine stretching, feathered sticker outlines, porcelain-plush studio lighting, and zero external asset dependencies.
- **5 Pluggable 3D Cat Models**:
  - `Slender (Jiji)` / Mảnh mai (`jiji`)
  - `Classic Sticker` / Mèo Cổ Điển (`classic`)
  - `Comic Doodle` / Nét vẽ vui (`doodle`)
  - `Starry Fluffy` / Mèo Xù Sao (`starry`)
  - `Line Sketch` / Viền tối giản (`sketch`)
  - Extensible via `registerCatModel()` in `@purrcursor/cat-engine`.
- **16-State Natural Feline Behavior Engine**:
  - `idle` (stand → sit → Sphinx loaf with calm step-turning), `stalk` & `walk` (low crouched stealth prowl with still straight tail), `run` (accordion gallop), `leap` & `pounce` (true parabolic arcs), `swat` (left/right diagonal paw slaps), `roll` (real-cat corkscrew spinal torsion on scroll — immediately interrupts when you move the mouse!), `groom`, `yawn`, `nap` (cozy curled dumpling), `stretch` (3-phase >2× hold), `meow`, `knead`, `startle` (rapid corner click), and `typing`.
- **Click-to-Move Mode / Chế độ nhấn để gọi mèo**:
  - Toggle on to keep the cat relaxed until you click somewhere; click right next to the cat for playful swats/pounces.
- **7 Coat Presets + Customizer + 5 Cursor Toys**:
  - Presets: Midnight, Tabby, Tuxedo, Calico, Siamese, Snow, Misty — plus custom Fur/Eye/Marking colors, patterns (`solid`, `tabby`, `tuxedo`, `calico`, `siamese`), size (`50–200%`), speed (`50–200%`), and cursor toys (`yarn`, `laser`, `bell`, `tennis`, `dot`).
- **Audio Synthesis + Custom Sound**:
  - Built-in Web Audio `meow`, `purr`, `swat`, and `chirp` with volume control, plus custom audio file upload.
- **Desktop Optimizations (Rust + Tauri v2)**:
  - Transparent, click-through overlay that stays visible over **full-screen windows & all macOS Spaces** (`CanJoinAllSpaces | FullScreenAuxiliary`, `NSScreenSaverWindowLevel`, App Nap disabled).
  - Multi-monitor tracking (CoreGraphics `CGDisplayBounds` on macOS, monitor enumeration on Windows/Linux).
  - System tray menu & global shortcut (`⌘⇧C` on macOS, `Ctrl+Shift+C` on Windows/Linux).
  - Adaptive power saving when napping and safe OS cursor restoration on pause/exit.
- **Bilingual UI**: English & Vietnamese (`EN / VI`).

## Structure / Cấu trúc

```text
packages/cat-engine/   # Shared Three.js 3D renderer, 25-bone rig, FSM, physics, Web Audio, i18n
apps/playground/       # Interactive Web Playground (Vite)
apps/desktop/          # Cross-platform Desktop App (Tauri v2 + Rust native input)
scripts/               # Icon generator (PNG, ICO, ICNS, template tray icon)
.github/workflows/     # Automated CI & multi-OS Release builds (macOS, Windows 11, Linux X11)
```

## Installation / Cài đặt

### macOS (Apple Silicon & Intel)
1. Download the `.dmg` installer from **GitHub Releases** (or build locally with `npm run build:macos`).
2. Open the `.dmg` and drag **PurrCursor.app** into **Applications**.
3. If macOS Gatekeeper warns about an unsigned app, run:
   ```bash
   xattr -cr /Applications/PurrCursor.app
   ```
4. *(Optional)* Grant **Accessibility** permission in *System Settings → Privacy & Security → Accessibility* for global scroll listening and hiding the system cursor.

### Windows 11 (`.exe` NSIS / `.msi`)
1. Download `PurrCursor_0.1.0_x64-setup.exe` (recommended, per-user install with no admin prompt) or `.msi` from **GitHub Releases** (or from the **Actions → Build & Release PurrCursor** workflow artifacts).
2. Run the installer. If SmartScreen appears for an unsigned build, click **More info → Run anyway**.
3. PurrCursor runs in the system tray — click the icon to open Settings or use `Ctrl+Shift+C` to pause/resume.

## Building from Source / Tự build từ mã nguồn

**Prerequisites**: Node.js `>= 18`, Rust (`cargo` / `rustc`). On Windows 11, also install the *Desktop development with C++* workload from Visual Studio Build Tools and WebView2 (pre-installed on Windows 11).

```bash
# Install dependencies
npm install

# Run engine unit tests
npm test

# Run typecheck & Rust tests
npm run typecheck
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml

# Run Web Playground
npm run dev:playground

# Run Desktop App in dev mode (Tauri v2)
npm run dev:desktop

# Build all web packages
npm run build

# Build native desktop installers (.dmg / .exe / .msi / .AppImage / .deb)
npm run build:desktop
```

## Shortcuts / Phím tắt

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Pause / Resume | `⌘ + ⇧ + C` | `Ctrl + Shift + C` |
| Left / Right paw swat | Left / Right click | Left / Right click |
| Pounce | Double-click | Double-click |
| Corkscrew roll (move mouse to interrupt) | Scroll wheel | Scroll wheel |
| Startle | Rapid click in screen corner | Rapid click in screen corner |

## Platform Notes / Lưu ý hệ điều hành

- **macOS (`>= 11.0`)**: Uses CoreGraphics + native AppKit `NSWindow` configuration to float smoothly over full-screen Spaces and follow across displays.
- **Windows 11 / 10**: Uses Win32 `GetCursorPos` + `GetAsyncKeyState` with automatic cursor restoration guard.
- **Linux**: Requires an **X11 (Xorg)** session. Wayland restricts global cursor tracking by design.

## License

Released under the [MIT License](LICENSE).
