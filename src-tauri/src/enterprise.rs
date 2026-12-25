use crate::ocr;
use serde::Serialize;
use std::{
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};
use tauri::{
    AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    webview::{NewWindowResponse, PageLoadEvent},
};

const ENTERPRISE: &str = "enterprise";
const PAGE_TIMEOUT: Duration = Duration::from_secs(15);
const CAPTCHA_TIMEOUT: Duration = Duration::from_secs(5);
static BUSY: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Shift {
    Arrival,
    Departure,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Outcome {
    pub(crate) verified: bool,
    pub(crate) submitted: bool,
    pub(crate) webview_created: bool,
    pub(crate) code: &'static str,
    pub(crate) message: String,
    pub(crate) page: Option<&'static str>,
    pub(crate) arrival: Option<String>,
    pub(crate) departure: Option<String>,
    pub(crate) credential_invalid: bool,
}

#[derive(Clone, Debug, Default)]
struct PageProbe {
    title: String,
    path: String,
    login_form: bool,
    captcha: bool,
    portal: bool,
    captcha_src: String,
    device_verify: bool,
    login_error: String,
    attendance_hint: String,
    arrival: Option<String>,
    departure: Option<String>,
    early_leave: bool,
}

struct SessionGuard<'a> {
    app: &'a AppHandle,
}

impl Drop for SessionGuard<'_> {
    fn drop(&mut self) {
        close(self.app);
        BUSY.store(false, Ordering::SeqCst);
    }
}

pub(crate) fn navigation_allowed(url: &Url) -> bool {
    if url.as_str() == "about:blank" {
        return true;
    }
    url.scheme() == "http"
        && url.host_str() == Some("neis.ffcs.cn")
        && url.username().is_empty()
        && url.password().is_none()
        && url.port().is_none()
}

pub(crate) fn classify(
    path: &str,
    title: &str,
    login_form: bool,
    captcha: bool,
    portal: bool,
) -> &'static str {
    if login_form && captcha && path.starts_with("/cas/") {
        "casLogin"
    } else if portal
        || title.contains("信息门户")
        || path.starts_with("/layout")
        || path == "/login"
    {
        "portal"
    } else {
        "unknown"
    }
}

pub(crate) async fn login(
    app: &AppHandle,
    address: &str,
    account: &str,
    password: &str,
) -> Result<Outcome, &'static str> {
    run_task(app, address, account, password, true, None).await
}

pub(crate) async fn refresh(
    app: &AppHandle,
    address: &str,
    account: &str,
    password: &str,
) -> Result<Outcome, &'static str> {
    run_task(app, address, account, password, false, None).await
}

pub(crate) async fn attempt(
    app: &AppHandle,
    address: &str,
    account: &str,
    password: &str,
    shift: Shift,
) -> Result<Outcome, &'static str> {
    run_task(app, address, account, password, false, Some(shift)).await
}

