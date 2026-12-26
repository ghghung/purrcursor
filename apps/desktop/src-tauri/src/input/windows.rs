use super::{DisplayBounds, PointerSample};
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, Ordering};
use windows_sys::Win32::Foundation::POINT;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
use windows_sys::Win32::UI::WindowsAndMessaging::{GetCursorPos, ShowCursor};

static CURSOR_HIDDEN: AtomicBool = AtomicBool::new(false);

pub fn sample_pointer() -> Option<PointerSample> {
    unsafe {
        let mut pt = POINT { x: 0, y: 0 };
        if GetCursorPos(&mut pt) == 0 {
            return None;
        }
        let left_down = (GetAsyncKeyState(VK_LBUTTON as i32) as u16 & 0x8000) != 0;
        let right_down = (GetAsyncKeyState(VK_RBUTTON as i32) as u16 & 0x8000) != 0;
        Some(PointerSample {
            x: pt.x as f64,
            y: pt.y as f64,
            left_down,
            right_down,
        })
    }
}

pub fn set_os_cursor_hidden(hidden: bool) {
    let currently_hidden = CURSOR_HIDDEN.load(Ordering::SeqCst);
    if hidden == currently_hidden {
        return;
    }
    unsafe {
        // ShowCursor uses an internal display counter; step until hidden/visible flips cleanly.
        if hidden {
            while ShowCursor(0) >= 0 {}
        } else {
            while ShowCursor(1) < 0 {}
        }
    }
    CURSOR_HIDDEN.store(hidden, Ordering::SeqCst);
}

pub fn is_wayland() -> bool {
    false
}

pub fn accessibility_trusted() -> bool {
    true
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
