use super::{DisplayBounds, PointerSample};
use std::ffi::{c_char, c_void};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicI32, AtomicPtr, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, Instant};

#[repr(C)]
#[derive(Clone, Copy)]
struct CGPoint {
    x: f64,
    y: f64,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct CGSize {
    width: f64,
    height: f64,
}

#[repr(C)]
#[derive(Clone, Copy)]
struct CGRect {
    origin: CGPoint,
    size: CGSize,
}

const K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION: i32 = 0;
const K_CG_MOUSE_BUTTON_LEFT: u32 = 0;
const K_CG_MOUSE_BUTTON_RIGHT: u32 = 1;
const K_CG_SESSION_EVENT_TAP: u32 = 1;
const K_CG_HEAD_INSERT_EVENT_TAP: u32 = 0;
const K_CG_EVENT_TAP_OPTION_LISTEN_ONLY: u32 = 1;
const K_CG_EVENT_SCROLL_WHEEL: u32 = 22;
const K_CG_EVENT_KEY_DOWN: u32 = 10;
const K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT: u32 = 0xFFFF_FFFE;
const K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT: u32 = 0xFFFF_FFFF;
const K_CG_SCROLL_WHEEL_EVENT_DELTA_AXIS_1: u32 = 11;
const K_CG_SCROLL_WHEEL_EVENT_FIXED_PT_DELTA_AXIS_1: u32 = 93;
const K_CG_SCROLL_WHEEL_EVENT_POINT_DELTA_AXIS_1: u32 = 96;

type CGEventTapCallBack = extern "C" fn(
    proxy: *mut c_void,
    event_type: u32,
    event: *mut c_void,
    user_info: *mut c_void,
) -> *mut c_void;

#[link(name = "CoreGraphics", kind = "framework")]
extern "C" {
    fn CGEventCreate(source: *const c_void) -> *mut c_void;
    fn CGEventGetLocation(event: *const c_void) -> CGPoint;
    fn CGEventSourceButtonState(state_id: i32, button: u32) -> bool;
    fn CGEventSourceSecondsSinceLastEventType(state_id: i32, event_type: u32) -> f64;
    fn CGEventGetIntegerValueField(event: *const c_void, field: u32) -> i64;
    fn CGEventTapCreate(
        tap: u32,
        place: u32,
        options: u32,
        events_of_interest: u64,
        callback: CGEventTapCallBack,
        user_info: *mut c_void,
    ) -> *mut c_void;
    fn CGEventTapEnable(tap: *mut c_void, enable: bool);
    fn CGEventTapIsEnabled(tap: *mut c_void) -> bool;
    fn CGMainDisplayID() -> u32;
    fn CGGetActiveDisplayList(
        max_displays: u32,
        active_displays: *mut u32,
        display_count: *mut u32,
    ) -> i32;
    fn CGDisplayBounds(display: u32) -> CGRect;
    fn CGDisplayHideCursor(display: u32) -> i32;
    fn CGDisplayShowCursor(display: u32) -> i32;
}

#[link(name = "objc")]
extern "C" {
    fn objc_getClass(name: *const c_char) -> *mut c_void;
    fn sel_registerName(name: *const c_char) -> *mut c_void;
    fn objc_msgSend();
}

#[link(name = "CoreFoundation", kind = "framework")]
extern "C" {
    static kCFRunLoopCommonModes: *const c_void;
    fn CFRelease(cf: *const c_void);
    fn CFMachPortCreateRunLoopSource(
        allocator: *const c_void,
        port: *mut c_void,
        order: isize,
    ) -> *mut c_void;
    fn CFRunLoopGetCurrent() -> *mut c_void;
    fn CFRunLoopAddSource(rl: *mut c_void, source: *mut c_void, mode: *const c_void);
    fn CFRunLoopRun();
}

#[link(name = "ApplicationServices", kind = "framework")]
extern "C" {
    fn AXIsProcessTrusted() -> bool;
}

static CURSOR_HIDDEN: AtomicBool = AtomicBool::new(false);
static SCROLL_DELTA: AtomicI32 = AtomicI32::new(0);
static SCROLL_TAP_STARTED: AtomicBool = AtomicBool::new(false);
static SCROLL_TAP_PORT: AtomicPtr<c_void> = AtomicPtr::new(std::ptr::null_mut());
static SCROLL_MONITOR: OnceLock<Mutex<ScrollMonitor>> = OnceLock::new();
static APP_NAP_ACTIVITY: AtomicPtr<c_void> = AtomicPtr::new(std::ptr::null_mut());

struct ScrollFallbackTracker {
    prev_secs: f64,
    initialized: bool,
}

impl ScrollFallbackTracker {
    fn new() -> Self {
        Self {
            prev_secs: f64::INFINITY,
            initialized: false,
        }
    }

