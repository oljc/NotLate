fn main() {
    let commands = tauri_build::AppManifest::new().commands(&[
        "desktop_snapshot",
        "app_snapshot",
        "set_theme",
        "save_plan",
        "save_preferences",
        "clear_records",
        "reset_settings",
        "open_page",
        "open_destination",
        "close_main",
        "preview_tray_status",
        "hide_panel",
        "quit_app",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("invalid Tauri build configuration");
}