async fn run_task(
    app: &AppHandle,
    address: &str,
    account: &str,
    password: &str,
    interactive: bool,
    punch: Option<Shift>,
) -> Result<Outcome, &'static str> {
    if account.is_empty() || password.is_empty() {
        return Err("尚未配置账号或密码");
    }
    let start = Url::parse(address).map_err(|_| "网站地址无效")?;
    if !navigation_allowed(&start) {
        return Err("网站地址无效");
    }
    if BUSY
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return Err("企业页面正在检查");
    }
    let _guard = SessionGuard { app };
    close(app);

    let (tx, rx) = mpsc::channel();
    let window = WebviewWindowBuilder::new(app, ENTERPRISE, WebviewUrl::External(start))
        .title("NotLate 企业登录")
        .visible(interactive)
        .focused(interactive)
        .skip_taskbar(!interactive)
        .incognito(true)
        .inner_size(1100.0, 760.0)
        .on_navigation(navigation_allowed)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_page_load(move |_window, payload| {
            if payload.event() == PageLoadEvent::Finished {
                let _ = tx.send(payload.url().clone());
            }
        })
        .build()
        .map_err(|_| "无法创建企业页面")?;

    wait_for_login_or_timeout(&window, rx).await?;
    let mut probe = probe(&window).unwrap_or_default();
    if classify(
        &probe.path,
        &probe.title,
        probe.login_form,
        probe.captcha,
        probe.portal,
    ) != "casLogin"
    {
        return Ok(observe_outcome(
            &probe,
            false,
            "已打开企业页面，尚未进入登录页",
        ));
    }

    probe = wait_for_captcha(&window).await.unwrap_or(probe);
    if !probe.captcha_src.starts_with("data:image/png;base64,")
        && let Ok(src) = fetch_captcha_src(&window)
    {
        probe.captcha_src = src;
    }
    let Some(image) = decode_data_url(&probe.captcha_src) else {
        return Ok(failed_outcome(true, "登录页图像未就绪，未提交登录"));
    };
    let resource = app.path().resource_dir().ok();
    let dir = ocr::model_dir(resource.as_deref());
    let recognized = tauri::async_runtime::spawn_blocking(move || ocr::recognize(&dir, &image))
        .await
        .map_err(|_| "本地识别任务失败")?
        .map_err(|_| "本地识别未完成，未提交登录")?;
    fill_and_submit(&window, account, password, &recognized.text)?;

    let settled = wait_for_auth_result(&window).await?;
    let finished = if settled.device_verify {
        let _ = window.show();
        let _ = window.set_focus();
        let after = wait_for_manual_verify(&window).await?;
        let finished = finish_login(&after);
        if finished.verified {
            let observed = wait_for_attendance(&window).await.unwrap_or(after);
            finish_login(&observed)
        } else {
            finished
        }
    } else {
        let finished = finish_login(&settled);
        if finished.verified {
            let observed = wait_for_attendance(&window).await.unwrap_or(settled);
            finish_login(&observed)
        } else {
            finished
        }
    };
    if let Some(shift) = punch
        && finished.verified
    {
        return punch_shift(&window, shift, finished).await;
    }
    Ok(finished)
}

fn observe_outcome(probe: &PageProbe, verified: bool, fallback: &str) -> Outcome {
    let page = classify(
        &probe.path,
        &probe.title,
        probe.login_form,
        probe.captcha,
        probe.portal,
    );
    let mut message = fallback.to_string();
    if verified {
        message = match (&probe.arrival, &probe.departure) {
            (Some(arrival), Some(departure)) => format!("上班 {arrival}，下班 {departure}"),
            (Some(arrival), None) => format!("上班 {arrival}，下班未完成"),
            (None, Some(departure)) => format!("上班未完成，下班 {departure}"),
            (None, None) => "已登录，当日考勤尚未完成".into(),
        };
    }
    Outcome {
        verified,
        submitted: false,
        webview_created: true,
        code: if verified { "AUTH_OK" } else { "PAGE_OBSERVED" },
        message,
        page: Some(page),
        arrival: probe.arrival.clone(),
        departure: probe.departure.clone(),
        credential_invalid: false,
    }
}

fn failed_outcome(webview_created: bool, message: &str) -> Outcome {
    let credential_invalid = message.contains("账号校验失败") || message.contains("账号不可用");
    Outcome {
        verified: false,
        submitted: false,
        webview_created,
        code: "AUTH_FAILED",
        message: message.into(),
        page: Some("casLogin"),
        arrival: None,
        departure: None,
        credential_invalid,
    }
}

fn classify_login_error(error: &str) -> &'static str {
    if error.is_empty() {
        "登录未完成，仍停留在登录页"
    } else if error.contains("验证码") {
        "登录未完成，登录页提示图像校验失败"
    } else if error.contains("锁定") || error.contains("冻结") {
        "登录未完成，登录页提示账号不可用"
    } else if error.contains("密码") || error.contains("账号") || error.contains("用户") {
        "登录未完成，登录页提示账号校验失败"
    } else {
        "登录未完成，登录页返回错误"
    }
}

fn finish_login(probe: &PageProbe) -> Outcome {
    if probe.device_verify {
        return Outcome {
            verified: false,
            submitted: false,
            webview_created: true,
            code: "AUTH_NEEDS_MANUAL",
            message: "需要完成本人设备验证后才能确认登录".into(),
            page: Some("casLogin"),
            arrival: None,
            departure: None,
            credential_invalid: false,
        };
    }
    let page = classify(
        &probe.path,
        &probe.title,
        probe.login_form,
        probe.captcha,
        probe.portal,
    );
    if page == "casLogin" {
        let message = classify_login_error(&probe.login_error);
        return failed_outcome(true, message);
    }
    observe_outcome(probe, page != "casLogin", "已离开登录页")
}

