//! Opt-in handoff to the installed Agent Companions app. No task data crosses this boundary.

use std::{fs, io::ErrorKind, path::PathBuf};
use tauri::{Manager, WebviewWindow};

const OPT_IN_MARKER: &str = "agent-task-desk-enabled";
const APP_FOLDER: &str = "Agent Companions";
const APP_EXE: &str = "agent-companions.exe";

#[derive(serde::Serialize)]
pub struct TaskDeskStatus {
    enabled: bool,
    installed: bool,
}

fn check_origin(window: &WebviewWindow) -> Result<(), String> {
    let url = window
        .url()
        .map_err(|_| "Task Desk window is not available.")?;
    let scheme = url.scheme();
    let host = url.host_str();
    let local_dev = cfg!(debug_assertions)
        && scheme == "http"
        && matches!(host, Some("localhost" | "127.0.0.1"));
    let app_page = (scheme == "tauri" && host == Some("localhost"))
        || (matches!(scheme, "http" | "https")
            && host == Some("tauri.localhost")
            && url.port().is_none());
    let allowed = match window.label() {
        "deskorb" => {
            local_dev
                && url.port() == Some(3005)
                && url.path().trim_end_matches('/') == "/window/orb"
        }
        "companion" => {
            (app_page || (local_dev && url.port() == Some(5179)))
                && matches!(url.path(), "/" | "/index.html")
        }
        _ => false,
    };
    if !allowed || !url.username().is_empty() || url.password().is_some() {
        return Err("Task Desk is available only on the local companion menu.".into());
    }
    Ok(())
}

fn opt_in_path(window: &WebviewWindow) -> Result<PathBuf, String> {
    window
        .path()
        .app_local_data_dir()
        .map(|path| path.join(OPT_IN_MARKER))
        .map_err(|_| "Could not open this app's settings.".into())
}

fn installed_exe(window: &WebviewWindow) -> Option<PathBuf> {
    if !cfg!(target_os = "windows") {
        return None;
    }
    let local = window.path().local_data_dir().ok()?.canonicalize().ok()?;
    let expected = local.join(APP_FOLDER).join(APP_EXE);
    let resolved = expected.canonicalize().ok()?;
    // Reject junctions or links resolving outside the fixed, installed app location.
    (resolved == expected && resolved.is_file()).then_some(resolved)
}

fn opted_in(window: &WebviewWindow) -> Result<bool, String> {
    Ok(fs::symlink_metadata(opt_in_path(window)?)
        .is_ok_and(|metadata| metadata.file_type().is_file()))
}

fn status(window: &WebviewWindow) -> Result<TaskDeskStatus, String> {
    Ok(TaskDeskStatus {
        enabled: opted_in(window)?,
        installed: installed_exe(window).is_some(),
    })
}

#[tauri::command]
pub fn agent_task_desk_status(window: WebviewWindow) -> Result<TaskDeskStatus, String> {
    check_origin(&window)?;
    status(&window)
}

#[tauri::command]
pub fn agent_task_desk_set_enabled(
    window: WebviewWindow,
    enabled: bool,
) -> Result<TaskDeskStatus, String> {
    check_origin(&window)?;
    let marker = opt_in_path(&window)?;
    if enabled {
        if installed_exe(&window).is_none() {
            return Err("Install Agent Companions for Windows first.".into());
        }
        if let Some(parent) = marker.parent() {
            fs::create_dir_all(parent).map_err(|_| "Could not save add-on settings.")?;
        }
        // Create without following a junction or symbolic link at the marker itself.
        match fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(marker)
        {
            Ok(_) => {}
            Err(error) if error.kind() == ErrorKind::AlreadyExists => {}
            Err(_) => return Err("Could not save add-on settings.".into()),
        }
    } else if let Err(error) = fs::remove_file(marker) {
        if error.kind() != ErrorKind::NotFound {
            return Err("Could not turn off this add-on.".into());
        }
    }
    status(&window)
}

#[tauri::command]
pub fn agent_task_desk_open(window: WebviewWindow) -> Result<(), String> {
    use std::{
        sync::Mutex,
        time::{Duration, Instant},
    };
    static LAST_LAUNCH: Mutex<Option<Instant>> = Mutex::new(None);

    check_origin(&window)?;
    if !opted_in(&window)? {
        return Err("Enable the Task Desk add-on first.".into());
    }
    let exe = installed_exe(&window).ok_or("Install Agent Companions for Windows first.")?;
    let mut last = LAST_LAUNCH
        .lock()
        .map_err(|_| "Task Desk launch is busy.")?;
    if last.is_some_and(|time| time.elapsed() < Duration::from_secs(2)) {
        return Err("Task Desk just opened. Give it a moment.".into());
    }
    let mut command = std::process::Command::new(&exe);
    // Don't propagate credentials or app-specific configuration to the second app.
    command.env_clear();
    for name in [
        "SystemRoot",
        "WINDIR",
        "ComSpec",
        "PATH",
        "PATHEXT",
        "USERPROFILE",
        "APPDATA",
        "LOCALAPPDATA",
        "ProgramData",
        "ProgramFiles",
        "ProgramFiles(x86)",
        "TEMP",
        "TMP",
        "HOMEDRIVE",
        "HOMEPATH",
    ] {
        if let Some(value) = std::env::var_os(name) {
            command.env(name, value);
        }
    }
    command
        .arg("--task-desk")
        .current_dir(
            exe.parent()
                .ok_or("Agent Companions installation is not available.")?,
        )
        .spawn()
        .map_err(|_| "Could not start Agent Companions.")?;
    *last = Some(Instant::now());
    Ok(())
}
