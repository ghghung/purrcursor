use super::{DisplayBounds, PointerSample};
use std::ffi::c_void;
use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::thread;
use windows_sys::Win32::Foundation::{LPARAM, LRESULT, POINT, WPARAM};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON, VK_RBUTTON};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, GetCursorPos, GetMessageW, SetWindowsHookExW, ShowCursor, UnhookWindowsHookEx,
    MSG, MSLLHOOKSTRUCT, WHEEL_DELTA, WH_MOUSE_LL, WM_MOUSEHWHEEL, WM_MOUSEWHEEL,
};

static CURSOR_HIDDEN: AtomicBool = AtomicBool::new(false);
static SCROLL_DELTA: AtomicI32 = AtomicI32::new(0);
static SCROLL_HOOK_STARTED: AtomicBool = AtomicBool::new(false);

fn wheel_delta_to_step(mouse_data: u32) -> i32 {
    let raw = ((mouse_data >> 16) as u16) as i16 as i32;
    if raw == 0 {
        return 0;
    }
    let lines = raw / (WHEEL_DELTA as i32);
    let step = if lines != 0 { lines } else { raw.signum() };
    step.clamp(-50, 50)
}

unsafe extern "system" fn mouse_hook_proc(code: i32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    if code >= 0 && lparam != 0 {
        let msg = wparam as u32;
        if msg == WM_MOUSEWHEEL || msg == WM_MOUSEHWHEEL {
            let info = &*(lparam as *const MSLLHOOKSTRUCT);
            let step = wheel_delta_to_step(info.mouseData);
            if step != 0 {
                SCROLL_DELTA.fetch_add(step, Ordering::Relaxed);
            }
        }
    }
    CallNextHookEx(std::ptr::null_mut(), code, wparam, lparam)
}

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

pub fn start_scroll_listener() {
    if SCROLL_HOOK_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    thread::spawn(|| unsafe {
        let hook = SetWindowsHookExW(WH_MOUSE_LL, Some(mouse_hook_proc), std::ptr::null_mut(), 0);
        if hook.is_null() {
            SCROLL_HOOK_STARTED.store(false, Ordering::SeqCst);
            return;
        }
        let mut msg: MSG = std::mem::zeroed();
        while GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) > 0 {}
        let _ = UnhookWindowsHookEx(hook);
        SCROLL_HOOK_STARTED.store(false, Ordering::SeqCst);
    });
}

pub fn take_scroll_delta() -> i32 {
    SCROLL_DELTA.swap(0, Ordering::Relaxed)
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wheel_delta_to_step_handles_notches_and_high_res_deltas() {
        assert_eq!(wheel_delta_to_step((120i16 as u16 as u32) << 16), 1);
        assert_eq!(wheel_delta_to_step((-120i16 as u16 as u32) << 16), -1);
        assert_eq!(wheel_delta_to_step((30i16 as u16 as u32) << 16), 1);
        assert_eq!(wheel_delta_to_step((-30i16 as u16 as u32) << 16), -1);
        assert_eq!(wheel_delta_to_step((-360i16 as u16 as u32) << 16), -3);
        assert_eq!(wheel_delta_to_step(0), 0);
    }
}
