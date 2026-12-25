use crate::state::{AppState, Page};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, TitleBarStyle, Url, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent, async_runtime,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::NewWindowResponse,
    window::{Color, Effect, EffectState, EffectsBuilder},
};
use tauri_plugin_positioner::{Position, WindowExt};

const PANEL: &str = "tray";
const MAIN: &str = "main";

#[derive(Clone, Copy, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum TrayStatus {
    Normal,
    Paused,
    Running,
    Error,
}

const MACOS_LOGICAL_PT: f64 = 18.0;

fn macos_pixels(scale: f64) -> u32 {
    if scale >= 2.5 {
        54
    } else if scale >= 1.5 {
        36
    } else {
        18
    }
}

#[cfg(any(test, not(target_os = "macos")))]
fn windows_tray_px(scale: f64) -> u32 {
    let needed = (16.0 * scale).round() as u32;
    [16, 20, 24, 32, 40, 48, 64]
        .into_iter()
        .find(|size| *size >= needed)
        .unwrap_or(64)
}

fn display_scale(app: &AppHandle) -> f64 {
    app.primary_monitor()
        .ok()
        .flatten()
        .map(|monitor| monitor.scale_factor())
        .unwrap_or(2.0)
}

#[cfg(target_os = "macos")]
fn macos_image(status: TrayStatus, px: u32) -> tauri::image::Image<'static> {
    match (status, px) {
        (TrayStatus::Normal, 18) => tauri::include_image!("icons/tray/macos/normal-18.png"),
        (TrayStatus::Normal, 54) => tauri::include_image!("icons/tray/macos/normal-54.png"),
        (TrayStatus::Normal, _) => tauri::include_image!("icons/tray/macos/normal-36.png"),
        (TrayStatus::Paused, 18) => tauri::include_image!("icons/tray/macos/paused-18.png"),
        (TrayStatus::Paused, 54) => tauri::include_image!("icons/tray/macos/paused-54.png"),
        (TrayStatus::Paused, _) => tauri::include_image!("icons/tray/macos/paused-36.png"),
        (TrayStatus::Running, 18) => tauri::include_image!("icons/tray/macos/running-18.png"),
        (TrayStatus::Running, 54) => tauri::include_image!("icons/tray/macos/running-54.png"),
        (TrayStatus::Running, _) => tauri::include_image!("icons/tray/macos/running-36.png"),
        (TrayStatus::Error, 18) => tauri::include_image!("icons/tray/macos/error-18.png"),
        (TrayStatus::Error, 54) => tauri::include_image!("icons/tray/macos/error-54.png"),
        (TrayStatus::Error, _) => tauri::include_image!("icons/tray/macos/error-36.png"),
    }
}

#[cfg(not(target_os = "macos"))]
fn windows_dark_icons(app: &AppHandle) -> bool {
    let theme = app
        .get_webview_window(MAIN)
        .or_else(|| app.get_webview_window(PANEL))
        .and_then(|window| window.theme().ok());
    !matches!(theme, Some(tauri::Theme::Light))
}

