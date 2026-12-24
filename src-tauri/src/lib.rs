mod commands;
mod desktop;
mod state;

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
            commands::set_theme,
            commands::open_settings,
            commands::hide_panel,
            commands::quit_app,
        ])
        .setup(move |app| {
            let state = state::AppState::load(&app.path().app_config_dir()?);
            app.set_theme(state.snapshot()?.theme.native());
            app.manage(state);
            desktop::install(app.handle())?;
            if !silent {
                desktop::request(app.handle(), Action::Activate);
            }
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
