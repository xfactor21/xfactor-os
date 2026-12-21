//! Main-window size/position persistence (Phase 5, P9).
//!
//! The main window's geometry (and maximized flag) is saved to
//! `window-state.json` in the app config dir whenever it changes, and
//! restored on launch. Restored positions are clamped onto a connected
//! monitor so unplugging a display can never strand the window
//! off-screen. Deliberately dependency-free (no window-state plugin):
//! the state is four numbers and a flag.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewWindow};

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct WindowState {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
    pub maximized: bool,
}

const STATE_FILE: &str = "window-state.json";
/// Smallest geometry we will restore; guards against corrupt/zero state.
const MIN_WIDTH: u32 = 640;
const MIN_HEIGHT: u32 = 480;

fn state_path(app: &AppHandle) -> Option<PathBuf> {
    app.path().app_config_dir().ok().map(|dir| dir.join(STATE_FILE))
}

pub fn load(app: &AppHandle) -> Option<WindowState> {
    let path = state_path(app)?;
    let text = std::fs::read_to_string(path).ok()?;
    let state: WindowState = serde_json::from_str(&text).ok()?;
    if state.width < MIN_WIDTH || state.height < MIN_HEIGHT {
        return None;
    }
    Some(state)
}

pub fn save(app: &AppHandle, state: &WindowState) {
    let Some(path) = state_path(app) else { return };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(text) = serde_json::to_string(state) {
        let _ = std::fs::write(path, text);
    }
}

/// Pure clamp: returns a position whose title-bar area intersects some
/// monitor. If the saved position is fully off every monitor, the
/// window is centered on the primary monitor instead.
pub fn clamp_to_monitors(
    state: &WindowState,
    monitors: &[(i32, i32, u32, u32)],
) -> (i32, i32) {
    // A window counts as visible if at least a 120x40 title-bar slice of
    // it lands on some monitor.
    let visible = monitors.iter().any(|&(mx, my, mw, mh)| {
        let overlap_x = (state.x + 120).min(mx + mw as i32) - state.x.max(mx);
        let overlap_y = (state.y + 40).min(my + mh as i32) - state.y.max(my);
        overlap_x > 0 && overlap_y > 0
    });
    if visible || monitors.is_empty() {
        return (state.x, state.y);
    }
    let (mx, my, mw, mh) = monitors[0];
    let x = mx + ((mw as i32 - state.width as i32) / 2).max(0);
    let y = my + ((mh as i32 - state.height as i32) / 2).max(0);
    (x, y)
}

fn monitor_rects(window: &WebviewWindow) -> Vec<(i32, i32, u32, u32)> {
    let mut rects = Vec::new();
    if let Ok(monitors) = window.available_monitors() {
        for monitor in monitors {
            let pos = monitor.position();
            let size = monitor.size();
            rects.push((pos.x, pos.y, size.width, size.height));
        }
    }
    rects
}

/// Restore saved geometry onto the main window. No-op without state.
pub fn restore(app: &AppHandle, window: &WebviewWindow) {
    let Some(state) = load(app) else { return };
    let (x, y) = clamp_to_monitors(&state, &monitor_rects(window));
    let _ = window.set_size(PhysicalSize::new(state.width, state.height));
    let _ = window.set_position(PhysicalPosition::new(x, y));
    if state.maximized {
        let _ = window.maximize();
    }
}

/// Snapshot the window's current geometry (inner size, outer position).
pub fn capture(window: &WebviewWindow) -> Option<WindowState> {
    let size = window.inner_size().ok()?;
    let position = window.outer_position().ok()?;
    if size.width < MIN_WIDTH || size.height < MIN_HEIGHT {
        return None;
    }
    Some(WindowState {
        x: position.x,
        y: position.y,
        width: size.width,
        height: size.height,
        maximized: window.is_maximized().unwrap_or(false),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state(x: i32, y: i32) -> WindowState {
        WindowState { x, y, width: 1280, height: 820, maximized: false }
    }

    #[test]
    fn keeps_visible_position() {
        let monitors = [(0, 0, 1920, 1080)];
        assert_eq!(clamp_to_monitors(&state(100, 80), &monitors), (100, 80));
    }

    #[test]
    fn recenters_fully_offscreen_window() {
        let monitors = [(0, 0, 1920, 1080)];
        let (x, y) = clamp_to_monitors(&state(5000, 3000), &monitors);
        assert_eq!((x, y), (320, 130));
    }

    #[test]
    fn keeps_partially_visible_window_on_second_monitor() {
        let monitors = [(0, 0, 1920, 1080), (1920, 0, 1920, 1080)];
        assert_eq!(clamp_to_monitors(&state(2100, 100), &monitors), (2100, 100));
    }

    #[test]
    fn no_monitors_keeps_position() {
        assert_eq!(clamp_to_monitors(&state(10, 10), &[]), (10, 10));
    }
}