#[cfg(not(target_os = "macos"))]
fn windows_image(status: TrayStatus, dark: bool, px: u32) -> tauri::image::Image<'static> {
    match (dark, status, px) {
        (false, TrayStatus::Normal, 16) => {
            tauri::include_image!("icons/tray/windows/light/normal-16.png")
        }
        (false, TrayStatus::Normal, 20) => {
            tauri::include_image!("icons/tray/windows/light/normal-20.png")
        }
        (false, TrayStatus::Normal, 24) => {
            tauri::include_image!("icons/tray/windows/light/normal-24.png")
        }
        (false, TrayStatus::Normal, 32) => {
            tauri::include_image!("icons/tray/windows/light/normal-32.png")
        }
        (false, TrayStatus::Normal, 40) => {
            tauri::include_image!("icons/tray/windows/light/normal-40.png")
        }
        (false, TrayStatus::Normal, 48) => {
            tauri::include_image!("icons/tray/windows/light/normal-48.png")
        }
        (false, TrayStatus::Normal, 64) => {
            tauri::include_image!("icons/tray/windows/light/normal-64.png")
        }
        (false, TrayStatus::Paused, 16) => {
            tauri::include_image!("icons/tray/windows/light/paused-16.png")
        }
        (false, TrayStatus::Paused, 20) => {
            tauri::include_image!("icons/tray/windows/light/paused-20.png")
        }
        (false, TrayStatus::Paused, 24) => {
            tauri::include_image!("icons/tray/windows/light/paused-24.png")
        }
        (false, TrayStatus::Paused, 32) => {
            tauri::include_image!("icons/tray/windows/light/paused-32.png")
        }
        (false, TrayStatus::Paused, 40) => {
            tauri::include_image!("icons/tray/windows/light/paused-40.png")
        }
        (false, TrayStatus::Paused, 48) => {
            tauri::include_image!("icons/tray/windows/light/paused-48.png")
        }
        (false, TrayStatus::Paused, 64) => {
            tauri::include_image!("icons/tray/windows/light/paused-64.png")
        }
        (false, TrayStatus::Running, 16) => {
            tauri::include_image!("icons/tray/windows/light/running-16.png")
        }
        (false, TrayStatus::Running, 20) => {
            tauri::include_image!("icons/tray/windows/light/running-20.png")
        }
        (false, TrayStatus::Running, 24) => {
            tauri::include_image!("icons/tray/windows/light/running-24.png")
        }
        (false, TrayStatus::Running, 32) => {
            tauri::include_image!("icons/tray/windows/light/running-32.png")
        }
        (false, TrayStatus::Running, 40) => {
            tauri::include_image!("icons/tray/windows/light/running-40.png")
        }
        (false, TrayStatus::Running, 48) => {
            tauri::include_image!("icons/tray/windows/light/running-48.png")
        }
        (false, TrayStatus::Running, 64) => {
            tauri::include_image!("icons/tray/windows/light/running-64.png")
        }
        (false, TrayStatus::Error, 16) => {
            tauri::include_image!("icons/tray/windows/light/error-16.png")
        }
        (false, TrayStatus::Error, 20) => {
            tauri::include_image!("icons/tray/windows/light/error-20.png")
        }
        (false, TrayStatus::Error, 24) => {
            tauri::include_image!("icons/tray/windows/light/error-24.png")
        }
        (false, TrayStatus::Error, 32) => {
            tauri::include_image!("icons/tray/windows/light/error-32.png")
        }
        (false, TrayStatus::Error, 40) => {
            tauri::include_image!("icons/tray/windows/light/error-40.png")
        }
        (false, TrayStatus::Error, 48) => {
            tauri::include_image!("icons/tray/windows/light/error-48.png")
        }
        (false, TrayStatus::Error, 64) => {
            tauri::include_image!("icons/tray/windows/light/error-64.png")
        }
        (true, TrayStatus::Normal, 16) => {
            tauri::include_image!("icons/tray/windows/dark/normal-16.png")
        }
        (true, TrayStatus::Normal, 20) => {
            tauri::include_image!("icons/tray/windows/dark/normal-20.png")
        }
        (true, TrayStatus::Normal, 24) => {
            tauri::include_image!("icons/tray/windows/dark/normal-24.png")
        }
        (true, TrayStatus::Normal, 32) => {
            tauri::include_image!("icons/tray/windows/dark/normal-32.png")
        }
        (true, TrayStatus::Normal, 40) => {
            tauri::include_image!("icons/tray/windows/dark/normal-40.png")
        }
        (true, TrayStatus::Normal, 48) => {
            tauri::include_image!("icons/tray/windows/dark/normal-48.png")
        }
        (true, TrayStatus::Normal, 64) => {
            tauri::include_image!("icons/tray/windows/dark/normal-64.png")
        }
        (true, TrayStatus::Paused, 16) => {
            tauri::include_image!("icons/tray/windows/dark/paused-16.png")
        }
        (true, TrayStatus::Paused, 20) => {
            tauri::include_image!("icons/tray/windows/dark/paused-20.png")
        }
        (true, TrayStatus::Paused, 24) => {
            tauri::include_image!("icons/tray/windows/dark/paused-24.png")
        }
        (true, TrayStatus::Paused, 32) => {
            tauri::include_image!("icons/tray/windows/dark/paused-32.png")
        }
        (true, TrayStatus::Paused, 40) => {
            tauri::include_image!("icons/tray/windows/dark/paused-40.png")
        }
        (true, TrayStatus::Paused, 48) => {
            tauri::include_image!("icons/tray/windows/dark/paused-48.png")
        }
        (true, TrayStatus::Paused, 64) => {
            tauri::include_image!("icons/tray/windows/dark/paused-64.png")
        }
        (true, TrayStatus::Running, 16) => {
            tauri::include_image!("icons/tray/windows/dark/running-16.png")
        }
        (true, TrayStatus::Running, 20) => {
            tauri::include_image!("icons/tray/windows/dark/running-20.png")
        }
        (true, TrayStatus::Running, 24) => {
            tauri::include_image!("icons/tray/windows/dark/running-24.png")
        }
        (true, TrayStatus::Running, 32) => {
            tauri::include_image!("icons/tray/windows/dark/running-32.png")
        }
        (true, TrayStatus::Running, 40) => {
            tauri::include_image!("icons/tray/windows/dark/running-40.png")
        }
        (true, TrayStatus::Running, 48) => {
            tauri::include_image!("icons/tray/windows/dark/running-48.png")
        }
        (true, TrayStatus::Running, 64) => {
            tauri::include_image!("icons/tray/windows/dark/running-64.png")
        }
        (true, TrayStatus::Error, 16) => {
            tauri::include_image!("icons/tray/windows/dark/error-16.png")
        }
        (true, TrayStatus::Error, 20) => {
            tauri::include_image!("icons/tray/windows/dark/error-20.png")
        }
        (true, TrayStatus::Error, 24) => {
            tauri::include_image!("icons/tray/windows/dark/error-24.png")
        }
        (true, TrayStatus::Error, 32) => {
            tauri::include_image!("icons/tray/windows/dark/error-32.png")
        }
        (true, TrayStatus::Error, 40) => {
            tauri::include_image!("icons/tray/windows/dark/error-40.png")
        }
        (true, TrayStatus::Error, 48) => {
            tauri::include_image!("icons/tray/windows/dark/error-48.png")
        }
        (true, TrayStatus::Error, _) => {
            tauri::include_image!("icons/tray/windows/dark/error-64.png")
        }
        (_, _, _) => tauri::include_image!("icons/tray/windows/dark/normal-32.png"),
    }
}

