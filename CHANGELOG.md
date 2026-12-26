# Changelog

All notable changes to **PurrCursor** will be documented in this file.

## [0.1.0] - 2026-12-26

### Added
- Seamless procedural **3D WebGL (`Three.js`)** cat engine using SDF Smooth-Union, Surface Nets, Taubin smoothing, and a **25-bone `THREE.Skeleton`**.
- **5 pluggable 3D cat models**: `Slender (Jiji)`, `Classic Sticker`, `Comic Doodle`, `Starry Fluffy`, and `Line Sketch`.
- **7 coat presets** (Midnight, Tabby, Tuxedo, Calico, Siamese, Snow, Misty), custom colors/patterns, size & speed sliders (`50–200%`), and **5 cursor toys** (Yarn, Laser, Bell, Tennis, Dot).
- **16-state natural feline behavior engine**: crouched stealth prowling (`stalk`/`walk`), accordion gallop (`run`), parabolic `leap`/`pounce`, diagonal left/right paw `swat`, real-cat corkscrew spinal-torsion `roll` (immediately interrupted by mouse movement), `groom`, `yawn`, cozy curled `nap`, 3-phase `stretch`, `meow`, `knead`, corner `startle`, and `typing` watch.
- **Click-to-Move mode** (`clickToMove`) across the engine, Web Playground, Desktop Settings, and Desktop system tray menu.
- **Cross-platform Tauri v2 desktop app**:
  - macOS full-screen Space & multi-monitor support (`CanJoinAllSpaces | FullScreenAuxiliary`, `NSScreenSaverWindowLevel`, CoreGraphics `CGDisplayBounds`, App Nap disabled).
  - Windows 11 per-user NSIS `.exe` & `.msi` installer configuration.
  - Linux X11 global pointer tracking with Wayland warning banner.
  - Global shortcut (`⌘⇧C` / `Ctrl+Shift+C`), system tray menu, adaptive power saving, and safe OS cursor hiding.
- Bilingual UI (**English / Vietnamese**), MIT license, GitHub templates, CI test workflow, and automated multi-OS release workflow.

### Fixed
- Fixed macOS pointer tracking bug where `f64::NAN` initial coordinates prevented `cat://cursor` events from firing until clicked.
- Fixed belly-up head/ear elevation during 180° barrel roll so all vertices stay strictly above the floor shadow.
