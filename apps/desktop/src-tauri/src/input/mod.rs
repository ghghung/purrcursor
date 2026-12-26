use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct PointerSample {
    pub x: f64,
    pub y: f64,
    pub left_down: bool,
    pub right_down: bool,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct DisplayBounds {
    pub id: u32,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PlatformInfo {
    pub os: String,
    pub is_wayland: bool,
    pub accessibility_trusted: bool,
}

#[cfg(target_os = "macos")]
mod macos;
#[cfg(target_os = "windows")]
mod windows;
#[cfg(target_os = "linux")]
mod linux;

#[cfg(target_os = "macos")]
pub use macos::{
    accessibility_trusted, activate_app, configure_overlay_window, disable_app_nap,
    display_bounds_at, is_typing_recently, is_wayland, open_accessibility_settings,
    order_overlay_front, sample_pointer, set_os_cursor_hidden, start_scroll_listener,
    take_scroll_delta,
};

#[cfg(target_os = "windows")]
#[allow(unused_imports)]
pub use windows::{
    accessibility_trusted, activate_app, configure_overlay_window, disable_app_nap,
    display_bounds_at, is_typing_recently, is_wayland, open_accessibility_settings,
    order_overlay_front, sample_pointer, set_os_cursor_hidden, start_scroll_listener,
    take_scroll_delta,
};

#[cfg(target_os = "linux")]
#[allow(unused_imports)]
pub use linux::{
    accessibility_trusted, activate_app, configure_overlay_window, disable_app_nap,
    display_bounds_at, is_typing_recently, is_wayland, open_accessibility_settings,
    order_overlay_front, sample_pointer, set_os_cursor_hidden, start_scroll_listener,
    take_scroll_delta,
};

pub fn get_platform_info() -> PlatformInfo {
    PlatformInfo {
        os: std::env::consts::OS.to_string(),
        is_wayland: is_wayland(),
        accessibility_trusted: accessibility_trusted(),
    }
}

/// Ensures OS cursor is always restored when dropped.
pub struct CursorGuard;

impl Drop for CursorGuard {
    fn drop(&mut self) {
        set_os_cursor_hidden(false);
    }
}