    fn observe(&mut self, secs: f64, allow_trigger: bool) -> i32 {
        if !secs.is_finite() || secs < 0.0 {
            return 0;
        }
        if !self.initialized {
            self.prev_secs = secs;
            self.initialized = true;
            return 0;
        }
        let fresh_scroll = secs < 0.12 && (secs + 0.005 < self.prev_secs || self.prev_secs >= 0.12);
        self.prev_secs = secs;
        if allow_trigger && fresh_scroll {
            1
        } else {
            0
        }
    }
}

struct ScrollMonitor {
    fallback: ScrollFallbackTracker,
    last_tap_event: Option<Instant>,
    last_tap_retry: Instant,
}

impl ScrollMonitor {
    fn new() -> Self {
        Self {
            fallback: ScrollFallbackTracker::new(),
            last_tap_event: None,
            last_tap_retry: Instant::now() - Duration::from_secs(10),
        }
    }
}

fn extract_scroll_step(line_delta: i64, point_delta: i64, fixed_pt_delta: i64) -> i32 {
    if line_delta != 0 {
        line_delta.clamp(-50, 50) as i32
    } else if point_delta != 0 {
        point_delta.clamp(-50, 50) as i32
    } else if fixed_pt_delta != 0 {
        fixed_pt_delta.signum() as i32
    } else {
        0
    }
}

// Verified against macOS 15 AppKit/Foundation headers:
// CanJoinAllSpaces (1<<0) | Stationary (1<<4) | IgnoresCycle (1<<6) | FullScreenAuxiliary (1<<8)
const NS_OVERLAY_COLLECTION_BEHAVIOR: usize = (1 << 0) | (1 << 4) | (1 << 6) | (1 << 8);
const NS_SCREEN_SAVER_WINDOW_LEVEL: isize = 1000;
const NS_ACTIVITY_USER_INITIATED_ALLOWING_IDLE_SYSTEM_SLEEP: u64 = 0x00FF_FFFF;

pub fn display_bounds_at(x: f64, y: f64) -> Option<DisplayBounds> {
    unsafe {
        let mut displays = [0u32; 16];
        let mut count: u32 = 0;
        let err = CGGetActiveDisplayList(displays.len() as u32, displays.as_mut_ptr(), &mut count);
        if err != 0 || count == 0 {
            return None;
        }
        let mut first: Option<DisplayBounds> = None;
        for &id in &displays[..count as usize] {
            let rect = CGDisplayBounds(id);
            let bounds = DisplayBounds {
                id,
                x: rect.origin.x,
                y: rect.origin.y,
                width: rect.size.width,
                height: rect.size.height,
            };
            if first.is_none() {
                first = Some(bounds);
            }
            if x >= bounds.x
                && x < bounds.x + bounds.width
                && y >= bounds.y
                && y < bounds.y + bounds.height
            {
                return Some(bounds);
            }
        }
        first
    }
}

/// Configure the native NSWindow so it floats over full-screen windows, joins all Spaces,
/// stays visible when unfocused, and passes all mouse events straight through.
/// Must be called on the main thread.
pub fn configure_overlay_window(ns_window: *mut c_void) {
    if ns_window.is_null() {
        return;
    }
    unsafe {
        let msg_usize: extern "C" fn(*mut c_void, *mut c_void, usize) =
            std::mem::transmute(objc_msgSend as *const ());
        let msg_isize: extern "C" fn(*mut c_void, *mut c_void, isize) =
            std::mem::transmute(objc_msgSend as *const ());
        let msg_bool: extern "C" fn(*mut c_void, *mut c_void, i8) =
            std::mem::transmute(objc_msgSend as *const ());
        let msg_void: extern "C" fn(*mut c_void, *mut c_void) =
            std::mem::transmute(objc_msgSend as *const ());

        msg_usize(
            ns_window,
            sel_registerName(b"setCollectionBehavior:\0".as_ptr() as *const c_char),
            NS_OVERLAY_COLLECTION_BEHAVIOR,
        );
        msg_isize(
            ns_window,
            sel_registerName(b"setLevel:\0".as_ptr() as *const c_char),
            NS_SCREEN_SAVER_WINDOW_LEVEL,
        );
        msg_bool(
            ns_window,
            sel_registerName(b"setHidesOnDeactivate:\0".as_ptr() as *const c_char),
            0,
        );
        msg_bool(
            ns_window,
            sel_registerName(b"setCanHide:\0".as_ptr() as *const c_char),
            0,
        );
        msg_bool(
            ns_window,
            sel_registerName(b"setIgnoresMouseEvents:\0".as_ptr() as *const c_char),
            1,
        );
        msg_void(
            ns_window,
            sel_registerName(b"orderFrontRegardless\0".as_ptr() as *const c_char),
        );
    }
}

/// Re-assert overlay z-order without stealing focus. Must be called on the main thread.
pub fn order_overlay_front(ns_window: *mut c_void) {
    if ns_window.is_null() {
        return;
    }
    unsafe {
        let msg_bool: extern "C" fn(*mut c_void, *mut c_void, i8) =
            std::mem::transmute(objc_msgSend as *const ());
        let msg_void: extern "C" fn(*mut c_void, *mut c_void) =
            std::mem::transmute(objc_msgSend as *const ());
        msg_bool(
            ns_window,
            sel_registerName(b"setIgnoresMouseEvents:\0".as_ptr() as *const c_char),
            1,
        );
        msg_void(
            ns_window,
            sel_registerName(b"orderFrontRegardless\0".as_ptr() as *const c_char),
        );
    }
}

/// Bring the app forward cleanly (needed when running as an Accessory/tray app).
pub fn activate_app() {
    unsafe {
        let cls = objc_getClass(b"NSApplication\0".as_ptr() as *const c_char);
        if cls.is_null() {
            return;
        }
        let msg_ptr: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let msg_bool: extern "C" fn(*mut c_void, *mut c_void, i8) =
            std::mem::transmute(objc_msgSend as *const ());
        let app = msg_ptr(
            cls,
            sel_registerName(b"sharedApplication\0".as_ptr() as *const c_char),
        );
        if !app.is_null() {
            msg_bool(
                app,
                sel_registerName(b"activateIgnoringOtherApps:\0".as_ptr() as *const c_char),
                1,
            );
        }
    }
}

/// Prevent macOS App Nap from throttling the unfocused overlay renderer while allowing system sleep.
pub fn disable_app_nap() {
    if !APP_NAP_ACTIVITY.load(Ordering::SeqCst).is_null() {
        return;
    }
    unsafe {
        let info_cls = objc_getClass(b"NSProcessInfo\0".as_ptr() as *const c_char);
        let str_cls = objc_getClass(b"NSString\0".as_ptr() as *const c_char);
        if info_cls.is_null() || str_cls.is_null() {
            return;
        }
        let msg_ptr: extern "C" fn(*mut c_void, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let msg_cstr: extern "C" fn(*mut c_void, *mut c_void, *const c_char) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());
        let msg_begin: extern "C" fn(*mut c_void, *mut c_void, u64, *mut c_void) -> *mut c_void =
            std::mem::transmute(objc_msgSend as *const ());

        let info = msg_ptr(
            info_cls,
            sel_registerName(b"processInfo\0".as_ptr() as *const c_char),
        );
        let reason = msg_cstr(
            str_cls,
            sel_registerName(b"stringWithUTF8String:\0".as_ptr() as *const c_char),
            b"PurrCursor desktop overlay animation\0".as_ptr() as *const c_char,
        );
        if info.is_null() || reason.is_null() {
            return;
        }
        let token = msg_begin(
            info,
            sel_registerName(b"beginActivityWithOptions:reason:\0".as_ptr() as *const c_char),
            NS_ACTIVITY_USER_INITIATED_ALLOWING_IDLE_SYSTEM_SLEEP,
            reason,
        );
        if !token.is_null() {
            let retained = msg_ptr(
                token,
                sel_registerName(b"retain\0".as_ptr() as *const c_char),
            );
            APP_NAP_ACTIVITY.store(retained, Ordering::SeqCst);
        }
    }
}

extern "C" fn scroll_callback(
    _proxy: *mut c_void,
    event_type: u32,
    event: *mut c_void,
    _user_info: *mut c_void,
) -> *mut c_void {
    if event_type == K_CG_EVENT_TAP_DISABLED_BY_TIMEOUT
        || event_type == K_CG_EVENT_TAP_DISABLED_BY_USER_INPUT
    {
        let tap = SCROLL_TAP_PORT.load(Ordering::Acquire);
        if !tap.is_null() {
            unsafe { CGEventTapEnable(tap, true) };
        }
        return event;
    }

    if event_type == K_CG_EVENT_SCROLL_WHEEL && !event.is_null() {
        let (line_dy, point_dy, fixed_dy) = unsafe {
            (
                CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_DELTA_AXIS_1),
                CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_POINT_DELTA_AXIS_1),
                CGEventGetIntegerValueField(event, K_CG_SCROLL_WHEEL_EVENT_FIXED_PT_DELTA_AXIS_1),
            )
        };
        let step = extract_scroll_step(line_dy, point_dy, fixed_dy);
        if step != 0 {
            SCROLL_DELTA.fetch_add(step, Ordering::Relaxed);
        }
    }
    event
}

