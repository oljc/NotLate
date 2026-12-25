use crate::config::{Override, Plan, YearCalendar, is_date};
use serde::Serialize;
use std::collections::BTreeMap;

/// 国务院办公厅年度放假通知，编译期内置为默认数据。未列入年份视为未覆盖。
const YEAR_FILES: &[&str] = &[
    include_str!("../resources/calendar/2026.json"),
    include_str!("../resources/calendar/2027.json"),
];

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum DayMark {
    Holiday,
    Makeup,
}

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OfficialDay {
    pub(crate) mark: DayMark,
    pub(crate) name: String,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum DayKind {
    Work,
    Rest,
    Holiday,
    Makeup,
    Custom,
}

#[derive(Clone, Debug, Default)]
pub(crate) struct Catalog {
    pub(crate) years: Vec<i32>,
    pub(crate) days: BTreeMap<String, OfficialDay>,
}

impl Catalog {
    pub(crate) fn marks(&self) -> BTreeMap<String, DayMark> {
        self.days
            .iter()
            .map(|(date, day)| (date.clone(), day.mark))
            .collect()
    }

    pub(crate) fn year_covered(&self, date: &str) -> bool {
        year_covered(date, &self.years)
    }
}

pub(crate) fn builtin() -> BTreeMap<String, YearCalendar> {
    let mut years = BTreeMap::new();
    for raw in YEAR_FILES {
        let file: YearCalendar = serde_json::from_str(raw).expect("内置节假日数据必须可解析");
        years.insert(file.year.to_string(), file);
    }
    years
}

pub(crate) fn maintained_years(year: i32) -> [i32; 2] {
    [year, year + 1]
}

pub(crate) fn sync_calendar(calendar: &mut BTreeMap<String, YearCalendar>, year: i32) -> bool {
    let builtin = builtin();
    let mut next = BTreeMap::new();
    for item in maintained_years(year) {
        let key = item.to_string();
        if let Some(data) = builtin.get(&key) {
            next.insert(key, data.clone());
        }
    }
    if *calendar == next {
        false
    } else {
        *calendar = next;
        true
    }
}

pub(crate) fn catalog_from(calendar: &BTreeMap<String, YearCalendar>) -> Catalog {
    let mut years = Vec::new();
    let mut days = BTreeMap::new();
    for file in calendar.values() {
        years.push(file.year);
        for holiday in &file.holidays {
            for date in expand_range(&holiday.start, &holiday.end) {
                days.insert(
                    date,
                    OfficialDay {
                        mark: DayMark::Holiday,
                        name: holiday.name.clone(),
                    },
                );
            }
        }
        for date in &file.makeup {
            days.insert(
                date.clone(),
                OfficialDay {
                    mark: DayMark::Makeup,
                    name: String::new(),
                },
            );
        }
    }
    years.sort_unstable();
    Catalog { years, days }
}

#[cfg(test)]
pub(crate) fn builtin_catalog() -> Catalog {
    catalog_from(&builtin())
}

fn expand_range(start: &str, end: &str) -> Vec<String> {
    assert!(is_date(start) && is_date(end) && start <= end);
    let mut dates = Vec::new();
    let mut current = start.to_string();
    loop {
        dates.push(current.clone());
        if current == end {
            break;
        }
        current = next_date(&current).expect("内置放假区间必须可展开");
        assert!(dates.len() <= 16);
    }
    dates
}

fn next_date(date: &str) -> Option<String> {
    let year: i32 = date.get(0..4)?.parse().ok()?;
    let month: u32 = date.get(5..7)?.parse().ok()?;
    let day: u32 = date.get(8..10)?.parse().ok()?;
    let dim = days_in_month(year, month);
    if day < dim {
        Some(format!("{year:04}-{month:02}-{:02}", day + 1))
    } else if month < 12 {
        Some(format!("{year:04}-{:02}-01", month + 1))
    } else {
        Some(format!("{:04}-01-01", year + 1))
    }
}

fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap(year) => 29,
        2 => 28,
        _ => 0,
    }
}

fn leap(year: i32) -> bool {
    year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
}

pub(crate) fn year_covered(date: &str, years: &[i32]) -> bool {
    date.get(0..4)
        .and_then(|year| year.parse().ok())
        .is_some_and(|year| years.contains(&year))
}

pub(crate) fn weekday(date: &str) -> Option<u32> {
    if !is_date(date) {
        return None;
    }
    let year: i32 = date[0..4].parse().ok()?;
    let month: u32 = date[5..7].parse().ok()?;
    let day: u32 = date[8..10].parse().ok()?;
    Some(zeller(year, month, day))
}

