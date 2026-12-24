fn main() {
    let commands = tauri_build::AppManifest::new().commands(&[
        "desktop_snapshot",
        "set_theme",
        "open_settings",
        "hide_panel",
        "quit_app",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(commands))
        .expect("invalid Tauri build configuration");
}