impl TrayStatus {
    fn icon(&self, app: &AppHandle) -> tauri::image::Image<'static> {
        #[cfg(target_os = "macos")]
        {
            macos_image(*self, macos_pixels(display_scale(app)))
        }
        #[cfg(not(target_os = "macos"))]
        {
            windows_image(
                *self,
                windows_dark_icons(app),
                windows_tray_px(display_scale(app)),
            )
        }
    }

    pub(crate) fn apply(&self, app: &AppHandle) -> tauri::Result<()> {
        let tray = app
            .tray_by_id(PANEL)
            .ok_or_else(|| std::io::Error::other("tray unavailable"))?;
        let image = self.icon(app);
        #[cfg(target_os = "macos")]
        {
            // Tauri 默认按 1x 解释像素，36px 会被当成 36pt 再被菜单栏上限压到 22pt。
            let scale = f64::from(image.width()) / MACOS_LOGICAL_PT;
            let icon = tray_icon::Icon::from_rgba_with_scale(
                image.rgba().to_vec(),
                image.width(),
                image.height(),
                scale,
            )?;
            tray.with_inner_tray_icon(move |inner| inner.set_icon_templated(Some(icon)))??;
            Ok(())
        }
        #[cfg(not(target_os = "macos"))]
        {
            tray.set_icon(Some(image))
        }
    }
}

pub(crate) fn sync_status(app: &AppHandle) -> tauri::Result<()> {
    let status = app
        .try_state::<AppState>()
        .map(|state| state.tray_status())
        .unwrap_or(TrayStatus::Paused);
    status.apply(app)
}

pub(crate) fn mark_running(app: &AppHandle) {
    if let Some(state) = app.try_state::<AppState>() {
        state.set_tray_running(true);
    }
    let _ = TrayStatus::Running.apply(app);
}

#[derive(Clone, Copy)]
pub(crate) enum Action {
    Open(Page),
    Activate,
    Toggle,
}

pub(crate) fn install(app: &AppHandle) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    app.set_activation_policy(tauri::ActivationPolicy::Accessory)?;

    let builder = TrayIconBuilder::with_id(PANEL)
        .tooltip("NotLate")
        .on_tray_icon_event(|tray, event| {
            if matches!(
                event,
                TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                }
            ) {
                tauri_plugin_positioner::on_tray_event(tray.app_handle(), &event);
                request(tray.app_handle(), Action::Toggle);
            }
        });
    #[cfg(target_os = "macos")]
    let builder = builder.icon_templated(macos_image(
        TrayStatus::Paused,
        macos_pixels(display_scale(app)),
    ));
    #[cfg(not(target_os = "macos"))]
    let builder = builder.icon(windows_image(
        TrayStatus::Paused,
        windows_dark_icons(app),
        windows_tray_px(display_scale(app)),
    ));
    builder.build(app)?;
    sync_status(app)
}