pub fn start_scroll_listener() {
    if SCROLL_TAP_STARTED.swap(true, Ordering::SeqCst) {
        return;
    }
    thread::spawn(|| unsafe {
        let mask: u64 = 1u64 << K_CG_EVENT_SCROLL_WHEEL;
        let tap = CGEventTapCreate(
            K_CG_SESSION_EVENT_TAP,
            K_CG_HEAD_INSERT_EVENT_TAP,
            K_CG_EVENT_TAP_OPTION_LISTEN_ONLY,
            mask,
            scroll_callback,
            std::ptr::null_mut(),
        );
        if tap.is_null() {
            // Gracefully no-op if Accessibility permission isn't granted
            SCROLL_TAP_STARTED.store(false, Ordering::SeqCst);
            return;
        }
        let source = CFMachPortCreateRunLoopSource(std::ptr::null(), tap, 0);
        if source.is_null() {
            CFRelease(tap);
            SCROLL_TAP_STARTED.store(false, Ordering::SeqCst);
            return;
        }
        SCROLL_TAP_PORT.store(tap, Ordering::Release);
        let rl = CFRunLoopGetCurrent();
        CFRunLoopAddSource(rl, source, kCFRunLoopCommonModes);
        CGEventTapEnable(tap, true);
        CFRunLoopRun();
        SCROLL_TAP_PORT.store(std::ptr::null_mut(), Ordering::Release);
        SCROLL_TAP_STARTED.store(false, Ordering::SeqCst);
        CFRelease(source);
        CFRelease(tap);
    });
}

