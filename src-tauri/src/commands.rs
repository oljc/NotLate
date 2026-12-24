use crate::{
    desktop::{self, Action},
    state::{AppState, Snapshot, Theme},
};
use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewWindow, async_runtime};

#[derive(Debug, Serialize)]
#[serde(tag = "code", rename_all = "SCREAMING_SNAKE_CASE")]
pub(crate) enum AppError {
    Storage,
    System,
}

#[tauri::command]
pub(crate) async fn desktop_snapshot(state: State<'_, AppState>) -> Result<Snapshot, AppError> {
    state.snapshot().map_err(|_| AppError::System)
}

#[tauri::command]
pub(crate) async fn set_theme(app: AppHandle, theme: Theme) -> Result<Snapshot, AppError> {
    async_runtime::spawn_blocking(move || {
        let snapshot = app
            .state::<AppState>()
            .set_theme(theme)
            .map_err(|_| AppError::Storage)?;
        app.set_theme(theme.native());
        Ok(snapshot)
    })
    .await
    .map_err(|_| AppError::System)?
}

#[tauri::command]
pub(crate) async fn open_settings(app: AppHandle) -> Result<(), AppError> {
    desktop::show(&app, Action::Settings)
        .await
        .map_err(|_| AppError::System)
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
    fn storage_error_exposes_only_the_code() {
        assert_eq!(
            serde_json::to_value(AppError::Storage).unwrap(),
            serde_json::json!({"code": "STORAGE"})
        );
    }
}
