use crate::{
    attendance::{self, Trigger},
    calendar::{self, Catalog, OfficialDay},
    config::{self, Config, Plan, PreferenceUpdate},
    log::Logger,
    paths::{self, DataLocation, StorePaths},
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

pub(crate) use crate::config::Theme;

#[derive(Default, Deserialize)]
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
    pub(crate) verified: bool,
    pub(crate) arrival: Option<String>,
    pub(crate) departure: Option<String>,
    pub(crate) synced_at: Option<String>,
    pub(crate) arrival_card: ShiftCard,
    pub(crate) departure_card: ShiftCard,
    version: &'static str,
    page: Page,
    #[serde(skip)]
    pub(crate) first_launch: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ShiftCard {
    planned: Option<String>,
    actual: Option<String>,
    status: &'static str,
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
    rules: PlanRules,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct PlanRules {
    arrival_min: &'static str,
    arrival_max: &'static str,
    arrival_default: &'static str,
    departure_min: &'static str,
    departure_default: &'static str,
    season: Option<&'static str>,
}

fn plan_rules() -> PlanRules {
    let date = today();
    let season = attendance::season(&date);
    let (arrival_min, _) = attendance::window_bounds(attendance::Shift::Arrival, &date);
    PlanRules {
        arrival_min,
        arrival_max: config::ARRIVAL_LAST,
        arrival_default: config::ARRIVAL_DEFAULT,
        departure_min: attendance::window_bounds(attendance::Shift::Departure, &date).0,
        departure_default: match season {
            Some(attendance::Season::Summer) => config::DEPARTURE_SUMMER_DEFAULT,
            Some(attendance::Season::Winter) | None => config::DEPARTURE_WINTER_DEFAULT,
        },
        season: match season {
            Some(attendance::Season::Summer) => Some("summer"),
            Some(attendance::Season::Winter) => Some("winter"),
            None => None,
        },
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct PlanView {
    enabled: bool,
    times: crate::config::Times,
    triggers: crate::config::ShiftTriggers,
    overrides: BTreeMap<String, crate::config::Override>,
    calendar: BTreeMap<String, OfficialDay>,
}

struct Inner {
    snapshot: Snapshot,
    config: Config,
    catalog: Catalog,
}

pub(crate) struct AppState {
    paths: Mutex<StorePaths>,
    logger: Logger,
    inner: Mutex<Inner>,
    busy: AtomicBool,
    tray_running: AtomicBool,
    tray_error: AtomicBool,
}

impl AppState {
    pub(crate) fn load_in(config_dir: &Path, data_dir: &Path, log_dir: &Path) -> Self {
        let paths = StorePaths::resolve(config_dir, data_dir, log_dir);
        let logger = Logger::open(&paths.logs);
        let first_launch =
            !paths.config.exists() && !paths.appearance.exists() && !paths.records.exists();
        let loaded = load_store(&paths, first_launch, &logger);
        let config = loaded.config;
        let catalog = catalog_for(&config);
        if config.preferences.autostart && system::set_autostart(true).is_err() {
            logger.write("WARN", "无法同步开机启动项");
        }
        logger.write("INFO", "应用状态已加载");
        let snapshot = Snapshot {
            first_launch,
            page: Page::default(),
            storage_warning: loaded.storage_warning,
            config_warning: loaded.config_warning,
            records_warning: loaded.records_warning,
            enabled: config.plan.enabled,
            next: compute_next(&config.plan, &catalog),
            day_kind: current_day_kind(&config.plan, &catalog),
            calendar_covered: catalog.year_covered(&today()),
            verified: config.preferences.verified,
            arrival: today_time(&config, true),
            departure: today_time(&config, false),
            synced_at: today_synced(&config),
            arrival_card: shift_card(&config, attendance::Shift::Arrival),
            departure_card: shift_card(&config, attendance::Shift::Departure),
            theme: config.theme,
            version: env!("CARGO_PKG_VERSION"),
        };
        Self {
            paths: Mutex::new(paths),
            logger,
            inner: Mutex::new(Inner {
                snapshot,
                config,
                catalog,
            }),
            busy: AtomicBool::new(false),
            tray_running: AtomicBool::new(false),
            tray_error: AtomicBool::new(false),
        }
    }

    fn paths(&self) -> io::Result<StorePaths> {
        self.paths
            .lock()
            .map(|paths| paths.clone())
            .map_err(|_| io::Error::other("state unavailable"))
    }

    pub(crate) fn data_location(&self) -> io::Result<DataLocation> {
        Ok(self.paths()?.location())
    }

    pub(crate) fn log_dir(&self) -> PathBuf {
        self.logger.log_dir()
    }

    pub(crate) fn stored_password(&self) -> io::Result<String> {
        Ok(self.lock()?.config.preferences.password.clone())
    }

    pub(crate) fn migrate_data(&self, root: Option<&Path>) -> io::Result<DataLocation> {
        if self
            .busy
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Err(io::Error::other("busy"));
        }
        let result = self.migrate_locked(root);
        self.busy.store(false, Ordering::SeqCst);
        result
    }

    fn migrate_locked(&self, root: Option<&Path>) -> io::Result<DataLocation> {
        let from = self.paths()?;
        let to = paths::target_paths(&from, root)?;
        paths::migrate(&from, &to)?;
        self.logger.relocate(&to.logs);
        *self
            .paths
            .lock()
            .map_err(|_| io::Error::other("state unavailable"))? = to.clone();
        self.logger.write("INFO", "数据目录已更新");
        Ok(to.location())
    }

    pub(crate) fn is_busy(&self) -> bool {
        self.busy.load(Ordering::SeqCst)
    }

    pub(crate) fn set_tray_running(&self, running: bool) {
        self.tray_running.store(running, Ordering::SeqCst);
    }

    pub(crate) fn set_tray_error(&self, error: bool) {
        self.tray_error.store(error, Ordering::SeqCst);
    }

    pub(crate) fn tray_status(&self) -> crate::desktop::TrayStatus {
        if self.busy.load(Ordering::SeqCst) || self.tray_running.load(Ordering::SeqCst) {
            return crate::desktop::TrayStatus::Running;
        }
        let snapshot = self.snapshot().ok();
        if self.tray_error.load(Ordering::SeqCst)
            || snapshot.as_ref().is_some_and(|snapshot| {
                snapshot.storage_warning || snapshot.config_warning || snapshot.records_warning
            })
        {
            return crate::desktop::TrayStatus::Error;
        }
        if snapshot.is_some_and(|snapshot| snapshot.enabled) {
            crate::desktop::TrayStatus::Normal
        } else {
            crate::desktop::TrayStatus::Paused
        }
    }

    pub(crate) fn take_due(
        &self,
        trigger: Trigger,
    ) -> io::Result<(AppSnapshot, Vec<attendance::Shift>)> {
        if self
            .busy
            .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
            .is_err()
        {
            return Ok((self.app_snapshot()?, Vec::new()));
        }
        let result = self.take_due_locked(trigger);
        if !result.as_ref().is_ok_and(|(_, shifts)| !shifts.is_empty()) {
            self.busy.store(false, Ordering::SeqCst);
        }
        result
    }

    fn take_due_locked(
        &self,
        trigger: Trigger,
    ) -> io::Result<(AppSnapshot, Vec<attendance::Shift>)> {
        let mut inner = self.lock()?;
        let date = today();
        let now = now_time();
        let executed_at = format!("{date}T{now}:00+08:00");
        let due = attendance::due_shifts(
            &date,
            &now,
            &inner.config.plan,
            &inner.catalog,
            &inner.config.records,
            trigger,
        );
        let notify = inner.config.preferences.notifications && trigger != Trigger::Manual;
        let mut notes = Vec::new();
        let mut execute = Vec::new();
        for (shift, decision) in due {
            match decision {
                attendance::Decision::Record { result, reason } => {
                    inner.config.records.push(attendance::record(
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
                attendance::Decision::Execute if !inner.config.preferences.verified => {
                    let reason = "尚未完成登录验证";
                    inner.config.records.push(attendance::record(
                        &date,
                        &executed_at,
                        shift,
                        trigger,
                        "skipped",
                        reason,
                    ));
                    notes.push(reason);
                    self.logger.write("INFO", reason);
                }
                attendance::Decision::Execute if already_punched(&inner.config, &date, shift) => {}
                attendance::Decision::Execute => execute.push(shift),
                attendance::Decision::Ignore => {}
            }
        }
        prune_records(&mut inner.config, &date);
        persist(&self.paths()?, &inner.config)?;
        sync_attendance(&mut inner);
        drop(inner);
        if notify {
            for reason in notes {
                let _ = system::notify("NotLate", reason);
            }
        }
        Ok((self.app_snapshot()?, execute))
    }

    pub(crate) fn finish_due(&self) {
        self.busy.store(false, Ordering::SeqCst);
    }

    pub(crate) fn retry_eligible(
        &self,
        shift: attendance::Shift,
        trigger: Trigger,
    ) -> io::Result<bool> {
        let inner = self.lock()?;
        let date = today();
        if already_punched(&inner.config, &date, shift) {
            return Ok(false);
        }
        Ok(attendance::decide(
            &date,
            &now_time(),
            &inner.config.plan,
            &inner.catalog,
            &inner.config.records,
            shift,
            trigger,
        ) == attendance::Decision::Execute)
    }

    pub(crate) fn apply_outcome(&self, outcome: &crate::enterprise::Outcome) -> io::Result<()> {
        let mut inner = self.lock()?;
        if outcome.verified {
            inner.config.preferences.verified = true;
        } else if outcome.credential_invalid {
            inner.config.preferences.verified = false;
            inner.config.plan.enabled = false;
            inner.snapshot.enabled = false;
        }
        if outcome.verified || outcome.arrival.is_some() || outcome.departure.is_some() {
            let date = today();
            if inner.config.attendance.date != date {
                inner.config.attendance = crate::config::AttendanceCache {
                    date: date.clone(),
                    ..crate::config::AttendanceCache::default()
                };
            }
            if outcome.arrival.is_some() {
                inner.config.attendance.arrival = outcome.arrival.clone();
            }
            if outcome.departure.is_some() {
                inner.config.attendance.departure = outcome.departure.clone();
            }
            inner.config.attendance.synced_at = Some(format!("{date}T{}:00+08:00", now_time()));
        }
        persist(&self.paths()?, &inner.config)?;
        sync_attendance(&mut inner);
        Ok(())
    }

    pub(crate) fn record_attempt(
        &self,
        shift: attendance::Shift,
        trigger: Trigger,
        outcome: &crate::enterprise::Outcome,
    ) -> io::Result<AppSnapshot> {
        self.apply_outcome(outcome)?;
        let mut inner = self.lock()?;
        let date = today();
        let executed_at = format!("{date}T{}:00+08:00", now_time());
        let (result, reason) = if outcome.submitted
            || match shift {
                attendance::Shift::Arrival => outcome.arrival.is_some(),
                attendance::Shift::Departure => outcome.departure.is_some(),
            } {
            ("success", outcome.message.as_str())
        } else if outcome.code == "ATTENDANCE_UNKNOWN" {
            ("unknown", outcome.message.as_str())
        } else if outcome.code == "ATTENDANCE_BLOCKED" {
            ("skipped", outcome.message.as_str())
        } else {
            ("failed", outcome.message.as_str())
        };
        inner.config.records.push(crate::records::ExecutionRecord {
            id: format!(
                "{date}-{}-{}-{executed_at}",
                match shift {
                    attendance::Shift::Arrival => "arrival",
                    attendance::Shift::Departure => "departure",
                },
                match trigger {
                    Trigger::Manual => "manual",
                    Trigger::Timer => "timer",
                    Trigger::Startup => "startup",
                    Trigger::Wake => "wake",
                }
            ),
            date: date.clone(),
            executed_at,
            shift: match shift {
                attendance::Shift::Arrival => "arrival",
                attendance::Shift::Departure => "departure",
            }
            .into(),
            trigger: match trigger {
                Trigger::Manual => "manual",
                Trigger::Timer => "timer",
                Trigger::Startup => "startup",
                Trigger::Wake => "wake",
            }
            .into(),
            result: result.into(),
            reason: Some(reason.chars().take(160).collect()),
        });
        prune_records(&mut inner.config, &date);
        persist(&self.paths()?, &inner.config)?;
        inner.snapshot.next = compute_next(&inner.config.plan, &inner.catalog);
        drop(inner);
        if inner_notify_needed(trigger, result) {
            let _ = system::notify("NotLate", reason);
        }
        self.app_snapshot()
    }

    pub(crate) fn verified(&self) -> io::Result<bool> {
        Ok(self.lock()?.config.preferences.verified)
    }

    pub(crate) fn manual_limit(
        &self,
        shift: attendance::Shift,
    ) -> io::Result<Option<&'static str>> {
        let inner = self.lock()?;
        Ok(attendance::manual_limit(
            &now_time(),
            &inner.config.plan,
            &today(),
            shift,
        ))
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
        let mut inner = self.lock()?;
        sync_attendance(&mut inner);
        Ok(inner.snapshot.clone())
    }

    pub(crate) fn app_snapshot(&self) -> io::Result<AppSnapshot> {
        let mut inner = self.lock()?;
        sync_attendance(&mut inner);
        Ok(AppSnapshot {
            desktop: inner.snapshot.clone(),
            plan: PlanView {
                enabled: inner.config.plan.enabled,
                times: inner.config.plan.times.clone(),
                triggers: inner.config.plan.triggers.clone(),
                overrides: inner.config.plan.overrides.clone(),
                calendar: inner.catalog.days.clone(),
            },
            preferences: public_preferences(&inner.config.preferences),
            records: inner.config.records.clone(),
            calendar_years: inner.catalog.years.clone(),
            rules: plan_rules(),
        })
    }

    pub(crate) fn millis_until_refresh(&self) -> io::Result<std::time::Duration> {
        let inner = self.lock()?;
        let now = now_time();
        let mut minutes = minutes_until_midnight(&now);
        for boundary in ["08:00", "08:30", "17:30", "18:00"] {
            if now.as_str() < boundary {
                minutes = minutes.min(minutes_until(&now, boundary).max(1));
            }
        }
        if let Some(next) = compute_next(&inner.config.plan, &inner.catalog)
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
        let mut config = inner.config.clone();
        config.theme = theme;
        let result = persist(&self.paths()?, &config);
        if inner.snapshot.first_launch {
            inner.snapshot.first_launch = false;
            inner.snapshot.storage_warning = result.is_err();
        }
        result?;
        inner.config = config;
        inner.snapshot.theme = theme;
        inner.snapshot.storage_warning = false;
        inner.snapshot.config_warning = false;
        self.logger.write("INFO", "外观偏好已保存");
        Ok(inner.snapshot.clone())
    }

    pub(crate) fn save_plan(&self, plan: Plan) -> io::Result<AppSnapshot> {
        plan.validate().map_err(io::Error::other)?;
        if self.busy.load(Ordering::SeqCst) {
            return Err(io::Error::other("busy"));
        }
        let mut inner = self.lock()?;
        if plan.enabled && !inner.config.preferences.verified {
            return Err(io::Error::other("尚未完成登录验证"));
        }
        let mut config = inner.config.clone();
        config.plan = plan;
        persist(&self.paths()?, &config)?;
        inner.config = config;
        inner.snapshot.enabled = inner.config.plan.enabled;
        inner.snapshot.config_warning = false;
        sync_attendance(&mut inner);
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
            config.preferences.verified = false;
            if config.plan.enabled {
                config.plan.enabled = false;
            }
        }
        config.preferences.autostart = preferences.autostart;
        config.preferences.notifications = preferences.notifications;
        persist(&self.paths()?, &config)?;
        inner.config = config;
        inner.snapshot.enabled = inner.config.plan.enabled;
        inner.snapshot.config_warning = false;
        sync_attendance(&mut inner);
        self.logger.write("INFO", "服务偏好已保存");
        drop(inner);
        self.app_snapshot()
    }

    pub(crate) fn clear_records(&self) -> io::Result<AppSnapshot> {
        let mut inner = self.lock()?;
        inner.config.records.clear();
        persist(&self.paths()?, &inner.config)?;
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
        config.preferences.verified = inner.config.preferences.verified;
        config.records = inner.config.records.clone();
        config.attendance = inner.config.attendance.clone();
        calendar::sync_calendar(&mut config.calendar, current_year());
        persist(&self.paths()?, &config)?;
        inner.catalog = catalog_for(&config);
        inner.config = config;
        inner.snapshot.theme = Theme::System;
        inner.snapshot.enabled = false;
        inner.snapshot.next = None;
        inner.snapshot.day_kind = current_day_kind(&inner.config.plan, &inner.catalog);
        inner.snapshot.storage_warning = false;
        inner.snapshot.config_warning = false;
        inner.snapshot.first_launch = false;
        sync_attendance(&mut inner);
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

fn inner_notify_needed(trigger: Trigger, result: &str) -> bool {
    trigger != Trigger::Manual && matches!(result, "failed" | "unknown" | "skipped")
}

fn public_preferences(preferences: &crate::config::Preferences) -> PublicPreferences {
    PublicPreferences {
        address: preferences.address.clone(),
        account: preferences.account.clone(),
        has_password: !preferences.password.is_empty(),
        verified: preferences.verified,
        autostart: preferences.autostart,
        notifications: preferences.notifications,
    }
}

fn already_punched(config: &Config, date: &str, shift: attendance::Shift) -> bool {
    if config.attendance.date != date {
        return false;
    }
    match shift {
        attendance::Shift::Arrival => config.attendance.arrival.is_some(),
        attendance::Shift::Departure => config.attendance.departure.is_some(),
    }
}

fn today_time(config: &Config, arrival: bool) -> Option<String> {
    if config.attendance.date != today() {
        return None;
    }
    if arrival {
        config.attendance.arrival.clone()
    } else {
        config.attendance.departure.clone()
    }
}

fn today_synced(config: &Config) -> Option<String> {
    if config.attendance.date == today() {
        config.attendance.synced_at.clone()
    } else {
        None
    }
}

fn sync_attendance(inner: &mut Inner) {
    inner.snapshot.verified = inner.config.preferences.verified;
    inner.snapshot.arrival = today_time(&inner.config, true);
    inner.snapshot.departure = today_time(&inner.config, false);
    inner.snapshot.synced_at = today_synced(&inner.config);
    inner.snapshot.arrival_card = shift_card(&inner.config, attendance::Shift::Arrival);
    inner.snapshot.departure_card = shift_card(&inner.config, attendance::Shift::Departure);
    inner.snapshot.day_kind = current_day_kind(&inner.config.plan, &inner.catalog);
    inner.snapshot.next = compute_next(&inner.config.plan, &inner.catalog);
}

fn shift_card(config: &Config, shift: attendance::Shift) -> ShiftCard {
    let date = today();
    let actual = if config.attendance.date == date {
        match shift {
            attendance::Shift::Arrival => config.attendance.arrival.clone(),
            attendance::Shift::Departure => config.attendance.departure.clone(),
        }
    } else {
        None
    };
    let rule = attendance::rule_for(shift, &config.plan, &date);
    ShiftCard {
        planned: attendance::planned_label(rule),
        status: attendance::card_status_on(shift, &date, &now_time(), rule, actual.as_deref()),
        actual,
    }
}

struct Loaded {
    config: Config,
    storage_warning: bool,
    config_warning: bool,
    records_warning: bool,
}

fn persist(paths: &StorePaths, config: &Config) -> io::Result<()> {
    write_json(&paths.config, config)
}

fn prune_records(config: &mut Config, today: &str) {
    let mut records = RecordFile {
        records: std::mem::take(&mut config.records),
    };
    records.prune(today);
    config.records = records.records;
}

fn current_year() -> i32 {
    today()
        .get(0..4)
        .and_then(|year| year.parse().ok())
        .unwrap_or(2026)
}

fn catalog_for(config: &Config) -> Catalog {
    calendar::catalog_from(&config.calendar)
}

fn load_store(paths: &StorePaths, first_launch: bool, logger: &Logger) -> Loaded {
    let mut storage_warning = false;
    let mut config_warning = false;
    let mut records_warning = false;
    let mut dirty = false;
    let mut config = match read_json::<serde_json::Value>(&paths.config) {
        Ok(value) => {
            let legacy = value.get("theme").is_none() || value.get("calendar").is_none();
            match serde_json::from_value::<Config>(value) {
                Ok(mut config) => {
                    let filled = config::fill_plan_times(&mut config.plan);
                    dirty = legacy || filled;
                    if config.validate().is_ok() {
                        config
                    } else {
                        config_warning = true;
                        Config::default()
                    }
                }
                _ => {
                    config_warning = true;
                    Config::default()
                }
            }
        }
        Err(error) if error.kind() == io::ErrorKind::NotFound || first_launch => Config::default(),
        Err(_) => {
            config_warning = paths.config.exists();
            Config::default()
        }
    };
    if dirty || (!paths.config.exists() && (paths.appearance.exists() || paths.records.exists())) {
        match read_json::<Appearance>(&paths.appearance) {
            Ok(appearance) => config.theme = appearance.theme,
            Err(error) if error.kind() == io::ErrorKind::NotFound || !paths.appearance.exists() => {
            }
            Err(_) => storage_warning = paths.appearance.exists(),
        }
        match read_json::<RecordFile>(&paths.records) {
            Ok(records) => config.records = records.records,
            Err(error) if error.kind() == io::ErrorKind::NotFound || !paths.records.exists() => {}
            Err(_) => records_warning = paths.records.exists(),
        }
        dirty = true;
    }
    if config_warning {
        logger.write("WARN", "配置损坏，已恢复默认并关闭自动执行");
        config.plan.enabled = false;
    }
    if records_warning {
        logger.write("WARN", "执行记录损坏，已重新初始化本地记录");
    }
    if storage_warning {
        logger.write("WARN", "外观偏好损坏，已跟随系统");
    }
    dirty |= calendar::sync_calendar(&mut config.calendar, current_year());
    dirty |= config::fill_plan_times(&mut config.plan);
    let before = config.records.len();
    prune_records(&mut config, &today());
    dirty |= config.records.len() != before;
    if !first_launch && !config_warning && dirty {
        if persist(paths, &config).is_ok() && verify_store(paths, &config) {
            let _ = std::fs::remove_file(&paths.appearance);
            let _ = std::fs::remove_file(&paths.records);
            logger.write("INFO", "本地数据已写入 config.json");
        } else {
            logger.write("WARN", "本地数据合并未完成，已保留原文件");
        }
    }
    Loaded {
        config,
        storage_warning,
        config_warning,
        records_warning,
    }
}

fn verify_store(paths: &StorePaths, expected: &Config) -> bool {
    read_json::<Config>(&paths.config).is_ok_and(|saved| saved == *expected)
}

fn compute_next(plan: &Plan, catalog: &Catalog) -> Option<NextRun> {
    scheduler::next_run(
        &today(),
        &now_time(),
        plan,
        &catalog.marks(),
        &catalog.years,
    )
}

fn current_day_kind(plan: &Plan, catalog: &Catalog) -> &'static str {
    match calendar::day_kind(&today(), plan, &catalog.marks()) {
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
        assert!(!state.paths()?.config.exists());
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
                "dayKind": current_day_kind(&Plan::default(), &calendar::builtin_catalog()),
                "calendarCovered": calendar::builtin_catalog().year_covered(&today()),
                "verified": false,
                "arrival": null,
                "departure": null,
                "syncedAt": null,
                "arrivalCard": {
                    "planned": "08:25",
                    "actual": null,
                    "status": if now_time().as_str() < "08:00" {
                        "early"
                    } else if now_time().as_str() < "08:30" {
                        "pending"
                    } else {
                        "missed"
                    }
                },
                "departureCard": {
                    "planned": "17:31",
                    "actual": null,
                    "status": if now_time().as_str() < "17:30" { "early" } else { "pending" }
                },
                "version": env!("CARGO_PKG_VERSION"),
                "page": "settings"
            })
        );
        let config = state.paths()?.config;
        fs::remove_file(&config)?;
        fs::create_dir(&config)?;
        assert!(state.set_theme(Theme::Light).is_err());
        assert_eq!(state.snapshot()?.theme, Theme::Dark);
        fs::remove_dir(&config)?;
        fs::write(&config, br#"{"theme":"unexpected"}"#)?;
        let state = AppState::load_in(&dir, &dir, &dir.join("logs"));
        assert!(state.snapshot()?.config_warning);
        assert_eq!(state.snapshot()?.theme, Theme::System);
        assert!(!state.set_theme(Theme::Light)?.config_warning);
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
        assert!(state.save_plan(plan.clone()).is_err());
        assert!(state.take_due(Trigger::Startup)?.0.records.is_empty());
        state.apply_outcome(&crate::enterprise::Outcome {
            verified: true,
            submitted: false,
            webview_created: true,
            code: "AUTH_OK",
            message: "已验证".into(),
            page: Some("portal"),
            arrival: Some("08:24".into()),
            departure: None,
            credential_invalid: false,
        })?;
        state.save_plan(plan)?;
        let loaded = AppState::load_in(&dir, &dir, &dir.join("logs"));
        assert!(loaded.snapshot()?.verified);
        assert_eq!(loaded.snapshot()?.arrival.as_deref(), Some("08:24"));
        assert!(loaded.snapshot()?.enabled);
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
        assert_eq!(state.stored_password()?, "local-only");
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

    #[test]
    fn migrates_legacy_files_into_config_without_overwriting_overrides() -> io::Result<()> {
        let dir = std::env::temp_dir().join(format!("notlate-migrate-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir(&dir)?;
        fs::write(
            dir.join("config.json"),
            br#"{
              "plan": {
                "enabled": false,
                "times": {
                  "arrival": { "mode": "fixed", "start": null },
                  "departure": { "mode": "fixed", "start": null }
                },
                "triggers": {
                  "arrival": { "enabled": true, "timer": true, "startup": true, "wake": true },
                  "departure": { "enabled": true, "timer": true, "startup": true, "wake": true }
                },
                "overrides": { "2027-01-13": { "kind": "rest" } }
              },
              "preferences": {
                "address": "http://neis.ffcs.cn/",
                "account": "demo",
                "password": "local-only",
                "autostart": false,
                "notifications": true
              }
            }"#,
        )?;
        fs::write(dir.join("appearance.json"), br#"{"theme":"dark"}"#)?;
        let date = today();
        fs::write(
            dir.join("records.json"),
            format!(
                r#"{{"records":[{{"id":"1","date":"{date}","executedAt":"{date}T08:12:00+08:00","shift":"arrival","trigger":"timer","result":"success","reason":null}}]}}"#
            ),
        )?;
        let state = AppState::load_in(&dir, &dir, &dir.join("logs"));
        let snapshot = serde_json::to_value(state.app_snapshot()?)?;
        assert_eq!(snapshot["theme"], "dark");
        assert_eq!(snapshot["preferences"]["account"], "demo");
        assert_eq!(snapshot["preferences"]["hasPassword"], true);
        assert!(!snapshot.to_string().contains("local-only"));
        assert_eq!(snapshot["plan"]["overrides"]["2027-01-13"]["kind"], "rest");
        assert_eq!(snapshot["records"].as_array().map(Vec::len), Some(1));
        assert_eq!(snapshot["plan"]["calendar"]["2026-01-01"]["name"], "元旦");
        assert_eq!(snapshot["calendarYears"], serde_json::json!([2026, 2027]));
        let saved = fs::read_to_string(dir.join("config.json"))?;
        assert!(saved.contains("\"theme\""));
        assert!(saved.contains("\"calendar\""));
        assert!(saved.contains("\"records\""));
        assert!(saved.contains("local-only"));
        assert!(!dir.join("appearance.json").exists());
        assert!(!dir.join("records.json").exists());
        fs::remove_dir_all(dir)
    }
}
