use crate::{
    attendance::{self, Trigger},
    calendar::{self, DayMark},
    config::{Config, Plan, PreferenceUpdate},
    log::Logger,
    records::{ExecutionRecord, RecordFile},
    scheduler::{self, NextRun},
    storage::{read_json, write_json},
    system,
};
use serde::{Deserialize, Serialize};
use std::{
    collections::BTreeMap,
    io,
    path::{Path, PathBuf},
    sync::{
        Mutex,
        atomic::{AtomicBool, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};

#[derive(Clone, Copy, Debug, Default, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Theme {
    #[default]
    System,
    Light,
    Dark,
}

impl Theme {
    pub(crate) fn native(self) -> Option<tauri::Theme> {
        match self {
            Self::System => None,
            Self::Dark => Some(tauri::Theme::Dark),
            Self::Light => Some(tauri::Theme::Light),
        }
    }
}

#[derive(Default, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Appearance {
    theme: Theme,
}

#[derive(Clone, Copy, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Page {
    Schedule,
    Records,
    #[default]
    Settings,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Snapshot {
    pub(crate) theme: Theme,
    pub(crate) storage_warning: bool,
    pub(crate) config_warning: bool,
    pub(crate) records_warning: bool,
    pub(crate) enabled: bool,
    pub(crate) next: Option<NextRun>,
    pub(crate) day_kind: &'static str,
    pub(crate) calendar_covered: bool,
    version: &'static str,
    page: Page,
    #[serde(skip)]
    pub(crate) first_launch: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PublicPreferences {
    address: String,
    account: String,
    has_password: bool,
    verified: bool,
    autostart: bool,
    notifications: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AppSnapshot {
    #[serde(flatten)]
    desktop: Snapshot,
    plan: PlanView,
    preferences: PublicPreferences,
    records: Vec<ExecutionRecord>,
    calendar_years: Vec<i32>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlanView {
    enabled: bool,
    times: crate::config::Times,
    triggers: crate::config::ShiftTriggers,
    overrides: BTreeMap<String, crate::config::Override>,
    calendar: BTreeMap<String, DayMark>,
}

struct Inner {
    snapshot: Snapshot,
    config: Config,
    records: RecordFile,
}

pub(crate) struct AppState {
    appearance_path: PathBuf,
    config_path: PathBuf,
    records_path: PathBuf,
    logger: Logger,
    inner: Mutex<Inner>,
    busy: AtomicBool,
    session_verified: AtomicBool,
}

impl AppState {
    pub(crate) fn load_in(config_dir: &Path, data_dir: &Path, log_dir: &Path) -> Self {
        let appearance_path = config_dir.join("appearance.json");
        let config_path = config_dir.join("config.json");
        let records_path = data_dir.join("records.json");
        let logger = Logger::open(log_dir);
        let appearance = read_json::<Appearance>(&appearance_path);
        let first_launch = matches!(&appearance, Err(e) if e.kind() == io::ErrorKind::NotFound)
            && !config_path.exists();
        let storage_warning = !first_launch && appearance.is_err() && appearance_path.exists();
        let (config, config_warning) = load_config(&config_path, first_launch);
        let (records, records_warning) = load_records(&records_path);
        if config_warning {
            logger.write("WARN", "配置损坏，已恢复默认并关闭自动执行");
        }
        if records_warning {
            logger.write("WARN", "执行记录损坏，已重新初始化本地记录");
        }
        if config.preferences.autostart && system::set_autostart(true).is_err() {
            logger.write("WARN", "无法同步开机启动项");
        }
        logger.write("INFO", "应用状态已加载");
        let snapshot = Snapshot {
            first_launch,
            page: Page::default(),
            storage_warning,
            config_warning,
            records_warning,
            enabled: config.plan.enabled,
            next: compute_next(&config.plan),
            day_kind: current_day_kind(&config.plan),
            calendar_covered: calendar::covered_years()
                .contains(&today().get(0..4).and_then(|y| y.parse().ok()).unwrap_or(0)),
            theme: appearance.unwrap_or_default().theme,
            version: env!("CARGO_PKG_VERSION"),
        };
        Self {
            appearance_path,
            config_path,
            records_path,
            logger,
            inner: Mutex::new(Inner {
                snapshot,
                config,
                records,
            }),
            busy: AtomicBool::new(false),
            session_verified: AtomicBool::new(false),
        }
    }

    pub(crate) fn set_session_verified(&self, verified: bool) {
        self.session_verified.store(verified, Ordering::SeqCst);
    }

    pub(crate) fn run_due(&self, trigger: Trigger) -> io::Result<AppSnapshot> {
        if self
            .busy
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return self.app_snapshot();
        }
        let result = self.run_due_locked(trigger);
        self.busy.store(false, Ordering::SeqCst);
        result
    }

    fn run_due_locked(&self, trigger: Trigger) -> io::Result<AppSnapshot> {
        let mut inner = self.lock()?;
        let date = today();
        let now = now_time();
        let executed_at = format!("{date}T{now}:00+08:00");
        let due = attendance::due_shifts(
            &date,
            &now,
            &inner.config.plan,
            &calendar::official(),
            &inner.records.records,
            trigger,
        );
        if due.is_empty() {
            drop(inner);
            return self.refresh_schedule();
        }
        let notify = inner.config.preferences.notifications && trigger != Trigger::Manual;
        let mut notes = Vec::new();
        for (shift, decision) in due {
            if let attendance::Decision::Record { result, reason } = decision {
                inner.records.records.push(attendance::record(
                    &date,
                    &executed_at,
                    shift,
                    trigger,
                    result,
                    reason,
                ));
                notes.push(reason);
                self.logger.write("INFO", reason);
            }
        }
        inner.records.prune(&date);
        write_json(&self.records_path, &inner.records)?;
        inner.snapshot.next = compute_next(&inner.config.plan);
        inner.snapshot.day_kind = current_day_kind(&inner.config.plan);
        drop(inner);
        if notify {
            for reason in notes {
                let _ = system::notify("NotLate", reason);
            }
        }
        self.app_snapshot()
    }

    pub(crate) fn service_login(&self) -> io::Result<(String, String, String)> {
        let inner = self.lock()?;
        Ok((
            inner.config.preferences.address.clone(),
            inner.config.preferences.account.clone(),
            inner.config.preferences.password.clone(),
        ))
    }

    pub(crate) fn log(&self, level: &str, message: &str) {
        self.logger.write(level, message);
    }

    pub(crate) fn snapshot(&self) -> io::Result<Snapshot> {
        self.inner
            .lock()
            .map(|inner| inner.snapshot.clone())
            .map_err(|_| io::Error::other("state unavailable"))
    }

    pub(crate) fn app_snapshot(&self) -> io::Result<AppSnapshot> {
        let inner = self
            .inner
            .lock()
            .map_err(|_| io::Error::other("state unavailable"))?;
        Ok(AppSnapshot {
            desktop: inner.snapshot.clone(),
            plan: PlanView {
                enabled: inner.config.plan.enabled,
                times: inner.config.plan.times.clone(),
                triggers: inner.config.plan.triggers.clone(),
                overrides: inner.config.plan.overrides.clone(),
                calendar: calendar::official(),
            },
            preferences: public_preferences(
                &inner.config.preferences,
                self.session_verified.load(Ordering::SeqCst),
            ),
            records: inner.records.records.clone(),
            calendar_years: calendar::covered_years().to_vec(),
        })
    }

    pub(crate) fn refresh_schedule(&self) -> io::Result<AppSnapshot> {
        let mut inner = self.lock()?;
        inner.records.prune(&today());
        inner.snapshot.next = compute_next(&inner.config.plan);
        inner.snapshot.day_kind = current_day_kind(&inner.config.plan);
        inner.snapshot.calendar_covered = calendar::covered_years()
            .contains(&today().get(0..4).and_then(|y| y.parse().ok()).unwrap_or(0));
        drop(inner);
        self.app_snapshot()
    }

    pub(crate) fn millis_until_refresh(&self) -> io::Result<std::time::Duration> {
        let inner = self.lock()?;
        let now = now_time();
        let mut minutes = minutes_until_midnight(&now);
        if let Some(next) = compute_next(&inner.config.plan)
            && next.date == today()
        {
            minutes = minutes.min(minutes_until(&now, &next.time).max(1));
        }
        Ok(std::time::Duration::from_secs(minutes * 60))
    }

    pub(crate) fn request_page(&self, page: Page) -> io::Result<()> {
        let mut inner = self
            .inner
            .lock()
            .map_err(|_| io::Error::other("state unavailable"))?;
        inner.snapshot.page = page;
        Ok(())
    }

    pub(crate) fn set_theme(&self, theme: Theme) -> io::Result<Snapshot> {
        let mut inner = self.lock()?;
        let result = write_json(&self.appearance_path, &Appearance { theme });
        if inner.snapshot.first_launch {
            inner.snapshot.first_launch = false;
            inner.snapshot.storage_warning = result.is_err();
        }
        result?;
        inner.snapshot.theme = theme;
        inner.snapshot.storage_warning = false;
        self.logger.write("INFO", "外观偏好已保存");
        Ok(inner.snapshot.clone())
    }

    pub(crate) fn save_plan(&self, plan: Plan) -> io::Result<AppSnapshot> {
        plan.validate().map_err(io::Error::other)?;
        // 账号未验证且传输安全未确认前，不允许打开自动执行。
        if plan.enabled {
            return Err(io::Error::other("自动执行尚未满足启用条件"));
        }
        let mut inner = self.lock()?;
        let mut config = inner.config.clone();
        config.plan = plan;
        write_json(&self.config_path, &config)?;
        inner.config = config;
        inner.snapshot.enabled = inner.config.plan.enabled;
        inner.snapshot.next = compute_next(&inner.config.plan);
        inner.snapshot.day_kind = current_day_kind(&inner.config.plan);
        inner.snapshot.config_warning = false;
        self.logger.write("INFO", "考勤计划已保存");
        drop(inner);
        self.app_snapshot()
    }

    pub(crate) fn save_preferences(
        &self,
        preferences: PreferenceUpdate,
    ) -> io::Result<AppSnapshot> {
        preferences.validate().map_err(io::Error::other)?;
        let mut inner = self.lock()?;
        if preferences.autostart != inner.config.preferences.autostart {
            system::set_autostart(preferences.autostart)
                .map_err(|_| io::Error::from(io::ErrorKind::PermissionDenied))?;
        }
        let credentials_changed = preferences.address != inner.config.preferences.address
            || preferences.account != inner.config.preferences.account
            || preferences.password.is_some();
        let mut config = inner.config.clone();
        config.preferences.address = preferences.address;
        config.preferences.account = preferences.account;
        if let Some(password) = preferences.password {
            config.preferences.password = password;
        }
        if credentials_changed {
            self.session_verified.store(false, Ordering::SeqCst);
        }
        config.preferences.autostart = preferences.autostart;
        config.preferences.notifications = preferences.notifications;
        write_json(&self.config_path, &config)?;
        inner.config = config;
        inner.snapshot.config_warning = false;
        self.logger.write("INFO", "服务偏好已保存");
        drop(inner);
        self.app_snapshot()
    }

    pub(crate) fn clear_records(&self) -> io::Result<AppSnapshot> {
        let mut inner = self.lock()?;
        let records = RecordFile::default();
        write_json(&self.records_path, &records)?;
        inner.records = records;
        inner.snapshot.records_warning = false;
        self.logger.write("INFO", "本地执行记录已清空");
        drop(inner);
        self.app_snapshot()
    }

    pub(crate) fn reset_settings(&self) -> io::Result<(Snapshot, AppSnapshot)> {
        let mut inner = self.lock()?;
        let account = inner.config.preferences.account.clone();
        let address = inner.config.preferences.address.clone();
        let password = inner.config.preferences.password.clone();
        if inner.config.preferences.autostart {
            system::set_autostart(false)
                .map_err(|_| io::Error::from(io::ErrorKind::PermissionDenied))?;
        }
        let mut config = Config::default();
        config.preferences.account = account;
        config.preferences.address = address;
        config.preferences.password = password;
        write_json(&self.config_path, &config)?;
        write_json(
            &self.appearance_path,
            &Appearance {
                theme: Theme::System,
            },
        )?;
        inner.config = config;
        inner.snapshot.theme = Theme::System;
        inner.snapshot.enabled = false;
        inner.snapshot.next = None;
        inner.snapshot.day_kind = current_day_kind(&inner.config.plan);
        inner.snapshot.storage_warning = false;
        inner.snapshot.config_warning = false;
        inner.snapshot.first_launch = false;
        self.session_verified.store(false, Ordering::SeqCst);
        self.logger.write("INFO", "已恢复默认设置并保留账号信息");
        let desktop = inner.snapshot.clone();
        drop(inner);
        Ok((desktop, self.app_snapshot()?))
    }

    fn lock(&self) -> io::Result<std::sync::MutexGuard<'_, Inner>> {
        self.inner
            .lock()
            .map_err(|_| io::Error::other("state unavailable"))
    }
}

fn public_preferences(
    preferences: &crate::config::Preferences,
    verified: bool,
) -> PublicPreferences {
    PublicPreferences {
        address: preferences.address.clone(),
        account: preferences.account.clone(),
        has_password: !preferences.password.is_empty(),
        verified,
        autostart: preferences.autostart,
        notifications: preferences.notifications,
    }
}

fn load_config(path: &Path, first_launch: bool) -> (Config, bool) {
    match read_json::<Config>(path) {
        Ok(config) if config.validate().is_ok() => (config, false),
        Err(error) if error.kind() == io::ErrorKind::NotFound || first_launch => {
            (Config::default(), false)
        }
        _ => {
            let mut config = Config::default();
            config.plan.enabled = false;
            (config, path.exists())
        }
    }
}

fn load_records(path: &Path) -> (RecordFile, bool) {
    match read_json::<RecordFile>(path) {
        Ok(mut records) => {
            records.prune(&today());
            (records, false)
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound => (RecordFile::default(), false),
        Err(_) => (RecordFile::default(), true),
    }
}

fn compute_next(plan: &Plan) -> Option<NextRun> {
    scheduler::next_run(&today(), &now_time(), plan, &calendar::official())
}

fn current_day_kind(plan: &Plan) -> &'static str {
    match calendar::day_kind(&today(), plan, &calendar::official()) {
        calendar::DayKind::Work => "work",
        calendar::DayKind::Rest => "rest",
        calendar::DayKind::Holiday => "holiday",
        calendar::DayKind::Makeup => "makeup",
        calendar::DayKind::Custom => "custom",
    }
}

fn today() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    // 使用本地偏移需要平台时区；先按 UTC+8 作为考勤时区候选，正式时区待确认。
    civil(secs + 8 * 3600)
}

