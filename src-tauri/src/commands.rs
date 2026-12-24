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
        }
    }
}

fn unavailable(message: &'static str) -> Outcome {
    Outcome {
        verified: false,
        submitted: false,
        webview_created: false,
        code: "PAGE_UNAVAILABLE",
        message: message.into(),
        page: None,
    }
}

async fn login_service(app: &AppHandle) -> Result<ServiceOutcome, AppError> {
    let state = app.state::<AppState>();
    let (address, account, password) = state.service_login().map_err(|_| AppError::System)?;
    let outcome = if account.is_empty() || password.is_empty() {
        enterprise::inspect(app, &address)
            .await
            .unwrap_or_else(unavailable)
    } else {
        enterprise::login(app, &address, &account, &password)
            .await
            .unwrap_or_else(unavailable)
    };
    Ok(record_outcome(&state, outcome))
}

fn record_outcome(state: &AppState, outcome: Outcome) -> ServiceOutcome {
    state.set_session_verified(outcome.verified);
    state.log(
        "INFO",
        &format!(
            "认证结果 verified={} submitted={} page={}",
            outcome.verified,
            outcome.submitted,
            outcome.page.unwrap_or("none")
        ),
    );
    state.log("INFO", &outcome.message);
    outcome.into()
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
        Ok(snapshot)
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) async fn verify_login(app: AppHandle) -> Result<ServiceOutcome, AppError> {
    login_service(&app).await
}

#[tauri::command]
pub(crate) async fn refresh_attendance(app: AppHandle) -> Result<ServiceOutcome, AppError> {
    let state = app.state::<AppState>();
    let (address, account, password) = state.service_login().map_err(|_| AppError::System)?;
    let outcome = if account.is_empty() || password.is_empty() {
        enterprise::inspect(&app, &address)
            .await
            .unwrap_or_else(unavailable)
    } else {
        enterprise::refresh(&app, &address, &account, &password)
            .await
            .unwrap_or_else(unavailable)
    };
    Ok(record_outcome(&state, outcome))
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
    let (address, account, password) = state.service_login().map_err(|_| AppError::System)?;
    let outcome = if account.is_empty() || password.is_empty() {
        enterprise::inspect(&app, &address)
            .await
            .unwrap_or_else(unavailable)
    } else {
        enterprise::attempt(&app, &address, &account, &password, shift)
            .await
            .unwrap_or_else(unavailable)
    };
    Ok(record_outcome(&state, outcome))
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
                let path = app.path().app_log_dir().map_err(|_| AppError::System)?;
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