pub fn take_scroll_delta() -> i32 {
    let tap = SCROLL_TAP_PORT.load(Ordering::Acquire);
    if !tap.is_null() && unsafe { !CGEventTapIsEnabled(tap) } {
        unsafe { CGEventTapEnable(tap, true) };
    }

    let tap_delta = SCROLL_DELTA.swap(0, Ordering::Relaxed);
    let secs = unsafe {
        CGEventSourceSecondsSinceLastEventType(
            K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION,
            K_CG_EVENT_SCROLL_WHEEL,
        )
    };

    let monitor = SCROLL_MONITOR.get_or_init(|| Mutex::new(ScrollMonitor::new()));
    let Ok(mut mon) = monitor.lock() else {
        return tap_delta;
    };

    if tap_delta != 0 {
        mon.last_tap_event = Some(Instant::now());
        mon.fallback.observe(secs, false);
        return tap_delta;
    }

    if tap.is_null()
        && accessibility_trusted()
        && mon.last_tap_retry.elapsed() >= Duration::from_secs(2)
    {
        mon.last_tap_retry = Instant::now();
        start_scroll_listener();
    }

    let allow_fallback = tap.is_null()
        || mon
            .last_tap_event
            .map(|t| t.elapsed() > Duration::from_millis(200))
            .unwrap_or(true);
    let fb = mon.fallback.observe(secs, allow_fallback);
    if fb != 0 && !tap.is_null() {
        unsafe { CGEventTapEnable(tap, true) };
    }
    fb
}

