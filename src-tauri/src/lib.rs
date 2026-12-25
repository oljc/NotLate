mod attendance;
mod calendar;
mod commands;
mod config;
mod desktop;
mod enterprise;
mod log;
mod ocr;
mod paths;
mod records;
mod scheduler;
mod state;
mod storage;
mod system;

use desktop::Action;
use tauri::{Manager, RunEvent};

pub fn run() -> tauri::Result<()> {
    let silent = std::env::args_os().any(|arg| arg == "--silent");
    let builder = tauri::Builder::default();
    #[cfg(target_os = "macos")]
    let builder = builder.activate_ignoring_other_apps(!silent);
    let app = builder
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|arg| arg == "--silent") {
                desktop::request(app, Action::Activate);
            }
        }))
        .plugin(tauri_plugin_positioner::init())
        .invoke_handler(tauri::generate_handler![
            commands::desktop_snapshot,
            commands::app_snapshot,
            commands::set_theme,
            commands::save_plan,
            commands::save_preferences,
            commands::verify_login,
            commands::refresh_attendance,
            commands::attempt_attendance,
            commands::clear_records,
            commands::reset_settings,
            commands::open_page,
            commands::open_destination,
            commands::close_main,
            commands::preview_tray_status,
            commands::hide_panel,
            commands::quit_app,
            commands::resize_panel,
            commands::reveal_password,
            commands::data_location,
            commands::open_data_dir,
            commands::choose_data_dir,
            commands::reset_data_dir,
        ])
        .setup(move |app| {
            let state = state::AppState::load_in(
                &app.path().app_config_dir()?,
                &app.path().app_data_dir()?,
                &app.path().app_log_dir()?,
            );
            app.set_theme(state.snapshot()?.theme.native());
            app.manage(state);
            desktop::install(app.handle())?;
            if !silent {
                desktop::request(app.handle(), Action::Activate);
            }
            if app
                .state::<state::AppState>()
                .snapshot()
                .ok()
                .is_some_and(|snapshot| snapshot.enabled)
                && !app.state::<state::AppState>().is_busy()
            {
                let _ = desktop::TrayStatus::Running.apply(app.handle());
            }
            let startup = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let _ = commands::execute_due(&startup, attendance::Trigger::Startup).await;
            });
            let _ = desktop::sync_status(app.handle());
            start_schedule_clock(app.handle().clone());
            Ok(())
        })
        .build(tauri::generate_context!())?;
    app.run(|_app, event| match event {
        RunEvent::ExitRequested {
            api, code: None, ..
        } => api.prevent_exit(),
        #[cfg(target_os = "macos")]
        RunEvent::Reopen { .. } => desktop::request(_app, Action::Activate),
        _ => {}
    });
    Ok(())
}

fn start_schedule_clock(app: tauri::AppHandle) {
    tauri::async_runtime::spawn(async move {
        loop {
            let wait = app
                .state::<state::AppState>()
                .millis_until_refresh()
                .unwrap_or(std::time::Duration::from_secs(60));
            let started = std::time::Instant::now();
            let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(wait)).await;
            // 休眠后定时器恢复会出现明显超时，按唤醒检查处理，不额外轮询电源状态。
            let trigger = if started.elapsed() > wait + std::time::Duration::from_secs(120) {
                attendance::Trigger::Wake
            } else {
                attendance::Trigger::Timer
            };
            if app
                .state::<state::AppState>()
                .snapshot()
                .ok()
                .is_some_and(|snapshot| snapshot.enabled)
                && !app.state::<state::AppState>().is_busy()
            {
                let _ = desktop::TrayStatus::Running.apply(&app);
            }
            let _ = commands::execute_due(&app, trigger).await;
            let _ = desktop::sync_status(&app);
        }
    });
}
