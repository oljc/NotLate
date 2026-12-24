use crate::state::AppState;
use tauri::{
    AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
    async_runtime,
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::NewWindowResponse,
    window::{Effect, EffectsBuilder},
};
use tauri_plugin_positioner::{Position, WindowExt};

const PANEL: &str = "tray";
const MAIN: &str = "main";

#[derive(Clone, Copy)]
pub(crate) enum Action {
    Settings,
    Activate,
    Toggle,
}

pub(crate) fn install(app: &AppHandle) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    app.set_activation_policy(tauri::ActivationPolicy::Accessory)?;

    #[cfg(target_os = "macos")]
    let icon = tauri::include_image!("icons/36x36.png");
    #[cfg(not(target_os = "macos"))]
    let icon = tauri::include_image!("icons/icon.png");
    TrayIconBuilder::with_id(PANEL)
        .icon_templated(icon)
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
        })
        .build(app)?;
    Ok(())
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
        || matches!(action, Action::Settings)
        || (matches!(action, Action::Activate) && main.is_some())
    {
        let window = match main {
            Some(window) => window,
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
    let effect = if cfg!(windows) {
        Effect::Acrylic
    } else if panel {
        Effect::Popover
    } else {
        Effect::Sidebar
    };
    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::default())
        .title("NotLate")
        .visible(false)
        .transparent(true)
        .effects(EffectsBuilder::new().effect(effect).radius(12.0).build())
        .on_navigation(move |url| trusted_url(url, dev_url.as_ref()))
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .disable_drag_drop_handler()
        .maximizable(false);
    if !panel {
        return builder
            .inner_size(800., 560.)
            .min_inner_size(720., 520.)
            .center()
            .build();
    }
    let window = builder
        .inner_size(320., 360.)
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
}
