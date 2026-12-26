# Contributing to PurrCursor

Thanks for helping improve **PurrCursor**!

## Development Setup

```bash
npm install
npm run build
npm test
npm run typecheck
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml
```

### Monorepo Layout

- `packages/cat-engine`: Shared Three.js 3D renderer, procedural SDF Surface Nets `SkinnedMesh` rigs, finite state machine, spring/IK physics, Web Audio synthesis, presets, and EN/VI translations.
- `apps/playground`: Browser playground built with Vite for quick visual testing and behavior inspection.
- `apps/desktop`: Tauri v2 desktop app (`src/` frontend + `src-tauri/` Rust native backend for macOS, Windows, and Linux X11).

### Adding a Custom 3D Cat Model

Create a model definition implementing `CatModelDefinition` and register it with `registerCatModel()` in `packages/cat-engine/src/models/index.ts`. Reuse `createSkinnedCatRig()` from `packages/cat-engine/src/models/skinned-cat.ts` to inherit the seamless 25-bone skeleton and full animation set. Add matching EN and VI labels in `packages/cat-engine/src/i18n.ts`.

### Pull Request Checklist

- All changes build cleanly (`npm run build`).
- Unit tests pass (`npm test` and `cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml`).
- TypeScript checks pass (`npm run typecheck`).
- Any new UI text includes both English (`en`) and Vietnamese (`vi`) translations.
- Do not commit recordings (`*.mov`, `*.mp4`), build artifacts (`dist/`, `target/`), or installers (`*.dmg`, `*.exe`, `*.msi`).