pub(crate) fn request(app: &AppHandle, action: Action) {
    let app = app.clone();
    async_runtime::spawn(async move {
        if show(&app, action).await.is_err() {
            eprintln!("NotLate: 无法打开窗口");
        }
    });
}

pub(crate) async fn show(app: &AppHandle, action: Action) -> tauri::Result<()> {
    // 不能在 Windows 同步事件回调中创建 WebView2；串行处理同时到达的激活请求。
    static WINDOWS: async_runtime::Mutex<()> = async_runtime::Mutex::const_new(());
    let _guard = WINDOWS.lock().await;
    let Some(state) = app.try_state::<AppState>() else {
        return Ok(());
    };
    let snapshot = state.snapshot()?;
    let main = app.get_webview_window(MAIN);
    let panel = app.get_webview_window(PANEL);
    if snapshot.first_launch
        || matches!(action, Action::Open(_))
        || (matches!(action, Action::Activate) && main.is_some())
    {
        // 首次创建从快照取目标页；复用窗口只发送定向事件，不重载 WebView。
        if let Action::Open(page) = action {
            state.request_page(page)?;
        }
        let window = match main {
            Some(window) => {
                if let Action::Open(page) = action {
                    app.emit_to(MAIN, "open-page", page)?;
                }
                window
            }
            None => build_window(app, MAIN)?,
        };
        // 静默启动不写配置；成功创建首个窗口后才记录默认偏好。
        if snapshot.first_launch && state.set_theme(snapshot.theme).is_err() {
            eprintln!("NotLate: 无法初始化外观偏好");
        }
        window.unminimize()?;
        window.show()?;
        window.set_focus()?;
        if let Some(panel) = panel {
            panel.hide()?;
        }
        return Ok(());
    }
    let panel = match panel {
        Some(window) if matches!(action, Action::Toggle) && window.is_visible()? => {
            return window.hide();
        }
        Some(window) => window,
        None => build_window(app, PANEL)?,
    };
    // 首次手动启动时 positioner 尚未接收任何托盘事件。
    if panel.move_window_constrained(Position::TrayCenter).is_err() {
        position_at_startup(app, &panel)?;
    }
    panel.show()?;
    panel.set_focus()
}

const WINDOW_RADIUS: f64 = 24.0;

fn material_effects(panel: bool) -> tauri::utils::config::WindowEffectsConfig {
    #[cfg(windows)]
    {
        let _ = panel;
        // Acrylic 以约 12% 冷灰覆盖配合系统模糊，避免再叠厚重底色。
        EffectsBuilder::new()
            .effect(Effect::Acrylic)
            .color(tauri::window::Color(226, 230, 236, 31))
            .build()
    }
    #[cfg(not(windows))]
    {
        let _ = panel;
        // Liquid Glass Regular 比 Clear 更能扩散背景文字，同时保留环境色彩；旧系统回退 Hud Window。
        EffectsBuilder::new()
            .effects([Effect::LiquidGlassRegular, Effect::HudWindow])
            .state(EffectState::Active)
            .radius(WINDOW_RADIUS)
            .build()
    }
}

pub(crate) fn resize_panel(
    app: &AppHandle,
    panel: &WebviewWindow,
    height: f64,
) -> tauri::Result<()> {
    if panel.label() != PANEL {
        return Err(std::io::Error::other("invalid window").into());
    }
    let scale = panel.scale_factor()?;
    let max = panel
        .current_monitor()?
        .map(|monitor| {
            let area = monitor.work_area();
            (f64::from(area.size.height) / monitor.scale_factor() - 16.0).max(180.0)
        })
        .unwrap_or(720.0);
    let height = height.clamp(180.0, max);
    let current = panel.inner_size()?.to_logical::<f64>(scale);
    if (current.height - height).abs() < 1.0 && (current.width - 320.0).abs() < 1.0 {
        return Ok(());
    }
    panel.set_size(LogicalSize::new(320.0, height))?;
    if panel.move_window_constrained(Position::TrayCenter).is_err() {
        position_at_startup(app, panel)?;
    }
    Ok(())
}

