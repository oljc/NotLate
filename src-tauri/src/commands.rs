use crate::{
    config::{Plan, PreferenceUpdate},
    desktop::{self, Action, TrayStatus},
    enterprise::{self, Outcome, Shift},
    state::{AppSnapshot, AppState, Page, Snapshot, Theme},
};
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow, async_runtime};

#[derive(Debug, Serialize)]
#[serde(tag = "code", rename_all = "SCREAMING_SNAKE_CASE")]
pub(crate) enum AppError {
    Storage,
    System,
    Validation,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ServiceOutcome {
    verified: bool,
    submitted: bool,
    webview_created: bool,
    code: &'static str,
    message: String,
    page: Option<&'static str>,
    arrival: Option<String>,
    departure: Option<String>,
}

impl From<Outcome> for ServiceOutcome {
    fn from(outcome: Outcome) -> Self {
        Self {
            verified: outcome.verified,
            submitted: outcome.submitted,
            webview_created: outcome.webview_created,
            code: outcome.code,
            message: outcome.message,
            page: outcome.page,
            arrival: outcome.arrival,
            departure: outcome.departure,
        }
    }
}

fn recoverable(outcome: &Outcome) -> bool {
    !outcome.submitted && outcome.code == "PAGE_UNAVAILABLE"
}

fn still_eligible(
    state: &AppState,
    shift: crate::attendance::Shift,
    trigger: crate::attendance::Trigger,
) -> bool {
    state
        .retry_eligible(shift, trigger)
        .ok()
        .is_some_and(|eligible| eligible)
}

fn unavailable(message: &'static str) -> Outcome {
    Outcome {
        verified: false,
        submitted: false,
        webview_created: false,
        code: "PAGE_UNAVAILABLE",
        message: message.into(),
        page: None,
        arrival: None,
        departure: None,
        credential_invalid: false,
    }
}

fn record_outcome(state: &AppState, outcome: &Outcome) {
    let _ = state.apply_outcome(outcome);
    state.set_tray_error(!outcome.verified && outcome.code != "AUTH_NEEDS_MANUAL");
    state.log(
        "INFO",
        &format!(
            "任务结果 verified={} submitted={} page={}",
            outcome.verified,
            outcome.submitted,
            outcome.page.unwrap_or("none")
        ),
    );
    state.log("INFO", &outcome.message);
}

fn finish_service(app: &AppHandle, outcome: Outcome) -> ServiceOutcome {
    let state = app.state::<AppState>();
    record_outcome(&state, &outcome);
    state.set_tray_running(false);
    if let Ok(snapshot) = state.app_snapshot() {
        let _ = app.emit("state-changed", snapshot);
    }
    let _ = desktop::sync_status(app);
    outcome.into()
}

async fn run_login(app: &AppHandle, refresh: bool) -> Outcome {
    let state = app.state::<AppState>();
    let Ok((address, account, password)) = state.service_login() else {
        return unavailable("无法读取本地配置");
    };
    if account.is_empty() || password.is_empty() {
        return unavailable("请先配置账号和密码");
    }
    desktop::mark_running(app);
    let result = if refresh {
        enterprise::refresh(app, &address, &account, &password).await
    } else {
        enterprise::login(app, &address, &account, &password).await
    };
    result.unwrap_or_else(unavailable)
}

pub(crate) async fn execute_due(
    app: &AppHandle,
    trigger: crate::attendance::Trigger,
) -> Result<AppSnapshot, AppError> {
    let state = app.state::<AppState>();
    let (snapshot, shifts) = state.take_due(trigger).map_err(|_| AppError::Storage)?;
    if shifts.is_empty() {
        let _ = app.emit("state-changed", snapshot.clone());
        let _ = desktop::sync_status(app);
        return Ok(snapshot);
    }
    desktop::mark_running(app);
    let Ok((address, account, password)) = state.service_login() else {
        state.finish_due();
        return Err(AppError::System);
    };
    let mut latest = snapshot;
    for shift in shifts {
        let enterprise_shift = match shift {
            crate::attendance::Shift::Arrival => Shift::Arrival,
            crate::attendance::Shift::Departure => Shift::Departure,
        };
        let mut outcome = enterprise::attempt(app, &address, &account, &password, enterprise_shift)
            .await
            .unwrap_or_else(unavailable);
        if recoverable(&outcome) && still_eligible(&state, shift, trigger) {
            async_runtime::spawn_blocking(|| {
                std::thread::sleep(std::time::Duration::from_secs(2));
            })
            .await
            .ok();
            if still_eligible(&state, shift, trigger) {
                outcome = enterprise::attempt(app, &address, &account, &password, enterprise_shift)
                    .await
                    .unwrap_or_else(unavailable);
            }
        }
        record_outcome(&state, &outcome);
        latest = state
            .record_attempt(shift, trigger, &outcome)
            .map_err(|_| AppError::Storage)?;
    }
    state.finish_due();
    state.set_tray_running(false);
    let _ = app.emit("state-changed", latest.clone());
    let _ = desktop::sync_status(app);
    Ok(latest)
}

#[tauri::command]
pub(crate) async fn desktop_snapshot(state: State<'_, AppState>) -> Result<Snapshot, AppError> {
    state.snapshot().map_err(|_| AppError::System)
}

#[tauri::command]
pub(crate) async fn app_snapshot(state: State<'_, AppState>) -> Result<AppSnapshot, AppError> {
    state.app_snapshot().map_err(|_| AppError::System)
}

#[tauri::command]
pub(crate) async fn set_theme(app: AppHandle, theme: Theme) -> Result<Snapshot, AppError> {
    async_runtime::spawn_blocking(move || {
        let snapshot = app
            .state::<AppState>()
            .set_theme(theme)
            .map_err(|_| AppError::Storage)?;
        app.set_theme(theme.native());
        app.emit("theme-changed", snapshot.clone())
            .map_err(|_| AppError::System)?;
        let _ = desktop::sync_status(&app);
        Ok(snapshot)
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) async fn save_plan(app: AppHandle, plan: Plan) -> Result<AppSnapshot, AppError> {
    async_runtime::spawn_blocking(move || {
        let snapshot = app.state::<AppState>().save_plan(plan).map_err(|error| {
            if error.kind() == std::io::ErrorKind::Other {
                AppError::Validation
            } else {
                AppError::Storage
            }
        })?;
        app.emit("state-changed", snapshot.clone())
            .map_err(|_| AppError::System)?;
        let _ = desktop::sync_status(&app);
        Ok(snapshot)
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) async fn save_preferences(
    app: AppHandle,
    preferences: PreferenceUpdate,
) -> Result<AppSnapshot, AppError> {
    async_runtime::spawn_blocking(move || {
        let snapshot = app
            .state::<AppState>()
            .save_preferences(preferences)
            .map_err(|error| match error.kind() {
                std::io::ErrorKind::Other => AppError::Validation,
                std::io::ErrorKind::PermissionDenied => AppError::System,
                _ => AppError::Storage,
            })?;
        app.emit("state-changed", snapshot.clone())
            .map_err(|_| AppError::System)?;
        Ok(snapshot)
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) async fn clear_records(app: AppHandle) -> Result<AppSnapshot, AppError> {
    async_runtime::spawn_blocking(move || {
        let snapshot = app
            .state::<AppState>()
            .clear_records()
            .map_err(|_| AppError::Storage)?;
        app.emit("state-changed", snapshot.clone())
            .map_err(|_| AppError::System)?;
        let _ = desktop::sync_status(&app);
        Ok(snapshot)
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) async fn reset_settings(app: AppHandle) -> Result<AppSnapshot, AppError> {
    async_runtime::spawn_blocking(move || {
        let (desktop, snapshot) = app
            .state::<AppState>()
            .reset_settings()
            .map_err(|_| AppError::Storage)?;
        app.set_theme(desktop.theme.native());
        app.emit("theme-changed", desktop)
            .map_err(|_| AppError::System)?;
        app.emit("state-changed", snapshot.clone())
            .map_err(|_| AppError::System)?;
        let _ = desktop::sync_status(&app);
        Ok(snapshot)
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) async fn verify_login(app: AppHandle) -> Result<ServiceOutcome, AppError> {
    Ok(finish_service(&app, run_login(&app, false).await))
}

#[tauri::command]
pub(crate) async fn refresh_attendance(app: AppHandle) -> Result<ServiceOutcome, AppError> {
    let state = app.state::<AppState>();
    if !state.verified().map_err(|_| AppError::System)? {
        return Ok(finish_service(&app, unavailable("请先完成登录验证")));
    }
    Ok(finish_service(&app, run_login(&app, true).await))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum AttendanceShift {
    Arrival,
    Departure,
}

#[tauri::command]
pub(crate) async fn attempt_attendance(
    app: AppHandle,
    shift: AttendanceShift,
) -> Result<ServiceOutcome, AppError> {
    let shift = match shift {
        AttendanceShift::Arrival => Shift::Arrival,
        AttendanceShift::Departure => Shift::Departure,
    };
    let state = app.state::<AppState>();
    let attendance_shift = match shift {
        Shift::Arrival => crate::attendance::Shift::Arrival,
        Shift::Departure => crate::attendance::Shift::Departure,
    };
    if let Some(reason) = state
        .manual_limit(attendance_shift)
        .map_err(|_| AppError::System)?
    {
        let verified = state.verified().map_err(|_| AppError::System)?;
        return Ok(local_limit(reason, verified));
    }
    if !state.verified().map_err(|_| AppError::System)? {
        return Ok(finish_service(&app, unavailable("请先完成登录验证")));
    }
    let (address, account, password) = state.service_login().map_err(|_| AppError::System)?;
    desktop::mark_running(&app);
    let outcome = enterprise::attempt(&app, &address, &account, &password, shift)
        .await
        .unwrap_or_else(unavailable);
    let attendance_shift = match shift {
        Shift::Arrival => crate::attendance::Shift::Arrival,
        Shift::Departure => crate::attendance::Shift::Departure,
    };
    record_outcome(&state, &outcome);
    let _ = state.record_attempt(
        attendance_shift,
        crate::attendance::Trigger::Manual,
        &outcome,
    );
    Ok(finish_service(&app, outcome))
}

fn local_limit(message: &'static str, verified: bool) -> ServiceOutcome {
    ServiceOutcome {
        verified,
        submitted: false,
        webview_created: false,
        code: "LOCAL_LIMIT",
        message: message.into(),
        page: None,
        arrival: None,
        departure: None,
    }
}

#[tauri::command]
pub(crate) async fn open_page(app: AppHandle, page: Page) -> Result<(), AppError> {
    desktop::show(&app, Action::Open(page))
        .await
        .map_err(|_| AppError::System)
}

#[tauri::command]
pub(crate) fn preview_tray_status(app: AppHandle, status: TrayStatus) -> Result<(), AppError> {
    if !tauri::is_dev() || app.config().identifier != "io.github.oljc.notlate.preview" {
        return Err(AppError::System);
    }
    status.apply(&app).map_err(|_| AppError::System)
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Destination {
    Repository,
    Releases,
    Logs,
}

#[tauri::command]
pub(crate) async fn open_destination(app: AppHandle, target: Destination) -> Result<(), AppError> {
    // 只接收枚举，不能从 WebView 注入 URL、程序名或文件路径。
    async_runtime::spawn_blocking(move || {
        let default_app = None::<&str>;
        match target {
            Destination::Repository => {
                tauri_plugin_opener::open_url("https://github.com/oljc/NotLate", default_app)
            }
            Destination::Releases => tauri_plugin_opener::open_url(
                "https://github.com/oljc/NotLate/releases",
                default_app,
            ),
            Destination::Logs => {
                let path = app.state::<AppState>().log_dir();
                std::fs::create_dir_all(&path).map_err(|_| AppError::Storage)?;
                tauri_plugin_opener::open_path(path, default_app)
            }
        }
        .map_err(|_| AppError::System)
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) fn close_main(window: WebviewWindow) -> Result<(), AppError> {
    window.destroy().map_err(|_| AppError::System)
}

#[tauri::command]
pub(crate) fn hide_panel(window: WebviewWindow) -> Result<(), AppError> {
    window.hide().map_err(|_| AppError::System)
}

#[tauri::command]
pub(crate) fn resize_panel(
    app: AppHandle,
    window: WebviewWindow,
    height: f64,
) -> Result<(), AppError> {
    if !height.is_finite() || height <= 0.0 {
        return Err(AppError::Validation);
    }
    desktop::resize_panel(&app, &window, height).map_err(|_| AppError::System)
}

#[tauri::command]
pub(crate) fn reveal_password(
    window: WebviewWindow,
    state: State<'_, AppState>,
) -> Result<String, AppError> {
    if window.label() != "main" {
        return Err(AppError::System);
    }
    state.stored_password().map_err(|_| AppError::Storage)
}

#[tauri::command]
pub(crate) fn data_location(
    state: State<'_, AppState>,
) -> Result<crate::paths::DataLocation, AppError> {
    state.data_location().map_err(|_| AppError::Storage)
}

#[tauri::command]
pub(crate) async fn open_data_dir(app: AppHandle) -> Result<(), AppError> {
    async_runtime::spawn_blocking(move || {
        let path = app
            .state::<AppState>()
            .data_location()
            .map_err(|_| AppError::Storage)?
            .path;
        let path = std::path::PathBuf::from(path);
        std::fs::create_dir_all(&path).map_err(|_| AppError::Storage)?;
        tauri_plugin_opener::open_path(path, None::<&str>).map_err(|_| AppError::System)
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) async fn choose_data_dir(
    app: AppHandle,
) -> Result<crate::paths::DataLocation, AppError> {
    async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        let Some(path) = crate::paths::pick_directory().map_err(|_| AppError::System)? else {
            return state.data_location().map_err(|_| AppError::Storage);
        };
        state.migrate_data(Some(&path)).map_err(|error| {
            if error.kind() == std::io::ErrorKind::Other {
                AppError::Validation
            } else {
                AppError::Storage
            }
        })
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) async fn reset_data_dir(app: AppHandle) -> Result<crate::paths::DataLocation, AppError> {
    async_runtime::spawn_blocking(move || {
        app.state::<AppState>()
            .migrate_data(None)
            .map_err(|_| AppError::Storage)
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desktop_actions_only_accept_known_destinations_and_pages() {
        assert!(serde_json::from_str::<Destination>(r#""https://example.org""#).is_err());
        assert!(serde_json::from_str::<Destination>(r#""/tmp""#).is_err());
        assert!(serde_json::from_str::<Page>(r#""other""#).is_err());
        assert_eq!(
            serde_json::from_str::<Page>(r#""schedule""#).unwrap(),
            Page::Schedule
        );
    }

    #[test]
    fn storage_error_exposes_only_the_code() {
        assert_eq!(
            serde_json::to_value(AppError::Storage).unwrap(),
            serde_json::json!({"code": "STORAGE"})
        );
        assert_eq!(
            serde_json::to_value(AppError::Validation).unwrap(),
            serde_json::json!({"code": "VALIDATION"})
        );
    }
}