/// Privacy-safe typing check: reads ONLY elapsed time since last keyDown, never key contents.
pub fn is_typing_recently() -> bool {
    let secs = unsafe {
        CGEventSourceSecondsSinceLastEventType(
            K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION,
            K_CG_EVENT_KEY_DOWN,
        )
    };
    secs >= 0.0 && secs < 0.35
}

pub fn sample_pointer() -> Option<PointerSample> {
    unsafe {
        let ev = CGEventCreate(std::ptr::null());
        if ev.is_null() {
            return None;
        }
        let loc = CGEventGetLocation(ev);
        CFRelease(ev);

        let left_down = CGEventSourceButtonState(
            K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION,
            K_CG_MOUSE_BUTTON_LEFT,
        );
        let right_down = CGEventSourceButtonState(
            K_CG_EVENT_SOURCE_STATE_COMBINED_SESSION,
            K_CG_MOUSE_BUTTON_RIGHT,
        );

        Some(PointerSample {
            x: loc.x,
            y: loc.y,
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
        let display = CGMainDisplayID();
        if hidden {
            let _ = CGDisplayHideCursor(display);
        } else {
            let _ = CGDisplayShowCursor(display);
        }
    }
    CURSOR_HIDDEN.store(hidden, Ordering::SeqCst);
}

pub fn is_wayland() -> bool {
    false
}

pub fn accessibility_trusted() -> bool {
    unsafe { AXIsProcessTrusted() }
}

pub fn open_accessibility_settings() -> Result<(), String> {
    Command::new("open")
        .arg("x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility")
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extract_scroll_step_prefers_line_then_point_then_fixed_pt() {
        assert_eq!(extract_scroll_step(3, 40, 120), 3);
        assert_eq!(extract_scroll_step(120, 40, 120), 50);
        assert_eq!(extract_scroll_step(-120, -40, -120), -50);
        assert_eq!(extract_scroll_step(0, -12, -100), -12);
        assert_eq!(extract_scroll_step(0, 80, 100), 50);
        assert_eq!(extract_scroll_step(0, 0, -512), -1);
        assert_eq!(extract_scroll_step(0, 0, 512), 1);
        assert_eq!(extract_scroll_step(0, 0, 0), 0);
    }

    #[test]
    fn scroll_fallback_tracker_detects_fresh_scrolls_only_after_init() {
        let mut tracker = ScrollFallbackTracker::new();
        // Ignores invalid values
        assert_eq!(tracker.observe(-1.0, true), 0);
        assert_eq!(tracker.observe(f64::NAN, true), 0);
        // First valid value initializes without spurious trigger
        assert_eq!(tracker.observe(0.01, true), 0);
        // Aging upward does not trigger
        assert_eq!(tracker.observe(0.05, true), 0);
        assert_eq!(tracker.observe(0.20, true), 0);
        // Fresh drop below 0.12 triggers
        assert_eq!(tracker.observe(0.03, true), 1);
        // Another fresh scroll right after while still < 0.12 triggers
        assert_eq!(tracker.observe(0.06, true), 0);
        assert_eq!(tracker.observe(0.01, true), 1);
        // Respects allow_trigger = false while updating baseline
        assert_eq!(tracker.observe(0.30, true), 0);
        assert_eq!(tracker.observe(0.01, false), 0);
        assert_eq!(tracker.observe(0.04, true), 0);
    }
}