fn zeller(year: i32, month: u32, day: u32) -> u32 {
    let (year, month) = if month < 3 {
        (year - 1, month + 12)
    } else {
        (year, month)
    };
    let k = year % 100;
    let j = year / 100;
    let h = (day as i32 + (13 * (month as i32 + 1)) / 5 + k + k / 4 + j / 4 + 5 * j).rem_euclid(7);
    ((h + 5) % 7) as u32
}

pub(crate) fn base_kind(date: &str, calendar: &BTreeMap<String, DayMark>) -> DayKind {
    match calendar.get(date) {
        Some(DayMark::Makeup) => DayKind::Makeup,
        Some(DayMark::Holiday) => DayKind::Holiday,
        None if weekday(date).is_some_and(|day| day < 5) => DayKind::Work,
        None => DayKind::Rest,
    }
}

pub(crate) fn day_kind(date: &str, plan: &Plan, calendar: &BTreeMap<String, DayMark>) -> DayKind {
    match plan.overrides.get(date) {
        Some(Override::Work) => DayKind::Work,
        Some(Override::Rest) => DayKind::Rest,
        Some(Override::Custom { .. }) => DayKind::Custom,
        None => base_kind(date, calendar),
    }
}

pub(crate) fn is_workday(date: &str, plan: &Plan, calendar: &BTreeMap<String, DayMark>) -> bool {
    matches!(
        day_kind(date, plan, calendar),
        DayKind::Work | DayKind::Makeup | DayKind::Custom
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Override;

    #[test]
    fn official_calendar_marks_verified_holidays_and_makeup_days() {
        assert_eq!(weekday("2026-12-24"), Some(3));
        assert_eq!(weekday("2026-12-26"), Some(5));
        let catalog = builtin_catalog();
        let calendar = catalog.marks();
        let plan = Plan::default();
        assert_eq!(catalog.years, vec![2026, 2027]);
        assert_eq!(day_kind("2026-01-01", &plan, &calendar), DayKind::Holiday);
        assert_eq!(catalog.days["2026-01-01"].name, "元旦");
        assert_eq!(day_kind("2026-01-04", &plan, &calendar), DayKind::Makeup);
        assert_eq!(day_kind("2026-12-24", &plan, &calendar), DayKind::Work);
        assert_eq!(day_kind("2026-12-26", &plan, &calendar), DayKind::Rest);
        assert!(is_workday("2026-01-04", &plan, &calendar));
        assert_eq!(day_kind("2027-01-01", &plan, &calendar), DayKind::Holiday);
        assert_eq!(catalog.days["2027-01-01"].name, "元旦");
        assert_eq!(day_kind("2027-01-31", &plan, &calendar), DayKind::Makeup);
        assert_eq!(day_kind("2027-02-05", &plan, &calendar), DayKind::Holiday);
        assert_eq!(catalog.days["2027-02-05"].name, "春节");
        assert_eq!(day_kind("2027-06-09", &plan, &calendar), DayKind::Holiday);
        assert_eq!(day_kind("2027-09-15", &plan, &calendar), DayKind::Holiday);
        assert_eq!(day_kind("2027-10-09", &plan, &calendar), DayKind::Makeup);
        assert!(catalog.year_covered("2027-01-01"));
        assert!(!catalog.year_covered("2028-01-01"));
        assert!(!catalog.year_covered("2025-10-01"));
        assert!(catalog.year_covered("2026-12-24"));
    }

    #[test]
    fn user_override_beats_makeup_and_holiday() {
        let calendar = builtin_catalog().marks();
        let mut plan = Plan::default();
        plan.overrides.insert("2026-01-04".into(), Override::Rest);
        plan.overrides.insert("2026-01-01".into(), Override::Work);
        assert_eq!(day_kind("2026-01-04", &plan, &calendar), DayKind::Rest);
        assert_eq!(day_kind("2026-01-01", &plan, &calendar), DayKind::Work);
        assert!(!is_workday("2026-01-04", &plan, &calendar));
        assert!(is_workday("2026-01-01", &plan, &calendar));
    }

    #[test]
    fn sync_replaces_official_years_without_inventing_unpublished_data() {
        let mut calendar = BTreeMap::new();
        calendar.insert(
            "2025".into(),
            YearCalendar {
                year: 2025,
                source: "old".into(),
                holidays: Vec::new(),
                makeup: Vec::new(),
            },
        );
        assert!(sync_calendar(&mut calendar, 2026));
        assert_eq!(
            calendar.keys().cloned().collect::<Vec<_>>(),
            vec!["2026".to_string(), "2027".to_string()]
        );
        assert!(!sync_calendar(&mut calendar, 2026));
        assert!(sync_calendar(&mut calendar, 2028));
        assert!(calendar.is_empty());
    }
}
