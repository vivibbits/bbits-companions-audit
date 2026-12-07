//! Desktop pet OS signals (cursor position, visible window frames, fullscreen state).
//!
//! Privacy rule: rects only — never read or log window titles (`GetWindowTextW`)
//! or executable/process image names; window geometry is never persisted to disk
//! and never transmitted off-device.

use std::sync::{Condvar, Mutex};
#[cfg(target_os = "windows")]
use std::time::{Duration, Instant};

#[cfg(target_os = "windows")]
use tauri::{Emitter, Manager};

#[cfg(target_os = "windows")]
const CURSOR_POLL: Duration = Duration::from_millis(33);
#[cfg(target_os = "windows")]
const WINDOWS_PERCH_POLL: Duration = Duration::from_millis(200);
#[cfg(target_os = "windows")]
const FULLSCREEN_ONLY_POLL: Duration = Duration::from_millis(500);

const MIN_WINDOW_WIDTH_PX: i64 = 200;
const MIN_WINDOW_HEIGHT_PX: i64 = 100;
const MAX_WINDOWS: usize = 40;
const FULLSCREEN_TOLERANCE_PX: i32 = 2;

const SHELL_CLASS_NAMES: &[&str] = &[
    "Shell_TrayWnd",
    "Shell_SecondaryTrayWnd",
    "Progman",
    "WorkerW",
];

#[derive(Default)]
struct PetControl {
    enabled: bool,
    perch: bool,
    /// Bumped whenever active perch transitions from off to on so the windows
    /// thread wakes and emits an initial snapshot immediately.
    perch_activation_seq: u64,
}

/// Shared state controlling the desktop pet OS signal threads.
///
/// Both cursor and window polling threads sleep on `cvar` whenever `enabled`
/// is `false`, consuming zero CPU while idle.
#[derive(Default)]
pub struct DesktopPetState {
    control: Mutex<PetControl>,
    cvar: Condvar,
}

#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct CursorPayload {
    pub x: f64,
    pub y: f64,
    /// Any mouse button is held, anywhere on screen (used to close the pet
    /// menu on clicks that land in other apps through the click-through overlay).
    pub pressed: bool,
}

#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct WindowRect {
    pub id: u64,
    pub x: f64,
    pub y: f64,
    pub w: f64,
    pub h: f64,
    pub z: usize,
    pub focused: bool,
}