fn position_at_startup(app: &AppHandle, panel: &WebviewWindow) -> tauri::Result<()> {
    let Some(rect) = app
        .tray_by_id(PANEL)
        .map(|t| t.rect())
        .transpose()?
        .flatten()
    else {
        return panel.center();
    };
    let pos = rect.position.to_physical::<i32>(1.0);
    let size = rect.size.to_physical::<i32>(1.0);
    let Some(screen) = panel.monitor_from_point(pos.x.into(), pos.y.into())? else {
        return panel.center();
    };
    let area = screen.work_area();
    let window = panel.outer_size()?;
    let x = pos.x + (size.width - window.width as i32) / 2;
    let y = if pos.y - (window.height as i32) < area.position.y {
        pos.y + size.height
    } else {
        pos.y - window.height as i32
    };
    let fit = |p: i32, start: i32, length: u32, extent: u32| {
        p.clamp(start, start + length.saturating_sub(extent) as i32)
    };
    panel.set_position(tauri::PhysicalPosition::new(
        fit(x, area.position.x, area.size.width, window.width),
        fit(y, area.position.y, area.size.height, window.height),
    ))
}

fn trusted_url(url: &Url, dev_url: Option<&Url>) -> bool {
    if let Some(dev_url) = dev_url {
        return url.origin() == dev_url.origin();
    }
    let local = if cfg!(windows) {
        ("http", Some("tauri.localhost"))
    } else {
        ("tauri", Some("localhost"))
    };
    (url.scheme(), url.host_str()) == local && url.port().is_none()
}

fn build_window(app: &AppHandle, label: &'static str) -> tauri::Result<WebviewWindow> {
    let dev_url = if tauri::is_dev() {
        app.config().build.dev_url.clone()
    } else {
        None
    };
    let panel = label == PANEL;
    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::default())
        .title("NotLate")
        .visible(false)
        .transparent(true)
        .background_color(Color(0, 0, 0, 0))
        .effects(material_effects(panel))
        .on_navigation(move |url| trusted_url(url, dev_url.as_ref()))
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .disable_drag_drop_handler()
        .maximizable(false);
    if !panel {
        let mut window = builder
            .inner_size(800., 560.)
            .min_inner_size(720., 520.)
            .center();
        #[cfg(target_os = "macos")]
        {
            window = window
                .title_bar_style(TitleBarStyle::Overlay)
                .hidden_title(true);
        }
        let window = window.build()?;
        let handle = app.clone();
        window.on_window_event(move |event| {
            if matches!(
                event,
                WindowEvent::ThemeChanged(_) | WindowEvent::ScaleFactorChanged { .. }
            ) {
                let _ = sync_status(&handle);
            }
        });
        return Ok(window);
    }
    let window = builder
        .inner_size(320., 280.)
        .decorations(false)
        .resizable(false)
        .minimizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .build()?;
    let handle = app.clone();
    window.on_window_event(move |event| {
        match event {
            WindowEvent::CloseRequested { api, .. } => api.prevent_close(),
            WindowEvent::Focused(false) => {}
            WindowEvent::ThemeChanged(_) | WindowEvent::ScaleFactorChanged { .. } => {
                let _ = sync_status(&handle);
                return;
            }
            _ => return,
        }
        if let Some(panel) = handle.get_webview_window(PANEL) {
            let _ = panel.hide();
        }
    });
    Ok(window)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn production_rejects_remote_pages_and_dev_only_trusts_exact_origin() {
        let dev = Url::parse("http://127.0.0.1:1420/").unwrap();
        assert!(trusted_url(&dev, Some(&dev)));
        assert!(!trusted_url(&dev, None));
        for origin in [
            "https://example.org",
            "http://tauri.localhost.example.org",
            "http://127.0.0.1:1421",
        ] {
            let url = Url::parse(origin).unwrap();
            assert!(!trusted_url(&url, None));
            assert!(!trusted_url(&url, Some(&dev)));
        }
        assert_eq!(
            trusted_url(&Url::parse("tauri://localhost/").unwrap(), None),
            !cfg!(windows)
        );
        assert_eq!(
            trusted_url(&Url::parse("http://tauri.localhost/").unwrap(), None),
            cfg!(windows)
        );
    }

    #[test]
    fn tray_assets_follow_display_scale_without_changing_logical_canvas() {
        assert_eq!(macos_pixels(1.0), 18);
        assert_eq!(macos_pixels(2.0), 36);
        assert_eq!(macos_pixels(3.0), 54);
        assert_eq!(windows_tray_px(1.0), 16);
        assert_eq!(windows_tray_px(1.25), 20);
        assert_eq!(windows_tray_px(1.5), 24);
        assert_eq!(windows_tray_px(1.75), 32);
        assert_eq!(windows_tray_px(2.0), 32);
        assert_eq!(windows_tray_px(3.0), 48);
        assert_eq!(windows_tray_px(4.0), 64);
    }
}
