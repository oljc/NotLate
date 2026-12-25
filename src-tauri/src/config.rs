use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

const ADDRESS: &str = "http://neis.ffcs.cn/";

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

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Triggers {
    pub(crate) enabled: bool,
    pub(crate) timer: bool,
    pub(crate) startup: bool,
    pub(crate) wake: bool,
}

impl Default for Triggers {
    fn default() -> Self {
        Self {
            enabled: true,
            timer: true,
            startup: true,
            wake: true,
        }
    }
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(tag = "mode", rename_all = "camelCase", deny_unknown_fields)]
pub(crate) enum TimeRule {
    Fixed { start: Option<String> },
    Range { start: String, end: String },
}

impl Default for TimeRule {
    fn default() -> Self {
        Self::Fixed { start: None }
    }
}

pub(crate) const ARRIVAL_DEFAULT: &str = "08:25";
pub(crate) const DEPARTURE_WINTER_DEFAULT: &str = "17:31";
pub(crate) const DEPARTURE_SUMMER_DEFAULT: &str = "18:01";
pub(crate) const ARRIVAL_WINDOW_START: &str = "08:00";
pub(crate) const ARRIVAL_WINDOW_END: &str = "08:30";
pub(crate) const ARRIVAL_LAST: &str = "08:29";
pub(crate) const DEPARTURE_WINTER_START: &str = "17:30";
pub(crate) const DEPARTURE_SUMMER_START: &str = "18:00";

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Times {
    pub(crate) arrival: TimeRule,
    pub(crate) departure: TimeRule,
}

impl Default for Times {
    fn default() -> Self {
        default_times()
    }
}

pub(crate) fn default_times() -> Times {
    Times {
        arrival: TimeRule::Fixed {
            start: Some(ARRIVAL_DEFAULT.into()),
        },
        departure: TimeRule::Fixed {
            start: Some(DEPARTURE_WINTER_DEFAULT.into()),
        },
    }
}

pub(crate) fn fill_missing_times(times: &mut Times) -> bool {
    let defaults = default_times();
    let mut dirty = false;
    dirty |= fill_rule(&mut times.arrival, &defaults.arrival);
    dirty |= fill_rule(&mut times.departure, &defaults.departure);
    dirty
}

fn fill_rule(rule: &mut TimeRule, default: &TimeRule) -> bool {
    match rule {
        TimeRule::Fixed { start: None } => {
            *rule = default.clone();
            true
        }
        TimeRule::Range { start, end } if start.is_empty() || end.is_empty() => {
            *rule = default.clone();
            true
        }
        _ => false,
    }
}

pub(crate) fn fill_plan_times(plan: &mut Plan) -> bool {
    let mut dirty = fill_missing_times(&mut plan.times);
    for override_ in plan.overrides.values_mut() {
        if let Override::Custom { times } = override_ {
            dirty |= fill_missing_times(times);
        }
    }
    dirty
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase", deny_unknown_fields)]
pub(crate) enum Override {
    Work,
    Rest,
    Custom { times: Times },
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Plan {
    pub(crate) enabled: bool,
    pub(crate) times: Times,
    pub(crate) triggers: ShiftTriggers,
    pub(crate) overrides: BTreeMap<String, Override>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ShiftTriggers {
    pub(crate) arrival: Triggers,
    pub(crate) departure: Triggers,
}

#[derive(Clone, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Preferences {
    pub(crate) address: String,
    pub(crate) account: String,
    #[serde(default)]
    pub(crate) password: String,
    pub(crate) autostart: bool,
    pub(crate) notifications: bool,
    #[serde(default)]
    pub(crate) verified: bool,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            address: ADDRESS.into(),
            account: String::new(),
            password: String::new(),
            autostart: false,
            notifications: true,
            verified: false,
        }
    }
}

