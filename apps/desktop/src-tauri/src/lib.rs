mod config;
mod input;

use config::{load_config, save_config_to_disk, AppConfig};
use input::{
    activate_app, get_platform_info, is_typing_recently, open_accessibility_settings as open_ax,
    sample_pointer, set_os_cursor_hidden, start_scroll_listener, take_scroll_delta, CursorGuard,
    PlatformInfo,
};
#[cfg(target_os = "macos")]
use input::{configure_overlay_window, disable_app_nap, display_bounds_at, order_overlay_front};
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{
    image::Image,
    menu::{MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, RunEvent, State,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct CursorPayload {
    x: f64,
    y: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ScrollPayload {
    delta_y: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ClickPayload {
    button: String, // "left" | "double" | "right"
    x: f64,
    y: f64,
}

struct SharedState {
    config: Mutex<AppConfig>,
    is_napping: AtomicBool,
    running: AtomicBool,
}

impl SharedState {
    fn is_paused(&self) -> bool {
        self.config.lock().map(|c| c.paused).unwrap_or(false)
    }

    fn sync_cursor_visibility(&self) {
        let should_hide = self
            .config
            .lock()
            .map(|c| c.hide_os_cursor && !c.paused)
            .unwrap_or(false);
        set_os_cursor_hidden(should_hide);
    }
}

fn should_emit_cursor(last_pos: Option<(f64, f64)>, x: f64, y: f64) -> bool {
    if !x.is_finite() || !y.is_finite() {
        return false;
    }
    match last_pos {
        None => true,
        Some((lx, ly)) => (x - lx).abs() > 0.25 || (y - ly).abs() > 0.25,
    }
}

fn show_settings_window(app: &AppHandle) {
    activate_app();
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

fn emit_config(app: &AppHandle, config: &AppConfig) {
    let _ = app.emit("cat://config", config.clone());
}

fn sync_overlay_window_native(app: &AppHandle, reconfigure: bool) {
    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(overlay) = app_handle.get_webview_window("overlay") {
            #[cfg(target_os = "macos")]
            if let Ok(ns_win) = overlay.ns_window() {
                if reconfigure {
                    configure_overlay_window(ns_win);
                } else {
                    order_overlay_front(ns_win);
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = reconfigure;
            let _ = overlay.set_ignore_cursor_events(true);
        }
    });
}

fn move_overlay_to_bounds(app: &AppHandle, x: f64, y: f64, width: f64, height: f64) {
    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(overlay) = app_handle.get_webview_window("overlay") {
            #[cfg(target_os = "macos")]
            if let Ok(ns_win) = overlay.ns_window() {
                configure_overlay_window(ns_win);
            }
            let _ = overlay.set_position(LogicalPosition::new(x, y));
            let _ = overlay.set_size(LogicalSize::new(width, height));
            let _ = overlay.set_ignore_cursor_events(true);
            #[cfg(target_os = "macos")]
            if let Ok(ns_win) = overlay.ns_window() {
                order_overlay_front(ns_win);
            }
        }
    });
}

fn apply_pause_state(app: &AppHandle, state: &SharedState, paused: bool) {
    let updated = {
        let Ok(mut cfg) = state.config.lock() else {
            return;
        };
        cfg.paused = paused;
        let clone = cfg.clone();
        let _ = save_config_to_disk(app, &clone);
        clone
    };
    state.sync_cursor_visibility();
    if !paused {
        sync_overlay_window_native(app, true);
    }
    let _ = app.emit("cat://pause", paused);
    emit_config(app, &updated);
}

#[tauri::command]
fn get_config(state: State<'_, Arc<SharedState>>) -> AppConfig {
    state.config.lock().map(|c| c.clone()).unwrap_or_default()
}

#[tauri::command]
fn save_config(
    app: AppHandle,
    state: State<'_, Arc<SharedState>>,
    config: AppConfig,
) -> Result<AppConfig, String> {
    {
        let mut guard = state.config.lock().map_err(|e| e.to_string())?;
        *guard = config.clone();
    }
    save_config_to_disk(&app, &config)?;
    state.sync_cursor_visibility();
    let _ = app.emit("cat://pause", config.paused);
    emit_config(&app, &config);
    Ok(config)
}

#[tauri::command]
fn toggle_pause(app: AppHandle, state: State<'_, Arc<SharedState>>) -> bool {
    let next = !state.is_paused();
    apply_pause_state(&app, &state, next);
    next
}

#[tauri::command]
fn set_power_state(state: State<'_, Arc<SharedState>>, napping: bool) {
    state.is_napping.store(napping, Ordering::Relaxed);
}

#[tauri::command]
fn get_platform_info_cmd() -> PlatformInfo {
    get_platform_info()
}

#[tauri::command]
fn open_accessibility_settings() -> Result<(), String> {
    open_ax()
}

fn start_pointer_tracker(app: AppHandle, state: Arc<SharedState>) {
    start_scroll_listener();
    thread::spawn(move || {
        let _cursor_guard = CursorGuard;
        let mut last_pos: Option<(f64, f64)> = None;
        let mut prev_left = false;
        let mut prev_right = false;
        let mut last_left_click = Instant::now() - Duration::from_secs(1);
        let mut last_typing_emit = Instant::now() - Duration::from_secs(2);
        let mut last_display_id: Option<u32> = None;
        let mut last_monitor_key: Option<(i32, i32, u32, u32)> = None;
        let mut last_order_at = Instant::now();
        let mut last_move_at = Instant::now();

        while state.running.load(Ordering::Relaxed) {
            if state.is_paused() {
                thread::sleep(Duration::from_millis(250));
                continue;
            }

            if let Some(sample) = sample_pointer() {
                // Match the monitor containing the pointer (multi-monitor & full-screen Space support)
                let mut local_x = sample.x;
                let mut local_y = sample.y;

                #[cfg(target_os = "macos")]
                if let Some(bounds) = display_bounds_at(sample.x, sample.y) {
                    if last_display_id != Some(bounds.id) {
                        last_display_id = Some(bounds.id);
                        last_pos = None;
                        move_overlay_to_bounds(&app, bounds.x, bounds.y, bounds.width, bounds.height);
                        last_order_at = Instant::now();
                    }
                    local_x = sample.x - bounds.x;
                    local_y = sample.y - bounds.y;
                }

                #[cfg(not(target_os = "macos"))]
                {
                    let _ = &mut last_display_id;
                    if let Ok(monitors) = app.available_monitors() {
                        for m in monitors {
                            let scale = m.scale_factor();
                            let pos = m.position();
                            let size = m.size();
                            let (mx, my, mw, mh) = (
                                pos.x as f64,
                                pos.y as f64,
                                size.width as f64,
                                size.height as f64,
                            );

                            if sample.x >= mx
                                && sample.x < mx + mw
                                && sample.y >= my
                                && sample.y < my + mh
                            {
                                let key = (pos.x, pos.y, size.width, size.height);
                                if last_monitor_key != Some(key) {
                                    last_monitor_key = Some(key);
                                    last_pos = None;
                                    move_overlay_to_bounds(
                                        &app,
                                        pos.x as f64 / scale,
                                        pos.y as f64 / scale,
                                        size.width as f64 / scale,
                                        size.height as f64 / scale,
                                    );
                                    last_order_at = Instant::now();
                                }
                                local_x = (sample.x - mx) / scale;
                                local_y = (sample.y - my) / scale;
                                break;
                            }
                        }
                    }
                }
                #[cfg(target_os = "macos")]
                let _ = &mut last_monitor_key;

                // Re-assert overlay z-order periodically so Space/fullscreen transitions never bury it
                if last_order_at.elapsed() >= Duration::from_millis(1500) {
                    last_order_at = Instant::now();
                    sync_overlay_window_native(&app, false);
                }

                // Emit cursor position whenever it changes (Option<(f64, f64)> avoids NaN bug!)
                if should_emit_cursor(last_pos, local_x, local_y) {
                    last_pos = Some((local_x, local_y));
                    last_move_at = Instant::now();
                    let _ = app.emit("cat://cursor", CursorPayload { x: local_x, y: local_y });
                }

                // Edge detection for left / double / right clicks
                if sample.left_down && !prev_left {
                    let now = Instant::now();
                    let is_double = now.duration_since(last_left_click) < Duration::from_millis(340);
                    last_left_click = now;
                    last_move_at = now;
                    let _ = app.emit(
                        "cat://click",
                        ClickPayload {
                            button: if is_double { "double" } else { "left" }.to_string(),
                            x: local_x,
                            y: local_y,
                        },
                    );
                }
                if sample.right_down && !prev_right {
                    last_move_at = Instant::now();
                    let _ = app.emit(
                        "cat://click",
                        ClickPayload {
                            button: "right".to_string(),
                            x: local_x,
                            y: local_y,
                        },
                    );
                }

                prev_left = sample.left_down;
                prev_right = sample.right_down;
            }

            let scroll_dy = take_scroll_delta();
            if scroll_dy != 0 {
                last_move_at = Instant::now();
                let _ = app.emit("cat://scroll", ScrollPayload { delta_y: scroll_dy });
            }

            if is_typing_recently() && last_typing_emit.elapsed() > Duration::from_millis(450) {
                last_typing_emit = Instant::now();
                last_move_at = Instant::now();
                let _ = app.emit("cat://typing", true);
            }

            let power_save = state
                .config
                .lock()
                .map(|c| c.power_save_enabled)
                .unwrap_or(true);
            let idle_for = last_move_at.elapsed();
            let sleep_ms = if power_save && state.is_napping.load(Ordering::Relaxed) {
                66
            } else if power_save && idle_for > Duration::from_secs(3) {
                33
            } else {
                16
            };
            thread::sleep(Duration::from_millis(sleep_ms));
        }

        set_os_cursor_hidden(false);
    });
}

fn setup_tray(app: &AppHandle, state: Arc<SharedState>) -> tauri::Result<()> {
    let is_vi = state
        .config
        .lock()
        .map(|c| c.locale == "vi")
        .unwrap_or(false);

    let pause_item = MenuItemBuilder::with_id(
        "toggle_pause",
        if is_vi {
            "Tạm dừng / Tiếp tục (Ctrl/Cmd+Shift+C)"
        } else {
            "Pause / Resume (Ctrl/Cmd+Shift+C)"
        },
    )
    .build(app)?;
    let settings_item = MenuItemBuilder::with_id(
        "open_settings",
        if is_vi { "Mở cài đặt..." } else { "Open Settings..." },
    )
    .build(app)?;
    let sound_item = MenuItemBuilder::with_id(
        "toggle_sound",
        if is_vi { "Bật / Tắt âm thanh" } else { "Toggle Sound" },
    )
    .build(app)?;
    let click_move_item = MenuItemBuilder::with_id(
        "toggle_click_to_move",
        if is_vi {
            "Chế độ nhấn để gọi mèo"
        } else {
            "Click-to-Move Mode"
        },
    )
    .build(app)?;
    let cursor_item = MenuItemBuilder::with_id(
        "toggle_cursor",
        if is_vi {
            "Ẩn / Hiện con trỏ gốc"
        } else {
            "Hide / Show System Cursor"
        },
    )
    .build(app)?;
    let quit_item = MenuItemBuilder::with_id(
        "quit",
        if is_vi { "Thoát PurrCursor" } else { "Quit PurrCursor" },
    )
    .build(app)?;

    let menu = MenuBuilder::new(app)
        .items(&[
            &pause_item,
            &settings_item,
            &click_move_item,
            &sound_item,
            &cursor_item,
            &quit_item,
        ])
        .build()?;

    let icon = Image::from_bytes(include_bytes!("../icons/tray.png"))?;
    let state_for_menu = state.clone();

    TrayIconBuilder::new()
        .icon_templated(icon)
        .tooltip("PurrCursor")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id().as_ref() {
            "toggle_pause" => {
                let next = !state_for_menu.is_paused();
                apply_pause_state(app, &state_for_menu, next);
            }
            "open_settings" => {
                show_settings_window(app);
            }
            "toggle_click_to_move" => {
                let updated = {
                    let Ok(mut cfg) = state_for_menu.config.lock() else {
                        return;
                    };
                    cfg.click_to_move = !cfg.click_to_move;
                    let c = cfg.clone();
                    let _ = save_config_to_disk(app, &c);
                    c
                };
                emit_config(app, &updated);
            }
            "toggle_sound" => {
                let updated = {
                    let Ok(mut cfg) = state_for_menu.config.lock() else {
                        return;
                    };
                    cfg.sound_enabled = !cfg.sound_enabled;
                    let c = cfg.clone();
                    let _ = save_config_to_disk(app, &c);
                    c
                };
                emit_config(app, &updated);
            }
            "toggle_cursor" => {
                let updated = {
                    let Ok(mut cfg) = state_for_menu.config.lock() else {
                        return;
                    };
                    cfg.hide_os_cursor = !cfg.hide_os_cursor;
                    let c = cfg.clone();
                    let _ = save_config_to_disk(app, &c);
                    c
                };
                state_for_menu.sync_cursor_visibility();
                emit_config(app, &updated);
            }
            "quit" => {
                state_for_menu.running.store(false, Ordering::Relaxed);
                set_os_cursor_hidden(false);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_settings_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

pub fn run() {
    let shortcut = Shortcut::new(Some(Modifiers::SUPER | Modifiers::SHIFT), Code::KeyC);
    #[cfg(not(target_os = "macos"))]
    let shortcut = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::SHIFT), Code::KeyC);

    let app = tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        if let Some(state) = app.try_state::<Arc<SharedState>>() {
                            let next = !state.is_paused();
                            apply_pause_state(app, &state, next);
                        }
                    }
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config,
            toggle_pause,
            set_power_state,
            get_platform_info_cmd,
            open_accessibility_settings
        ])
        .setup(move |app| {
            let initial_config = load_config(app.handle());
            let shared = Arc::new(SharedState {
                config: Mutex::new(initial_config),
                is_napping: AtomicBool::new(false),
                running: AtomicBool::new(true),
            });
            app.manage(shared.clone());

            // Run as a menu-bar accessory app so the overlay joins full-screen Spaces cleanly
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                disable_app_nap();
            }

            // Configure transparent click-through overlay spanning all Spaces & full-screen apps
            if let Some(overlay) = app.get_webview_window("overlay") {
                let _ = overlay.set_visible_on_all_workspaces(true);
                #[cfg(target_os = "macos")]
                if let Ok(ns_win) = overlay.ns_window() {
                    configure_overlay_window(ns_win);
                }

                #[cfg(target_os = "macos")]
                {
                    let initial_pt = sample_pointer().map(|p| (p.x, p.y)).unwrap_or((0.0, 0.0));
                    if let Some(bounds) = display_bounds_at(initial_pt.0, initial_pt.1) {
                        let _ = overlay.set_position(LogicalPosition::new(bounds.x, bounds.y));
                        let _ = overlay.set_size(LogicalSize::new(bounds.width, bounds.height));
                    }
                }

                #[cfg(not(target_os = "macos"))]
                if let Ok(Some(primary)) = app.primary_monitor() {
                    let scale = primary.scale_factor();
                    let pos = primary.position();
                    let size = primary.size();
                    let _ = overlay.set_position(LogicalPosition::new(
                        pos.x as f64 / scale,
                        pos.y as f64 / scale,
                    ));
                    let _ = overlay.set_size(LogicalSize::new(
                        size.width as f64 / scale,
                        size.height as f64 / scale,
                    ));
                }

                let _ = overlay.set_ignore_cursor_events(true);
                #[cfg(target_os = "macos")]
                if let Ok(ns_win) = overlay.ns_window() {
                    order_overlay_front(ns_win);
                }
            }

            // Keep app running in tray when settings window is closed
            if let Some(settings) = app.get_webview_window("settings") {
                let settings_clone = settings.clone();
                settings.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = settings_clone.hide();
                    }
                });
            }

            setup_tray(app.handle(), shared.clone())?;

            // Register global shortcut cleanly (ignore error if already bound by OS)
            let _ = app.global_shortcut().register(shortcut);

            // Start native pointer/click polling thread
            shared.sync_cursor_visibility();
            start_pointer_tracker(app.handle().clone(), shared);

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building PurrCursor");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = app_handle.try_state::<Arc<SharedState>>() {
                state.running.store(false, Ordering::Relaxed);
            }
            set_os_cursor_hidden(false);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::should_emit_cursor;

    #[test]
    fn cursor_emit_handles_initial_position_jitter_and_non_finite() {
        assert!(should_emit_cursor(None, 100.0, 200.0));
        assert!(!should_emit_cursor(Some((100.0, 200.0)), 100.1, 200.2));
        assert!(should_emit_cursor(Some((100.0, 200.0)), 100.5, 200.0));
        assert!(should_emit_cursor(Some((100.0, 200.0)), 100.0, 200.6));
        assert!(!should_emit_cursor(None, f64::NAN, 10.0));
        assert!(!should_emit_cursor(Some((1.0, 2.0)), f64::INFINITY, 2.0));
    }
}