#[derive(serde::Serialize, Clone, Debug, PartialEq)]
pub struct WindowsPayload {
    pub windows: Vec<WindowRect>,
    pub fullscreen: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RawRect {
    pub left: i32,
    pub top: i32,
    pub right: i32,
    pub bottom: i32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct WindowFilterFlags {
    pub visible: bool,
    pub iconic: bool,
    pub cloaked: u32,
    pub tool_window: bool,
    pub no_activate: bool,
    pub same_process: bool,
    pub shell_class: bool,
    pub zero_alpha: bool,
}

/// Enables or disables desktop pet OS signals (`desktop-pet-cursor`,
/// `desktop-pet-windows`) for the `companion` window.
///
/// When `enabled` is `false`, all polling threads sleep on a condvar with zero
/// polling and zero emits. When `perch` is `true` (and `enabled` is `true`),
/// visible top-level window enumeration is active and emits an initial snapshot
/// immediately on transition. Idempotent.
#[tauri::command]
pub fn desktop_pet_enable(enabled: bool, perch: bool, state: tauri::State<'_, DesktopPetState>) {
    let mut guard = state.control.lock().unwrap_or_else(|e| e.into_inner());
    if guard.enabled == enabled && guard.perch == perch {
        return;
    }

    let was_active_perch = guard.enabled && guard.perch;
    let is_active_perch = enabled && perch;
    guard.enabled = enabled;
    guard.perch = perch;

    if !was_active_perch && is_active_perch {
        guard.perch_activation_seq = guard.perch_activation_seq.wrapping_add(1);
    }

    state.cvar.notify_all();
}

/// Converts a physical screen-space cursor position to physical pixels relative
/// to the `companion` window's top-left corner.
pub fn to_relative_cursor(
    cursor_x: f64,
    cursor_y: f64,
    origin_x: i32,
    origin_y: i32,
) -> CursorPayload {
    CursorPayload {
        x: cursor_x - origin_x as f64,
        y: cursor_y - origin_y as f64,
        pressed: false,
    }
}

#[cfg(target_os = "windows")]
fn any_mouse_button_down() -> bool {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_LBUTTON, VK_MBUTTON, VK_RBUTTON,
    };
    // High bit set = key currently down.
    unsafe {
        [VK_LBUTTON, VK_RBUTTON, VK_MBUTTON]
            .iter()
            .any(|&vk| (GetAsyncKeyState(vk as i32) as u16) & 0x8000 != 0)
    }
}

/// Converts a physical screen-space window frame rect into a relative
/// `WindowRect`, rejecting empty rects and windows smaller than 200x100 px.
pub fn to_relative_window_rect(
    id: u64,
    frame: RawRect,
    origin_x: i32,
    origin_y: i32,
    z: usize,
    focused: bool,
) -> Option<WindowRect> {
    if frame.right <= frame.left || frame.bottom <= frame.top {
        return None;
    }
    let width = frame.right as i64 - frame.left as i64;
    let height = frame.bottom as i64 - frame.top as i64;
    if width < MIN_WINDOW_WIDTH_PX || height < MIN_WINDOW_HEIGHT_PX {
        return None;
    }
    Some(WindowRect {
        id,
        x: (frame.left as i64 - origin_x as i64) as f64,
        y: (frame.top as i64 - origin_y as i64) as f64,
        w: width as f64,
        h: height as f64,
        z,
        focused,
    })
}

/// Returns `true` if `units` (UTF-16 class name from `GetClassNameW`) matches
/// a known Windows shell/desktop class that must never appear in perch lists.
pub fn is_shell_class_utf16(units: &[u16]) -> bool {
    SHELL_CLASS_NAMES.iter().any(|&name| {
        let mut expected = name.encode_utf16();
        let mut actual = units.iter().copied();
        loop {
            match (expected.next(), actual.next()) {
                (None, None) => return true,
                (Some(e), Some(a)) => {
                    let e_ascii = u8::try_from(e).ok().map(|b| b.to_ascii_lowercase());
                    let a_ascii = u8::try_from(a).ok().map(|b| b.to_ascii_lowercase());
                    match (e_ascii, a_ascii) {
                        (Some(eb), Some(ab)) if eb == ab => {}
                        _ if e == a => {}
                        _ => return false,
                    }
                }
                _ => return false,
            }
        }
    })
}

/// Returns `true` if a candidate window should be excluded by visibility,
/// cloaking, style, ownership, shell class, or zero-alpha checks.
pub fn should_skip_window(flags: WindowFilterFlags) -> bool {
    !flags.visible
        || flags.iconic
        || flags.cloaked != 0
        || flags.tool_window
        || flags.no_activate
        || flags.same_process
        || flags.shell_class
        || flags.zero_alpha
}

/// Returns `true` when `frame` covers the entire `monitor` rect within
/// `tolerance_px` on each edge.
pub fn frame_covers_monitor(frame: RawRect, monitor: RawRect, tolerance_px: i32) -> bool {
    if frame.right <= frame.left
        || frame.bottom <= frame.top
        || monitor.right <= monitor.left
        || monitor.bottom <= monitor.top
    {
        return false;
    }

    let tol = tolerance_px as i64;
    (frame.left as i64) <= (monitor.left as i64) + tol
        && (frame.top as i64) <= (monitor.top as i64) + tol
        && (frame.right as i64) >= (monitor.right as i64) - tol
        && (frame.bottom as i64) >= (monitor.bottom as i64) - tol
}

/// Compares two `WindowsPayload` snapshots using rounded coordinates, window
/// order/identity, focus state, and `fullscreen` flag.
pub fn windows_payload_changed(prev: Option<&WindowsPayload>, next: &WindowsPayload) -> bool {
    let Some(prev) = prev else {
        return true;
    };
    if prev.fullscreen != next.fullscreen || prev.windows.len() != next.windows.len() {
        return true;
    }
    prev.windows.iter().zip(next.windows.iter()).any(|(a, b)| {
        a.id != b.id
            || a.z != b.z
            || a.focused != b.focused
            || (a.x.round() as i64) != (b.x.round() as i64)
            || (a.y.round() as i64) != (b.y.round() as i64)
            || (a.w.round() as i64) != (b.w.round() as i64)
            || (a.h.round() as i64) != (b.h.round() as i64)
    })
}

/// Starts the background cursor and window/fullscreen threads on Windows.
#[cfg(target_os = "windows")]
pub fn start_threads(app_handle: tauri::AppHandle) {
    let cursor_app = app_handle.clone();
    std::thread::spawn(move || run_cursor_thread(cursor_app));

    std::thread::spawn(move || run_windows_thread(app_handle));
}

#[cfg(target_os = "windows")]
fn run_cursor_thread(app_handle: tauri::AppHandle) {
    let mut last_rel: Option<(f64, f64, bool)> = None;
    let mut last_emit = Instant::now() - CURSOR_POLL;

    loop {
        let state = app_handle.state::<DesktopPetState>();
        {
            let mut guard = state.control.lock().unwrap_or_else(|e| e.into_inner());
            while !guard.enabled {
                last_rel = None;
                guard = state.cvar.wait(guard).unwrap_or_else(|e| e.into_inner());
            }
        }

        let since_emit = last_emit.elapsed();
        if since_emit >= CURSOR_POLL {
            if let Some(orb) = app_handle.get_webview_window("companion") {
                let visible =
                    orb.is_visible().unwrap_or(false) && !orb.is_minimized().unwrap_or(false);
                if visible {
                    if let (Ok(cursor), Ok(origin)) =
                        (app_handle.cursor_position(), orb.outer_position())
                    {
                        let mut payload =
                            to_relative_cursor(cursor.x, cursor.y, origin.x, origin.y);
                        payload.pressed = any_mouse_button_down();
                        if last_rel != Some((payload.x, payload.y, payload.pressed))
                            && app_handle
                                .emit_to("companion", "desktop-pet-cursor", &payload)
                                .is_ok()
                        {
                            last_rel = Some((payload.x, payload.y, payload.pressed));
                            last_emit = Instant::now();
                        }
                    }
                } else {
                    last_rel = None;
                }
            } else {
                last_rel = None;
            }
        }

        let wait_for = CURSOR_POLL
            .checked_sub(last_emit.elapsed())
            .filter(|d| !d.is_zero())
            .unwrap_or(CURSOR_POLL);

        let guard = state.control.lock().unwrap_or_else(|e| e.into_inner());
        if guard.enabled {
            let _ = state.cvar.wait_timeout(guard, wait_for);
        }
    }
}

#[cfg(target_os = "windows")]
fn run_windows_thread(app_handle: tauri::AppHandle) {
    let mut last_payload: Option<WindowsPayload> = None;
    let mut last_fullscreen: Option<bool> = None;
    let mut seen_perch_seq: u64 = 0;

    loop {
        let state = app_handle.state::<DesktopPetState>();
        let (perch, perch_seq) = {
            let mut guard = state.control.lock().unwrap_or_else(|e| e.into_inner());
            while !guard.enabled {
                last_payload = None;
                last_fullscreen = None;
                guard = state.cvar.wait(guard).unwrap_or_else(|e| e.into_inner());
            }
            (guard.perch, guard.perch_activation_seq)
        };

        if perch {
            let force_emit = seen_perch_seq != perch_seq;
            if let Some(orb) = app_handle.get_webview_window("companion") {
                if let Ok(origin) = orb.outer_position() {
                    let payload = collect_windows_and_fullscreen(origin.x, origin.y);
                    if force_emit || windows_payload_changed(last_payload.as_ref(), &payload) {
                        if app_handle
                            .emit_to("companion", "desktop-pet-windows", &payload)
                            .is_ok()
                        {
                            last_fullscreen = Some(payload.fullscreen);
                            last_payload = Some(payload);
                            seen_perch_seq = perch_seq;
                        }
                    } else {
                        last_fullscreen = Some(payload.fullscreen);
                    }
                }
            }
        } else {
            // Perch is off: never invoke EnumWindows; only check fullscreen cheaply.
            last_payload = None;
            let fullscreen = detect_fullscreen();
            if last_fullscreen != Some(fullscreen) {
                let payload = WindowsPayload {
                    windows: Vec::new(),
                    fullscreen,
                };
                if app_handle
                    .emit_to("companion", "desktop-pet-windows", &payload)
                    .is_ok()
                {
                    last_fullscreen = Some(fullscreen);
                }
            }
        }

        let wait_duration = if perch {
            WINDOWS_PERCH_POLL
        } else {
            FULLSCREEN_ONLY_POLL
        };
        let guard = state.control.lock().unwrap_or_else(|e| e.into_inner());
        if guard.enabled && guard.perch == perch && guard.perch_activation_seq == perch_seq {
            let _ = state.cvar.wait_timeout(guard, wait_duration);
        }
    }
}

#[cfg(target_os = "windows")]
fn collect_windows_and_fullscreen(origin_x: i32, origin_y: i32) -> WindowsPayload {
    let windows = unsafe { enumerate_visible_windows(origin_x, origin_y) };
    let fullscreen = detect_fullscreen();
    WindowsPayload {
        windows,
        fullscreen,
    }
}

#[cfg(target_os = "windows")]
fn detect_fullscreen() -> bool {
    unsafe { detect_fullscreen_win32() }
}

#[cfg(target_os = "windows")]
struct EnumContext {
    current_pid: u32,
    foreground_hwnd: windows_sys::Win32::Foundation::HWND,
    desktop_hwnd: windows_sys::Win32::Foundation::HWND,
    shell_hwnd: windows_sys::Win32::Foundation::HWND,
    origin_x: i32,
    origin_y: i32,
    windows: Vec<WindowRect>,
}

#[cfg(target_os = "windows")]
unsafe fn enumerate_visible_windows(origin_x: i32, origin_y: i32) -> Vec<WindowRect> {
    use windows_sys::Win32::Foundation::LPARAM;
    use windows_sys::Win32::System::Threading::GetCurrentProcessId;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnumWindows, GetDesktopWindow, GetForegroundWindow, GetShellWindow,
    };