impl std::fmt::Debug for Preferences {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Preferences")
            .field("address", &self.address)
            .field("account", &self.account)
            .field("password", &"[redacted]")
            .field("autostart", &self.autostart)
            .field("notifications", &self.notifications)
            .field("verified", &self.verified)
            .finish()
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct PreferenceUpdate {
    pub(crate) address: String,
    pub(crate) account: String,
    #[serde(default)]
    pub(crate) password: Option<String>,
    pub(crate) autostart: bool,
    pub(crate) notifications: bool,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct HolidayRange {
    pub(crate) name: String,
    pub(crate) start: String,
    pub(crate) end: String,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct YearCalendar {
    pub(crate) year: i32,
    pub(crate) source: String,
    pub(crate) holidays: Vec<HolidayRange>,
    pub(crate) makeup: Vec<String>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Config {
    #[serde(default)]
    pub(crate) theme: Theme,
    pub(crate) plan: Plan,
    pub(crate) preferences: Preferences,
    #[serde(default)]
    pub(crate) calendar: BTreeMap<String, YearCalendar>,
    #[serde(default)]
    pub(crate) records: Vec<crate::records::ExecutionRecord>,
    #[serde(default)]
    pub(crate) attendance: AttendanceCache,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct AttendanceCache {
    #[serde(default)]
    pub(crate) date: String,
    #[serde(default)]
    pub(crate) arrival: Option<String>,
    #[serde(default)]
    pub(crate) departure: Option<String>,
    #[serde(default)]
    pub(crate) synced_at: Option<String>,
}

impl Plan {
    pub(crate) fn validate(&self) -> Result<(), &'static str> {
        validate_times(&self.times)?;
        for (date, override_) in &self.overrides {
            if !is_date(date) {
                return Err("单日规则日期无效");
            }
            if let Override::Custom { times } = override_ {
                validate_times(times)?;
            }
        }
        Ok(())
    }
}

impl Preferences {
    pub(crate) fn validate(&self) -> Result<(), &'static str> {
        if !valid_address(&self.address) {
            return Err("网站地址无效");
        }
        if !self.account.is_empty() && self.account.chars().any(char::is_whitespace) {
            return Err("账号不能包含空格");
        }
        if self.password.chars().any(|ch| ch == '\n' || ch == '\r') {
            return Err("密码不能包含换行");
        }
        Ok(())
    }
}

impl PreferenceUpdate {
    pub(crate) fn validate(&self) -> Result<(), &'static str> {
        Preferences {
            address: self.address.clone(),
            account: self.account.clone(),
            password: self.password.clone().unwrap_or_default(),
            autostart: self.autostart,
            notifications: self.notifications,
            verified: false,
        }
        .validate()
    }
}

impl YearCalendar {
    fn validate(&self, year: &str) -> Result<(), &'static str> {
        if year != self.year.to_string() {
            return Err("节假日年份无效");
        }
        for holiday in &self.holidays {
            if holiday.name.is_empty()
                || !is_date(&holiday.start)
                || !is_date(&holiday.end)
                || holiday.start > holiday.end
                || !holiday.start.starts_with(year)
                || !holiday.end.starts_with(year)
            {
                return Err("节假日区间无效");
            }
        }
        for date in &self.makeup {
            if !is_date(date) || !date.starts_with(year) {
                return Err("调休日期无效");
            }
        }
        Ok(())
    }
}

impl Config {
    pub(crate) fn validate(&self) -> Result<(), &'static str> {
        self.plan.validate()?;
        self.preferences.validate()?;
        for (year, calendar) in &self.calendar {
            calendar.validate(year)?;
        }
        self.attendance.validate()
    }
}

impl AttendanceCache {
    fn validate(&self) -> Result<(), &'static str> {
        if !self.date.is_empty() && !is_date(&self.date) {
            return Err("考勤缓存日期无效");
        }
        for time in [&self.arrival, &self.departure] {
            if let Some(value) = time
                && !is_time(value)
            {
                return Err("考勤缓存时间无效");
            }
        }
        Ok(())
    }
}

fn validate_times(times: &Times) -> Result<(), &'static str> {
    validate_rule("arrival", &times.arrival)?;
    validate_rule("departure", &times.departure)
}

fn validate_rule(shift: &str, rule: &TimeRule) -> Result<(), &'static str> {
    match rule {
        TimeRule::Fixed { start: None } => Err("请设置考勤时间"),
        TimeRule::Fixed { start: Some(start) } => validate_bound(shift, start, start),
        TimeRule::Range { start, end } => {
            if start >= end {
                return Err("结束时间须晚于开始时间");
            }
            validate_bound(shift, start, end)
        }
    }
}