fn minutes_until_midnight(now: &str) -> u64 {
    minutes_until(now, "24:00").max(1)
}

fn minutes_until(now: &str, target: &str) -> u64 {
    let parse = |value: &str| -> u64 {
        let hour = value
            .get(0..2)
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(0);
        let minute = value
            .get(3..5)
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(0);
        hour * 60 + minute
    };
    parse(target).saturating_sub(parse(now))
}

fn now_time() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0)
        + 8 * 3600;
    let day = secs.rem_euclid(86400);
    format!("{:02}:{:02}", day / 3600, (day % 3600) / 60)
}

fn civil(secs: i64) -> String {
    let days = secs.div_euclid(86400);
    let mut year = 1970;
    let mut remain = days;
    loop {
        let length = if leap(year) { 366 } else { 365 };
        if remain < length {
            break;
        }
        remain -= length;
        year += 1;
    }
    let mut month = 1;
    loop {
        let length = match month {
            1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
            4 | 6 | 9 | 11 => 30,
            2 if leap(year) => 29,
            2 => 28,
            _ => 31,
        };
        if remain < length {
            break;
        }
        remain -= length;
        month += 1;
    }
    format!("{year:04}-{month:02}-{:02}", remain + 1)
}

fn leap(year: i64) -> bool {
    year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::TimeRule;
    use std::fs;

    #[test]
    fn silent_launch_does_not_skip_settings_and_only_committed_changes_survive() -> io::Result<()> {
        let dir = std::env::temp_dir().join(format!("notlate-test-{}", std::process::id()));
        fs::create_dir(&dir)?;
        let state = AppState::load_in(&dir, &dir, &dir.join("logs"));
        assert!(!state.appearance_path.exists());
        assert!(state.snapshot()?.first_launch);
        assert_eq!(state.snapshot()?.theme, Theme::System);
        assert!(!state.set_theme(Theme::System)?.first_launch);
        state.set_theme(Theme::Dark)?;
        let state = AppState::load_in(&dir, &dir, &dir.join("logs"));
        assert!(!state.snapshot()?.first_launch);
        assert_eq!(
            serde_json::to_value(state.snapshot()?)?,
            serde_json::json!({
                "theme": "dark",
                "storageWarning": false,
                "configWarning": false,
                "recordsWarning": false,
                "enabled": false,
                "next": null,
                "dayKind": current_day_kind(&Plan::default()),
                "calendarCovered": calendar::covered_years()
                    .contains(&today().get(0..4).and_then(|y| y.parse().ok()).unwrap_or(0)),
                "version": env!("CARGO_PKG_VERSION"),
                "page": "settings"
            })
        );
        fs::remove_file(&state.appearance_path)?;
        fs::create_dir(&state.appearance_path)?;
        assert!(state.set_theme(Theme::Light).is_err());
        assert_eq!(state.snapshot()?.theme, Theme::Dark);
        fs::remove_dir(&state.appearance_path)?;
        fs::write(&state.appearance_path, br#"{"theme":"unexpected"}"#)?;
        let state = AppState::load_in(&dir, &dir, &dir.join("logs"));
        assert!(state.snapshot()?.storage_warning);
        assert_eq!(state.snapshot()?.theme, Theme::System);
        assert!(!state.set_theme(Theme::Light)?.storage_warning);
        fs::remove_dir_all(dir)
    }

    #[test]
    fn corrupt_config_restores_defaults_and_plan_save_rejects_automatic_execution() -> io::Result<()>
    {
        let dir = std::env::temp_dir().join(format!("notlate-config-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir(&dir)?;
        fs::write(dir.join("config.json"), b"{")?;
        let state = AppState::load_in(&dir, &dir, &dir.join("logs"));
        assert!(state.snapshot()?.config_warning);
        assert!(!state.snapshot()?.enabled);
        let mut plan = Plan::default();
        plan.times.arrival = TimeRule::Fixed {
            start: Some("08:12".into()),
        };
        state.save_plan(plan.clone())?;
        plan.enabled = true;
        assert!(state.save_plan(plan).is_err());
        assert!(state.run_due(Trigger::Startup)?.records.is_empty());
        let loaded = AppState::load_in(&dir, &dir, &dir.join("logs"));
        assert_eq!(
            serde_json::to_value(loaded.app_snapshot()?)?["plan"]["times"]["arrival"],
            serde_json::json!({ "mode": "fixed", "start": "08:12" })
        );
        fs::remove_dir_all(dir)
    }

    #[test]
    fn stores_password_in_config_but_never_returns_it_in_snapshots() -> io::Result<()> {
        let dir = std::env::temp_dir().join(format!("notlate-password-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir(&dir)?;
        let state = AppState::load_in(&dir, &dir, &dir.join("logs"));
        state.save_preferences(crate::config::PreferenceUpdate {
            address: "http://neis.ffcs.cn/".into(),
            account: "demo".into(),
            password: Some("local-only".into()),
            autostart: false,
            notifications: true,
        })?;
        let snapshot = serde_json::to_value(state.app_snapshot()?)?;
        assert_eq!(snapshot["preferences"]["hasPassword"], true);
        assert!(snapshot["preferences"].get("password").is_none());
        assert!(!snapshot.to_string().contains("local-only"));
        let saved = fs::read_to_string(dir.join("config.json"))?;
        assert!(saved.contains("local-only"));
        state.reset_settings()?;
        let loaded = AppState::load_in(&dir, &dir, &dir.join("logs"));
        let snapshot = serde_json::to_value(loaded.app_snapshot()?)?;
        assert_eq!(snapshot["preferences"]["account"], "demo");
        assert_eq!(snapshot["preferences"]["hasPassword"], true);
        assert!(!snapshot.to_string().contains("local-only"));
        fs::remove_dir_all(dir)
    }
}