    let mut ctx = EnumContext {
        current_pid: GetCurrentProcessId(),
        foreground_hwnd: GetForegroundWindow(),
        desktop_hwnd: GetDesktopWindow(),
        shell_hwnd: GetShellWindow(),
        origin_x,
        origin_y,
        windows: Vec::with_capacity(MAX_WINDOWS),
    };

    let _ = EnumWindows(
        Some(enum_windows_proc),
        &mut ctx as *mut EnumContext as LPARAM,
    );
    ctx.windows
}

#[cfg(target_os = "windows")]
unsafe extern "system" fn enum_windows_proc(
    hwnd: windows_sys::Win32::Foundation::HWND,
    lparam: windows_sys::Win32::Foundation::LPARAM,
) -> windows_sys::Win32::Foundation::BOOL {
    use core::ffi::c_void;
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::Graphics::Dwm::{
        DwmGetWindowAttribute, DWMWA_CLOAKED, DWMWA_EXTENDED_FRAME_BOUNDS,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetLayeredWindowAttributes, GetWindowLongPtrW, GetWindowThreadProcessId,
        IsIconic, IsWindowVisible, GWL_EXSTYLE, LWA_ALPHA, WS_EX_LAYERED, WS_EX_NOACTIVATE,
        WS_EX_TOOLWINDOW,
    };

    if lparam == 0 {
        return 0;
    }
    let ctx = &mut *(lparam as *mut EnumContext);
    if ctx.windows.len() >= MAX_WINDOWS {
        return 0;
    }
    if hwnd.is_null() || hwnd == ctx.desktop_hwnd || hwnd == ctx.shell_hwnd {
        return 1;
    }

    let visible = IsWindowVisible(hwnd) != 0;
    let iconic = IsIconic(hwnd) != 0;
    let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as usize;
    let tool_window = (ex_style & (WS_EX_TOOLWINDOW as usize)) != 0;
    let no_activate = (ex_style & (WS_EX_NOACTIVATE as usize)) != 0;

    let mut zero_alpha = false;
    if (ex_style & (WS_EX_LAYERED as usize)) != 0 {
        let mut alpha: u8 = 255;
        let mut flags: u32 = 0;
        if GetLayeredWindowAttributes(hwnd, std::ptr::null_mut(), &mut alpha, &mut flags) != 0
            && (flags & LWA_ALPHA) != 0
            && alpha == 0
        {
            zero_alpha = true;
        }
    }

    let mut pid: u32 = 0;
    let _ = GetWindowThreadProcessId(hwnd, &mut pid);
    let same_process = pid == 0 || pid == ctx.current_pid;

    if !visible || iconic || tool_window || no_activate || same_process || zero_alpha {
        return 1;
    }

    let mut cloaked: u32 = 0;
    let cloak_hr = DwmGetWindowAttribute(
        hwnd,
        DWMWA_CLOAKED as u32,
        &mut cloaked as *mut u32 as *mut c_void,
        std::mem::size_of::<u32>() as u32,
    );
    if cloak_hr < 0 || cloaked != 0 {
        return 1;
    }

    let mut class_buf = [0u16; 128];
    let class_len = GetClassNameW(hwnd, class_buf.as_mut_ptr(), class_buf.len() as i32);
    if class_len <= 0 {
        return 1;
    }
    let shell_class = is_shell_class_utf16(&class_buf[..(class_len as usize).min(class_buf.len())]);

    if should_skip_window(WindowFilterFlags {
        visible,
        iconic,
        cloaked,
        tool_window,
        no_activate,
        same_process,
        shell_class,
        zero_alpha,
    }) {
        return 1;
    }

    let mut rect = RECT {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
    };
    let rect_hr = DwmGetWindowAttribute(
        hwnd,
        DWMWA_EXTENDED_FRAME_BOUNDS as u32,
        &mut rect as *mut RECT as *mut c_void,
        std::mem::size_of::<RECT>() as u32,
    );
    if rect_hr < 0 {
        return 1;
    }

    let z = ctx.windows.len();
    let focused = !ctx.foreground_hwnd.is_null() && hwnd == ctx.foreground_hwnd;
    if let Some(win_rect) = to_relative_window_rect(
        hwnd as usize as u64,
        RawRect {
            left: rect.left,
            top: rect.top,
            right: rect.right,
            bottom: rect.bottom,
        },
        ctx.origin_x,
        ctx.origin_y,
        z,
        focused,
    ) {
        ctx.windows.push(win_rect);
        if ctx.windows.len() >= MAX_WINDOWS {
            return 0;
        }
    }

    1
}