fn fill_and_submit(
    window: &WebviewWindow,
    account: &str,
    password: &str,
    captcha: &str,
) -> Result<(), &'static str> {
    let account = serde_json::to_string(account).map_err(|_| "账号无效")?;
    let password = serde_json::to_string(password).map_err(|_| "密码无效")?;
    let captcha = serde_json::to_string(captcha).map_err(|_| "识别结果无效")?;
    let script = format!(
        r##"(function() {{
            var name = document.querySelector("#name");
            var pwd = document.querySelector("#pwd");
            var captcha = document.querySelector("#captcha");
            if (!name || !pwd || !captcha || typeof submit !== "function") return "missing";
            name.value = {account};
            pwd.value = {password};
            captcha.value = {captcha};
            submit();
            return "submitted";
        }})()"##
    );
    let (tx, rx) = mpsc::channel();
    window
        .eval_with_callback(script, move |value| {
            let _ = tx.send(value);
        })
        .map_err(|_| "无法填写登录页")?;
    let raw = rx
        .recv_timeout(Duration::from_secs(8))
        .map_err(|_| "填写登录页超时")?;
    if raw.contains("submitted") {
        Ok(())
    } else {
        Err("登录页结构已变化，未提交")
    }
}

async fn punch_shift(
    window: &WebviewWindow,
    shift: Shift,
    before: Outcome,
) -> Result<Outcome, &'static str> {
    let already = match shift {
        Shift::Arrival => before.arrival.clone(),
        Shift::Departure => before.departure.clone(),
    };
    if already.is_some() {
        let mut outcome = before;
        outcome.message = match shift {
            Shift::Arrival => "上班已完成，未重复提交".into(),
            Shift::Departure => "下班已完成，未重复提交".into(),
        };
        return Ok(outcome);
    }
    let probe = probe(window)?;
    if probe.early_leave {
        let mut outcome = before;
        outcome.code = "ATTENDANCE_BLOCKED";
        outcome.message = "企业平台提示提前离岗，未自动处理".into();
        return Ok(outcome);
    }
    click_shift(window, shift)?;
    let observed = wait_for_punch(window, shift).await?;
    let mut outcome = finish_login(&observed);
    let done = match shift {
        Shift::Arrival => outcome.arrival.is_some(),
        Shift::Departure => outcome.departure.is_some(),
    };
    if done {
        outcome.submitted = true;
        outcome.code = "ATTENDANCE_OK";
        outcome.message = match shift {
            Shift::Arrival => format!("上班已完成 {}", outcome.arrival.clone().unwrap_or_default()),
            Shift::Departure => {
                format!(
                    "下班已完成 {}",
                    outcome.departure.clone().unwrap_or_default()
                )
            }
        };
    } else {
        outcome.code = "ATTENDANCE_UNKNOWN";
        outcome.message = "已提交考勤，结果尚未确认".into();
    }
    Ok(outcome)
}

fn click_shift(window: &WebviewWindow, shift: Shift) -> Result<(), &'static str> {
    let selector = match shift {
        Shift::Arrival => ".box-in",
        Shift::Departure => ".box-out",
    };
    let script = format!(
        r##"(function() {{
            var node = document.querySelector("{selector}");
            if (!node) return "missing";
            node.click();
            return "clicked";
        }})()"##
    );
    let (tx, rx) = mpsc::channel();
    window
        .eval_with_callback(script, move |value| {
            let _ = tx.send(value);
        })
        .map_err(|_| "无法提交考勤")?;
    let raw = rx
        .recv_timeout(Duration::from_secs(8))
        .map_err(|_| "提交考勤超时")?;
    if raw.contains("clicked") {
        Ok(())
    } else {
        Err("考勤页面结构已变化，未提交")
    }
}

async fn wait_for_punch(window: &WebviewWindow, shift: Shift) -> Result<PageProbe, &'static str> {
    let deadline = Instant::now() + Duration::from_secs(12);
    loop {
        let probe = probe(window)?;
        let done = match shift {
            Shift::Arrival => probe.arrival.is_some(),
            Shift::Departure => probe.departure.is_some(),
        };
        if done || probe.early_leave || Instant::now() >= deadline {
            return Ok(probe);
        }
        sleep_ms(300).await?;
    }
}

