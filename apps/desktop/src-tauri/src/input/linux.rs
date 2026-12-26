use super::{DisplayBounds, PointerSample};
use std::ffi::c_void;
use std::sync::Mutex;
use x11rb::connection::Connection;
use x11rb::protocol::xproto::{ConnectionExt, KeyButMask};
use x11rb::rust_connection::RustConnection;

struct X11State {
    conn: RustConnection,
    root: u32,
}

static X11: Mutex<Option<X11State>> = Mutex::new(None);

fn with_x11<T>(f: impl FnOnce(&X11State) -> Option<T>) -> Option<T> {
    if is_wayland() {
        return None;
    }
    let mut guard = X11.lock().ok()?;
    if guard.is_none() {
        let (conn, screen_num) = x11rb::connect(None).ok()?;
        let root = conn.setup().roots.get(screen_num)?.root;
        *guard = Some(X11State { conn, root });
    }
    f(guard.as_ref()?)
}

pub fn sample_pointer() -> Option<PointerSample> {
    with_x11(|state| {
        let reply = state.conn.query_pointer(state.root).ok()?.reply().ok()?;
        let mask = reply.mask;
        let left_down = mask.contains(KeyButMask::BUTTON1);
        let right_down = mask.contains(KeyButMask::BUTTON3);
        Some(PointerSample {
            x: reply.root_x as f64,
            y: reply.root_y as f64,
            left_down,
            right_down,
        })
    })
}

pub fn set_os_cursor_hidden(_hidden: bool) {
    // Global root cursor hiding on X11 requires XFixes; leave visible safely on Linux by default.
}

pub fn is_wayland() -> bool {
    std::env::var_os("WAYLAND_DISPLAY").is_some()
        || std::env::var("XDG_SESSION_TYPE")
            .map(|s| s.eq_ignore_ascii_case("wayland"))
            .unwrap_or(false)
}

pub fn accessibility_trusted() -> bool {
    !is_wayland()
}

pub fn start_scroll_listener() {}

pub fn take_scroll_delta() -> i32 {
    0
}

pub fn is_typing_recently() -> bool {
    false
}

pub fn open_accessibility_settings() -> Result<(), String> {
    Ok(())
}

pub fn display_bounds_at(_x: f64, _y: f64) -> Option<DisplayBounds> {
    None
}

pub fn configure_overlay_window(_ns_window: *mut c_void) {}

pub fn order_overlay_front(_ns_window: *mut c_void) {}

pub fn activate_app() {}

pub fn disable_app_nap() {}