#[cfg(target_os = "windows")]
unsafe fn detect_fullscreen_win32() -> bool {
    use core::ffi::c_void;
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_EXTENDED_FRAME_BOUNDS};
    use windows_sys::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows_sys::Win32::System::Threading::GetCurrentProcessId;
    use windows_sys::Win32::UI::Shell::{
        SHQueryUserNotificationState, QUERY_USER_NOTIFICATION_STATE,
        QUNS_PRESENTATION_MODE, QUNS_RUNNING_D3D_FULL_SCREEN,
    };
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetDesktopWindow, GetForegroundWindow, GetShellWindow,
        GetWindowLongPtrW, GetWindowThreadProcessId, IsIconic, IsWindowVisible, GWL_EXSTYLE,
        WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW,
    };

    let mut qstate: QUERY_USER_NOTIFICATION_STATE = 0;
    if SHQueryUserNotificationState(&mut qstate) >= 0
        // QUNS_BUSY is deliberately NOT used: Windows reports it on ordinary desktops
        // (it read "busy" while the owner was simply working), which hid the pet always.
        && matches!(
            qstate,
            QUNS_RUNNING_D3D_FULL_SCREEN | QUNS_PRESENTATION_MODE
        )
    {
        return true;
    }

    let fg = GetForegroundWindow();
    if fg.is_null() || fg == GetDesktopWindow() || fg == GetShellWindow() {
        return false;
    }
    if IsWindowVisible(fg) == 0 || IsIconic(fg) != 0 {
        return false;
    }

    let mut pid: u32 = 0;
    let _ = GetWindowThreadProcessId(fg, &mut pid);
    if pid == 0 || pid == GetCurrentProcessId() {
        return false;
    }

    // Other desktop pets / widgets use transparent full-monitor overlays (layered,
    // tool or no-activate windows). Clicking one makes it foreground and it "covers"
    // the monitor, which used to hide Little Vivi until the user clicked elsewhere.
    // Real fullscreen games/videos are not such overlays.
    let ex_style = GetWindowLongPtrW(fg, GWL_EXSTYLE) as usize;
    if ex_style & ((WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) as usize) != 0 {
        return false;
    }

    let mut class_buf = [0u16; 128];
    let class_len = GetClassNameW(fg, class_buf.as_mut_ptr(), class_buf.len() as i32);
    if class_len > 0
        && is_shell_class_utf16(&class_buf[..(class_len as usize).min(class_buf.len())])
    {
        return false;
    }

    let mut frame = RECT {
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
    };
    let hr = DwmGetWindowAttribute(
        fg,
        DWMWA_EXTENDED_FRAME_BOUNDS as u32,
        &mut frame as *mut RECT as *mut c_void,
        std::mem::size_of::<RECT>() as u32,
    );
    if hr < 0 {
        return false;
    }

    let hmon = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
    if hmon.is_null() {
        return false;
    }
    let mut mi = MONITORINFO {
        cbSize: std::mem::size_of::<MONITORINFO>() as u32,
        rcMonitor: RECT {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        },
        rcWork: RECT {
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
        },
        dwFlags: 0,
    };
    if GetMonitorInfoW(hmon, &mut mi) == 0 {
        return false;
    }

    frame_covers_monitor(
        RawRect {
            left: frame.left,
            top: frame.top,
            right: frame.right,
            bottom: frame.bottom,
        },
        RawRect {
            left: mi.rcMonitor.left,
            top: mi.rcMonitor.top,
            right: mi.rcMonitor.right,
            bottom: mi.rcMonitor.bottom,
        },
        FULLSCREEN_TOLERANCE_PX,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn utf16(s: &str) -> Vec<u16> {
        s.encode_utf16().collect()
    }

    #[test]
    fn cursor_relative_conversion_handles_negative_and_multi_monitor_origins() {
        assert_eq!(
            to_relative_cursor(100.0, 200.0, 0, 0),
            CursorPayload { x: 100.0, y: 200.0, pressed: false }
        );
        assert_eq!(
            to_relative_cursor(-50.0, 120.0, 100, 200),
            CursorPayload { x: -150.0, y: -80.0, pressed: false }
        );
        assert_eq!(
            to_relative_cursor(500.0, 400.0, -1920, -120),
            CursorPayload {
                x: 2420.0,
                y: 520.0,
                pressed: false,
            }
        );
    }

    #[test]
    fn window_rect_relative_conversion_and_size_filter() {
        let valid = to_relative_window_rect(
            123456,
            RawRect {
                left: 100,
                top: 80,
                right: 1000,
                bottom: 680,
            },
            0,
            0,
            0,
            false,
        );
        assert_eq!(
            valid,
            Some(WindowRect {
                id: 123456,
                x: 100.0,
                y: 80.0,
                w: 900.0,
                h: 600.0,
                z: 0,
                focused: false,
            })
        );

        let shifted = to_relative_window_rect(
            42,
            RawRect {
                left: 100,
                top: 80,
                right: 300,
                bottom: 180,
            },
            -1920,
            40,
            2,
            true,
        );
        assert_eq!(
            shifted,
            Some(WindowRect {
                id: 42,
                x: 2020.0,
                y: 40.0,
                w: 200.0,
                h: 100.0,
                z: 2,
                focused: true,
            })
        );

        assert_eq!(
            to_relative_window_rect(
                1,
                RawRect {
                    left: 0,
                    top: 0,
                    right: 199,
                    bottom: 100
                },
                0,
                0,
                0,
                false
            ),
            None
        );
        assert_eq!(
            to_relative_window_rect(
                2,
                RawRect {
                    left: 0,
                    top: 0,
                    right: 200,
                    bottom: 99
                },
                0,
                0,
                0,
                false
            ),
            None
        );
        assert_eq!(
            to_relative_window_rect(
                3,
                RawRect {
                    left: 500,
                    top: 500,
                    right: 500,
                    bottom: 800
                },
                0,
                0,
                0,
                false
            ),
            None
        );
    }

    #[test]
    fn shell_class_matching_filters_desktop_and_taskbar() {
        assert!(is_shell_class_utf16(&utf16("Shell_TrayWnd")));
        assert!(is_shell_class_utf16(&utf16("Shell_SecondaryTrayWnd")));
        assert!(is_shell_class_utf16(&utf16("Progman")));
        assert!(is_shell_class_utf16(&utf16("WorkerW")));
        assert!(is_shell_class_utf16(&utf16("workerw")));

        assert!(!is_shell_class_utf16(&utf16("Chrome_WidgetWin_1")));
        assert!(!is_shell_class_utf16(&utf16("Shell_TrayWndExtra")));
        assert!(!is_shell_class_utf16(&[]));
    }

    #[test]
    fn window_filter_predicate_rejects_every_excluded_flag() {
        let base = WindowFilterFlags {
            visible: true,
            iconic: false,
            cloaked: 0,
            tool_window: false,
            no_activate: false,
            same_process: false,
            shell_class: false,
            zero_alpha: false,
        };
        assert!(!should_skip_window(base));
        assert!(should_skip_window(WindowFilterFlags {
            visible: false,
            ..base
        }));
        assert!(should_skip_window(WindowFilterFlags {
            iconic: true,
            ..base
        }));
        assert!(should_skip_window(WindowFilterFlags { cloaked: 1, ..base }));
        assert!(should_skip_window(WindowFilterFlags {
            tool_window: true,
            ..base
        }));
        assert!(should_skip_window(WindowFilterFlags {
            no_activate: true,
            ..base
        }));
        assert!(should_skip_window(WindowFilterFlags {
            same_process: true,
            ..base
        }));
        assert!(should_skip_window(WindowFilterFlags {
            shell_class: true,
            ..base
        }));
        assert!(should_skip_window(WindowFilterFlags {
            zero_alpha: true,
            ..base
        }));
    }

    #[test]
    fn fullscreen_containment_respects_two_pixel_tolerance() {
        let monitor = RawRect {
            left: 0,
            top: 0,
            right: 1920,
            bottom: 1080,
        };
        assert!(frame_covers_monitor(monitor, monitor, 2));
        assert!(frame_covers_monitor(
            RawRect {
                left: 2,
                top: 2,
                right: 1918,
                bottom: 1078
            },
            monitor,
            2
        ));
        assert!(frame_covers_monitor(
            RawRect {
                left: -8,
                top: -8,
                right: 1928,
                bottom: 1088
            },
            monitor,
            2
        ));
        // Maximized window with taskbar at bottom (1032 < 1078)
        assert!(!frame_covers_monitor(
            RawRect {
                left: 0,
                top: 0,
                right: 1920,
                bottom: 1032
            },
            monitor,
            2
        ));
        // 3 px short on one edge
        assert!(!frame_covers_monitor(
            RawRect {
                left: 3,
                top: 0,
                right: 1920,
                bottom: 1080
            },
            monitor,
            2
        ));
        // Empty monitor
        assert!(!frame_covers_monitor(
            monitor,
            RawRect {
                left: 0,
                top: 0,
                right: 0,
                bottom: 0
            },
            2
        ));
    }

    #[test]
    fn windows_payload_diff_compares_rounded_rects_order_focus_and_fullscreen() {
        let a = WindowsPayload {
            windows: vec![WindowRect {
                id: 10,
                x: 100.2,
                y: 80.4,
                w: 900.1,
                h: 600.4,
                z: 0,
                focused: true,
            }],
            fullscreen: false,
        };
        assert!(windows_payload_changed(None, &a));
        assert!(!windows_payload_changed(Some(&a), &a));

        let subpixel_same = WindowsPayload {
            windows: vec![WindowRect {
                id: 10,
                x: 100.4,
                y: 79.6,
                w: 899.7,
                h: 600.2,
                z: 0,
                focused: true,
            }],
            fullscreen: false,
        };
        assert!(!windows_payload_changed(Some(&a), &subpixel_same));

        let moved = WindowsPayload {
            windows: vec![WindowRect {
                id: 10,
                x: 101.0,
                y: 80.0,
                w: 900.0,
                h: 600.0,
                z: 0,
                focused: true,
            }],
            fullscreen: false,
        };
        assert!(windows_payload_changed(Some(&a), &moved));

        let focus_changed = WindowsPayload {
            windows: vec![WindowRect {
                focused: false,
                ..a.windows[0].clone()
            }],
            fullscreen: false,
        };
        assert!(windows_payload_changed(Some(&a), &focus_changed));

        let fs_changed = WindowsPayload {
            windows: a.windows.clone(),
            fullscreen: true,
        };
        assert!(windows_payload_changed(Some(&a), &fs_changed));

        let two = WindowsPayload {
            windows: vec![
                WindowRect {
                    id: 10,
                    x: 0.0,
                    y: 0.0,
                    w: 300.0,
                    h: 200.0,
                    z: 0,
                    focused: true,
                },
                WindowRect {
                    id: 20,
                    x: 100.0,
                    y: 100.0,
                    w: 300.0,
                    h: 200.0,
                    z: 1,
                    focused: false,
                },
            ],
            fullscreen: false,
        };
        let reordered = WindowsPayload {
            windows: vec![
                WindowRect {
                    z: 0,
                    ..two.windows[1].clone()
                },
                WindowRect {
                    z: 1,
                    ..two.windows[0].clone()
                },
            ],
            fullscreen: false,
        };
        assert!(windows_payload_changed(Some(&two), &reordered));
    }
}