async fn wait_for_attendance(window: &WebviewWindow) -> Result<PageProbe, &'static str> {
    let deadline = Instant::now() + Duration::from_secs(12);
    loop {
        let probe = probe(window)?;
        let ready = probe.path.starts_with("/layout") && !probe.attendance_hint.is_empty();
        if ready || Instant::now() >= deadline {
            return Ok(probe);
        }
        sleep_ms(300).await?;
    }
}

async fn wait_for_auth_result(window: &WebviewWindow) -> Result<PageProbe, &'static str> {
    let deadline = Instant::now() + Duration::from_secs(20);
    loop {
        let probe = probe(window)?;
        if probe.device_verify
            || !probe.login_error.is_empty()
            || classify(
                &probe.path,
                &probe.title,
                probe.login_form,
                probe.captcha,
                probe.portal,
            ) != "casLogin"
        {
            return Ok(probe);
        }
        if Instant::now() >= deadline {
            return Ok(probe);
        }
        sleep_ms(300).await?;
    }
}

async fn wait_for_manual_verify(window: &WebviewWindow) -> Result<PageProbe, &'static str> {
    let deadline = Instant::now() + Duration::from_secs(120);
    loop {
        let probe = probe(window)?;
        if !probe.device_verify
            && classify(
                &probe.path,
                &probe.title,
                probe.login_form,
                probe.captcha,
                probe.portal,
            ) != "casLogin"
        {
            return Ok(probe);
        }
        if Instant::now() >= deadline {
            return Ok(probe);
        }
        sleep_ms(500).await?;
    }
}

async fn sleep_ms(ms: u64) -> Result<(), &'static str> {
    tauri::async_runtime::spawn_blocking(move || std::thread::sleep(Duration::from_millis(ms)))
        .await
        .map_err(|_| "等待企业页面超时")
}

async fn wait_for_login_or_timeout(
    window: &WebviewWindow,
    rx: mpsc::Receiver<Url>,
) -> Result<(), &'static str> {
    let rx = std::sync::Arc::new(Mutex::new(rx));
    recv_page(rx.clone(), PAGE_TIMEOUT)
        .await?
        .ok_or("企业页面加载超时")?;
    let deadline = Instant::now() + Duration::from_secs(8);
    loop {
        if let Ok(probe) = probe(window)
            && classify(
                &probe.path,
                &probe.title,
                probe.login_form,
                probe.captcha,
                probe.portal,
            ) == "casLogin"
        {
            return Ok(());
        }
        if Instant::now() >= deadline {
            return Ok(());
        }
        let _ = recv_page(rx.clone(), Duration::from_millis(400)).await?;
    }
}

async fn wait_for_captcha(window: &WebviewWindow) -> Result<PageProbe, &'static str> {
    let deadline = Instant::now() + CAPTCHA_TIMEOUT;
    loop {
        let probe = probe(window)?;
        if probe.captcha_src.starts_with("data:image/png;base64,") {
            return Ok(probe);
        }
        if Instant::now() >= deadline {
            return Ok(probe);
        }
        tauri::async_runtime::spawn_blocking(|| std::thread::sleep(Duration::from_millis(200)))
            .await
            .map_err(|_| "读取企业页面状态超时")?;
    }
}

fn fetch_captcha_src(window: &WebviewWindow) -> Result<String, &'static str> {
    let (tx, rx) = mpsc::channel();
    window
        .eval_with_callback(
            r##"JSON.stringify((function () {
                try {
                    var xhr = new XMLHttpRequest();
                    xhr.open("GET", "/cas/captcha", false);
                    xhr.send();
                    var res = JSON.parse(xhr.responseText);
                    return (res && res.data && res.data.image) || "";
                } catch (e) {
                    return "";
                }
            })())"##,
            move |value| {
                let _ = tx.send(value);
            },
        )
        .map_err(|_| "无法读取登录页图像")?;
    let raw = rx
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| "读取登录页图像超时")?;
    let value: serde_json::Value = serde_json::from_str(&raw).map_err(|_| "登录页图像无效")?;
    if let Some(text) = value.as_str() {
        if text.starts_with('"') {
            let inner: serde_json::Value =
                serde_json::from_str(text).map_err(|_| "登录页图像无效")?;
            return Ok(inner.as_str().unwrap_or("").to_string());
        }
        return Ok(text.to_string());
    }
    Ok(String::new())
}

