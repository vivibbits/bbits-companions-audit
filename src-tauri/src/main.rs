#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod agent_task_desk;
mod desktop_pet;

use serde::Deserialize;
use tauri_plugin_opener::OpenerExt;
use std::{sync::Mutex, thread, time::Duration};
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    Manager, WebviewWindow,
};

#[derive(Deserialize)]
struct HitArea {
    left: f64,
    top: f64,
    right: f64,
    bottom: f64,
}

#[derive(Default)]
struct HitAreas(Mutex<Vec<HitArea>>);

#[tauri::command]
fn set_hit_areas(areas: Vec<HitArea>, state: tauri::State<'_, HitAreas>) -> Result<(), String> {
    if areas.len() > 128 {
        return Err("Too many hit areas".into());
    }
    *state.0.lock().map_err(|_| "Hit area state unavailable")? = areas;
    Ok(())
}

fn updater_configured(config: &tauri::Config) -> bool {
    config.plugins.0.get("updater")
        .is_some_and(|config| {
            config.get("pubkey").and_then(|key| key.as_str()).is_some_and(|key| !key.trim().is_empty())
                && config.get("endpoints").and_then(|urls| urls.as_array()).is_some_and(|urls| !urls.is_empty())
        })
}

#[tauri::command]
fn companion_updates_configured(app: tauri::AppHandle) -> bool {
    updater_configured(app.config())
}

#[tauri::command]
fn open_companion_releases(app: tauri::AppHandle) -> Result<(), String> {
    app.opener()
        .open_url("https://github.com/vivibbits/bbits-companions-audit/releases", None::<&str>)
        .map_err(|error| error.to_string())
}

#[derive(serde::Serialize)]
struct WorkArea {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[tauri::command]
fn get_monitor_work_areas(window: WebviewWindow) -> Result<Vec<WorkArea>, String> {
    let origin = window.inner_position().map_err(|error| error.to_string())?;
    let scale = window.scale_factor().map_err(|error| error.to_string())?;
    let monitors = window.available_monitors().map_err(|error| error.to_string())?;
    Ok(monitors.into_iter().map(|monitor| {
        let area = monitor.work_area();
        WorkArea {
            x: (f64::from(area.position.x) - f64::from(origin.x)) / scale,
            y: (f64::from(area.position.y) - f64::from(origin.y)) / scale,
            w: f64::from(area.size.width) / scale,
            h: f64::from(area.size.height) / scale,
        }
    }).collect())
}

fn show_overlay(window: &WebviewWindow) -> tauri::Result<()> {
    let monitors = window.available_monitors()?;
    if let Some(first) = monitors.first() {
        let area = first.work_area();
        let (mut left, mut top) = (i64::from(area.position.x), i64::from(area.position.y));
        let (mut right, mut bottom) = (left + i64::from(area.size.width), top + i64::from(area.size.height));
        for monitor in monitors.iter().skip(1) {
            let area = monitor.work_area();
            let x = i64::from(area.position.x);
            let y = i64::from(area.position.y);
            left = left.min(x);
            top = top.min(y);
            right = right.max(x + i64::from(area.size.width));
            bottom = bottom.max(y + i64::from(area.size.height));
        }
        window.set_position(tauri::PhysicalPosition::new(left as i32, top as i32))?;
        window.set_size(tauri::PhysicalSize::new((right - left) as u32, (bottom - top) as u32))?;
    }
    window.show()
}

fn track_cursor(window: WebviewWindow) {
    thread::spawn(move || {
        let mut previous = None;
        loop {
            thread::sleep(Duration::from_millis(30));
            if !window.is_visible().unwrap_or(false) {
                continue;
            }
            let (Ok(cursor), Ok(position), Ok(scale)) = (
                window.cursor_position(),
                window.inner_position(),
                window.scale_factor(),
            ) else {
                continue;
            };
            let x = (cursor.x - f64::from(position.x)) / scale;
            let y = (cursor.y - f64::from(position.y)) / scale;
            let state = window.state::<HitAreas>();
            let inside = state
                .0
                .lock()
                .map(|areas| {
                    areas.iter().any(|area| {
                        x >= area.left && x <= area.right && y >= area.top && y <= area.bottom
                    })
                })
                .unwrap_or(false);
            let inside = inside && !desktop_pet::taskbar_blocks_cursor(cursor.x, cursor.y);
            if previous != Some(inside) && window.set_ignore_cursor_events(!inside).is_ok() {
                previous = Some(inside);
            }
        }
    });
}

fn main() {
    let context = tauri::generate_context!();
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("companion") {
                let _ = show_overlay(&window);
            }
        }))
        .plugin(tauri_plugin_opener::init());
    let builder = if updater_configured(context.config()) {
        builder.plugin(tauri_plugin_updater::Builder::new().build())
    } else {
        builder
    };
    builder
        .manage(HitAreas::default())
        .manage(desktop_pet::DesktopPetState::default())
        .invoke_handler(tauri::generate_handler![
            agent_task_desk::agent_task_desk_status,
            agent_task_desk::agent_task_desk_set_enabled,
            agent_task_desk::agent_task_desk_open,
            set_hit_areas,
            get_monitor_work_areas,
            desktop_pet::desktop_pet_enable,
            companion_updates_configured,
            open_companion_releases
        ])
        .setup(|app| {
            let window = app
                .get_webview_window("companion")
                .expect("companion window");
            window.set_ignore_cursor_events(true)?;
            let show = MenuItem::with_id(app, "show", "Show Companion", true, None::<&str>)?;
            let hide = MenuItem::with_id(app, "hide", "Hide Companion", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &hide, &quit])?;
            TrayIconBuilder::new()
                .icon(app.default_window_icon().expect("companion icon").clone())
                .tooltip("LifeQuest Companion")
                .menu(&menu)
                .on_menu_event(|app, event| {
                    if event.id().as_ref() == "quit" {
                        app.exit(0);
                    } else if let Some(window) = app.get_webview_window("companion") {
                        if event.id().as_ref() == "show" {
                            let _ = show_overlay(&window);
                        } else if event.id().as_ref() == "hide" {
                            let _ = window.hide();
                        }
                    }
                })
                .build(app)?;
            show_overlay(&window)?;
            track_cursor(window);
            desktop_pet::start_threads(app.handle().clone());
            Ok(())
        })
        .run(context)
        .expect("could not start LifeQuest Companion");
}