#[cfg(target_os = "windows")]
pub(crate) fn taskbar_blocks_cursor(x: f64, y: f64) -> bool {
    use windows_sys::Win32::{
        Foundation::{POINT, RECT},
        Graphics::Gdi::{GetMonitorInfoW, MonitorFromPoint, MONITORINFO, MONITOR_DEFAULTTONULL},
        UI::WindowsAndMessaging::{FindWindowExW, GetWindowRect, IsWindowVisible},
    };
    let point = POINT { x: x.floor() as i32, y: y.floor() as i32 };
    let contains = |r: &RECT| point.x >= r.left && point.x < r.right && point.y >= r.top && point.y < r.bottom;
    unsafe {
        let monitor = MonitorFromPoint(point, MONITOR_DEFAULTTONULL);
        if monitor.is_null() { return true; }
        let mut info: MONITORINFO = std::mem::zeroed();
        info.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if GetMonitorInfoW(monitor, &mut info) != 0 && !contains(&info.rcWork) { return true; }
        // Auto-hide may leave rcWork equal to the entire monitor. Check the
        // shell surfaces as well, including a revealed secondary taskbar.
        for class in ["Shell_TrayWnd", "Shell_SecondaryTrayWnd"] {
            let name: Vec<u16> = class.encode_utf16().chain(std::iter::once(0)).collect();
            let mut previous = std::ptr::null_mut();
            loop {
                let bar = FindWindowExW(std::ptr::null_mut(), previous, name.as_ptr(), std::ptr::null());
                if bar.is_null() || bar == previous { break; }
                previous = bar;
                let mut rect: RECT = std::mem::zeroed();
                if IsWindowVisible(bar) != 0 && GetWindowRect(bar, &mut rect) != 0 && contains(&rect) {
                    return true;
                }
            }
        }
        false
    }
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn taskbar_blocks_cursor(_x: f64, _y: f64) -> bool { false }