async fn recv_page(
    rx: std::sync::Arc<Mutex<mpsc::Receiver<Url>>>,
    timeout: Duration,
) -> Result<Option<Url>, &'static str> {
    tauri::async_runtime::spawn_blocking(move || {
        let guard = rx.lock().map_err(|_| "企业页面加载超时")?;
        match guard.recv_timeout(timeout) {
            Ok(url) => Ok(Some(url)),
            Err(mpsc::RecvTimeoutError::Timeout) => Ok(None),
            Err(mpsc::RecvTimeoutError::Disconnected) => Err("企业页面已关闭"),
        }
    })
    .await
    .map_err(|_| "企业页面加载超时")?
}

fn probe(window: &WebviewWindow) -> Result<PageProbe, &'static str> {
    let (tx, rx) = mpsc::channel();
    window
        .eval_with_callback(
            r##"JSON.stringify({
                title: document.title || "",
                path: location.pathname || "",
                loginForm: !!document.querySelector("#fm1"),
                captcha: !!document.querySelector("#captchaImg"),
                portal: !!document.querySelector("#app"),
                captchaSrc: (document.querySelector("#captchaImg") || {}).src || "",
                deviceVerify: ((document.querySelector("#deviceVerifyRequired") || {}).value === "true")
                    || (((document.querySelector("#device-verify-box") || {}).style || {}).display === "block"),
                loginError: ((document.querySelector("#msg") || {}).innerText || "").slice(0, 40),
                attendanceHint: (function () {
                    function textOf(node) {
                        return node ? (node.innerText || "").replace(/\s+/g, " ").trim() : "";
                    }
                    var parts = [
                        textOf(document.querySelector(".box-in")),
                        textOf(document.querySelector(".box-out")),
                        textOf(document.querySelector(".attendance-num"))
                    ].filter(Boolean);
                    if (parts.length) return parts.join("；");
                    var text = (document.body && document.body.innerText) || "";
                    var found = [];
                    ["上班打卡", "下班打卡", "考勤异常"].forEach(function (key) {
                        var at = text.indexOf(key);
                        if (at >= 0) found.push(text.slice(at, at + 24).replace(/\s+/g, " ").trim());
                    });
                    return found.join("；");
                })(),
                arrivalText: ((document.querySelector(".box-in") || {}).innerText || "").replace(/\s+/g, " ").trim(),
                departureText: ((document.querySelector(".box-out") || {}).innerText || "").replace(/\s+/g, " ").trim(),
                earlyLeave: (((document.body && document.body.innerText) || "").indexOf("提前离岗") >= 0)
            })"##,
            move |value| {
                let _ = tx.send(value);
            },
        )
        .map_err(|_| "无法读取企业页面状态")?;
    let raw = rx
        .recv_timeout(Duration::from_secs(5))
        .map_err(|_| "读取企业页面状态超时")?;
    parse_probe(&raw)
}

fn parse_probe(raw: &str) -> Result<PageProbe, &'static str> {
    let value: serde_json::Value = serde_json::from_str(raw).map_err(|_| "企业页面状态无效")?;
    let object = if let Some(text) = value.as_str() {
        serde_json::from_str(text).map_err(|_| "企业页面状态无效")?
    } else {
        value
    };
    Ok(PageProbe {
        title: object
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .into(),
        path: object
            .get("path")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .into(),
        login_form: object.get("loginForm").and_then(|v| v.as_bool()) == Some(true),
        captcha: object.get("captcha").and_then(|v| v.as_bool()) == Some(true),
        portal: object.get("portal").and_then(|v| v.as_bool()) == Some(true),
        captcha_src: object
            .get("captchaSrc")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .into(),
        device_verify: object.get("deviceVerify").and_then(|v| v.as_bool()) == Some(true),
        login_error: object
            .get("loginError")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .into(),
        attendance_hint: object
            .get("attendanceHint")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .chars()
            .take(80)
            .collect(),
        arrival: clock_from(
            object
                .get("arrivalText")
                .and_then(|v| v.as_str())
                .unwrap_or(""),
        ),
        departure: clock_from(
            object
                .get("departureText")
                .and_then(|v| v.as_str())
                .unwrap_or(""),
        ),
        early_leave: object.get("earlyLeave").and_then(|v| v.as_bool()) == Some(true),
    })
}