fn validate_bound(shift: &str, start: &str, end: &str) -> Result<(), &'static str> {
    if !is_time(start) || !is_time(end) {
        return Err("时间格式无效");
    }
    if shift == "arrival" && (start < "08:00" || end >= "08:30") {
        return Err("上班时间须在 08:00–08:29 内");
    }
    if shift == "departure" && start < "17:30" {
        return Err("下班时间不能早于 17:30");
    }
    Ok(())
}

pub(crate) fn is_date(date: &str) -> bool {
    if date.len() != 10 || date.as_bytes()[4] != b'-' || date.as_bytes()[7] != b'-' {
        return false;
    }
    let Ok(year) = date[0..4].parse::<i32>() else {
        return false;
    };
    let Ok(month) = date[5..7].parse::<usize>() else {
        return false;
    };
    let Ok(day) = date[8..10].parse::<u32>() else {
        return false;
    };
    if year < 1 || !(1..=12).contains(&month) {
        return false;
    }
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let dim = [
        31,
        if leap { 29 } else { 28 },
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31,
    ];
    day >= 1 && day <= dim[month - 1]
}

fn is_time(value: &str) -> bool {
    value.len() == 5
        && value.as_bytes()[2] == b':'
        && value[0..2].parse::<u8>().is_ok_and(|h| h < 24)
        && value[3..5].parse::<u8>().is_ok_and(|m| m < 60)
}

fn valid_address(address: &str) -> bool {
    if address.contains([' ', '\\', '?', '#']) || address.contains('@') {
        return false;
    }
    let Some(rest) = address
        .strip_prefix("https://")
        .or_else(|| address.strip_prefix("http://"))
    else {
        return false;
    };
    let host = rest.split('/').next().unwrap_or("");
    !host.is_empty() && !host.contains(':')
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_plan_keeps_automatic_execution_off_and_fills_default_times() {
        let plan = Plan::default();
        assert!(!plan.enabled);
        assert_eq!(
            plan.times.arrival,
            TimeRule::Fixed {
                start: Some(ARRIVAL_DEFAULT.into())
            }
        );
        assert_eq!(
            plan.times.departure,
            TimeRule::Fixed {
                start: Some(DEPARTURE_WINTER_DEFAULT.into())
            }
        );
        assert!(plan.validate().is_ok());
        let mut missing = Plan {
            times: Times {
                arrival: TimeRule::Fixed { start: None },
                departure: TimeRule::Fixed { start: None },
            },
            ..Plan::default()
        };
        assert!(fill_plan_times(&mut missing));
        assert_eq!(missing.times, Plan::default().times);
        let mut legacy: Config = serde_json::from_str(
            r#"{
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
        )
        .unwrap();
        assert!(fill_plan_times(&mut legacy.plan));
        assert_eq!(legacy.validate(), Ok(()));
        assert!(Preferences::default().validate().is_ok());
        let loaded: Preferences = serde_json::from_value(serde_json::json!({
            "address": "http://neis.ffcs.cn/",
            "account": "",
            "autostart": false,
            "notifications": true
        }))
        .unwrap();
        assert!(loaded.password.is_empty());
        let stored = Preferences {
            password: "secret".into(),
            ..Preferences::default()
        };
        assert!(!format!("{stored:?}").contains("secret"));
    }

    #[test]
    fn serializes_overrides_with_kind_and_rejects_invalid_windows() {
        let mut plan = Plan::default();
        plan.overrides.insert("2026-12-24".into(), Override::Rest);
        assert_eq!(
            serde_json::to_value(&plan.overrides).unwrap()["2026-12-24"],
            serde_json::json!({ "kind": "rest" })
        );
        plan.times.arrival = TimeRule::Fixed {
            start: Some("08:30".into()),
        };
        assert!(plan.validate().is_err());
        plan.times.arrival = TimeRule::Fixed {
            start: Some("08:15".into()),
        };
        plan.overrides.insert("2026-02-30".into(), Override::Rest);
        assert!(plan.validate().is_err());
    }
}