fn clock_from(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let mut index = 0;
    while index + 4 < bytes.len() {
        if bytes[index].is_ascii_digit()
            && bytes[index + 1].is_ascii_digit()
            && bytes[index + 2] == b':'
            && bytes[index + 3].is_ascii_digit()
            && bytes[index + 4].is_ascii_digit()
        {
            let value = &text[index..index + 5];
            if value[0..2].parse::<u8>().is_ok_and(|h| h < 24)
                && value[3..5].parse::<u8>().is_ok_and(|m| m < 60)
            {
                return Some(value.to_string());
            }
        }
        index += 1;
    }
    None
}

fn decode_data_url(src: &str) -> Option<Vec<u8>> {
    let data = src.strip_prefix("data:image/png;base64,")?;
    decode_base64(data)
}

fn decode_base64(input: &str) -> Option<Vec<u8>> {
    let table = base64_table();
    let mut values = Vec::with_capacity(input.len());
    for byte in input.bytes() {
        if byte == b'=' || byte.is_ascii_whitespace() {
            continue;
        }
        let value = *table.get(byte as usize)?;
        if value == 0xFF {
            return None;
        }
        values.push(value);
    }
    let mut out = Vec::with_capacity(values.len() * 3 / 4);
    for chunk in values.chunks(4) {
        let a = *chunk.first()?;
        let b = *chunk.get(1)?;
        out.push((a << 2) | (b >> 4));
        if let Some(c) = chunk.get(2) {
            out.push((b << 4) | (c >> 2));
            if let Some(d) = chunk.get(3) {
                out.push((c << 6) | d);
            }
        }
    }
    Some(out)
}

fn base64_table() -> &'static [u8; 256] {
    static TABLE: OnceLock<[u8; 256]> = OnceLock::new();
    TABLE.get_or_init(|| {
        let mut table = [0xFF; 256];
        for (index, byte) in (b'A'..=b'Z').enumerate() {
            table[byte as usize] = index as u8;
        }
        for (index, byte) in (b'a'..=b'z').enumerate() {
            table[byte as usize] = (index as u8) + 26;
        }
        for (index, byte) in (b'0'..=b'9').enumerate() {
            table[byte as usize] = (index as u8) + 52;
        }
        table[b'+' as usize] = 62;
        table[b'/' as usize] = 63;
        table
    })
}

fn close(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(ENTERPRISE) {
        let _ = window.clear_all_browsing_data();
        let _ = window.destroy();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_observed_cas_host_and_rejects_unrelated_navigation() {
        assert!(navigation_allowed(
            &Url::parse("http://neis.ffcs.cn/cas/login?service=callback").unwrap()
        ));
        assert!(navigation_allowed(
            &Url::parse("http://neis.ffcs.cn/cas/oauth2.0/authorize").unwrap()
        ));
        assert!(navigation_allowed(
            &Url::parse("http://neis.ffcs.cn/login").unwrap()
        ));
        assert!(!navigation_allowed(
            &Url::parse("https://neis.ffcs.cn/cas/login").unwrap()
        ));
        assert!(!navigation_allowed(
            &Url::parse("http://bem.ffcs.cn:81/mis/Images/EISLogin/360.zip").unwrap()
        ));
        assert!(!navigation_allowed(
            &Url::parse("http://oeis.ffcs.cn/").unwrap()
        ));
        assert!(!navigation_allowed(
            &Url::parse("http://ai_portal.ffcs.cn:30055/").unwrap()
        ));
        assert!(!navigation_allowed(
            &Url::parse("http://user:secret@neis.ffcs.cn/").unwrap()
        ));
        assert_eq!(
            classify("/cas/login", "登录页", true, true, false),
            "casLogin"
        );
        assert_eq!(
            classify("/", "FFCS-EIS“一站式”信息门户", false, false, true),
            "portal"
        );
        let png = decode_data_url("data:image/png;base64,iVBORw0KGgo=").unwrap();
        assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
        assert_eq!(
            clock_from("进入办公室 已打卡 08:25").as_deref(),
            Some("08:25")
        );
        assert_eq!(clock_from("离开办公室 下班"), None);
    }
}
