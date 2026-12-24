use crate::config::{Override, Plan, is_date};
use serde::Serialize;
use std::collections::BTreeMap;

/// 来源：国务院办公厅《关于2025年部分节假日安排的通知》国办发明电〔2024〕12号，
/// 以及《关于2026年部分节假日安排的通知》国办发明电〔2025〕7号。未列入年份视为未覆盖。
const OFFICIAL: &[(&str, &str)] = &[
    ("2025-01-01", "holiday"),
    ("2025-01-26", "makeup"),
    ("2025-01-28", "holiday"),
    ("2025-01-29", "holiday"),
    ("2025-01-30", "holiday"),
    ("2025-01-31", "holiday"),
    ("2025-02-01", "holiday"),
    ("2025-02-02", "holiday"),
    ("2025-02-03", "holiday"),
    ("2025-02-04", "holiday"),
    ("2025-02-08", "makeup"),
    ("2025-04-04", "holiday"),
    ("2025-04-05", "holiday"),
    ("2025-04-06", "holiday"),
    ("2025-04-27", "makeup"),
    ("2025-05-01", "holiday"),
    ("2025-05-02", "holiday"),
    ("2025-05-03", "holiday"),
    ("2025-05-04", "holiday"),
    ("2025-05-05", "holiday"),
    ("2025-05-31", "holiday"),
    ("2025-06-01", "holiday"),
    ("2025-06-02", "holiday"),
    ("2025-09-28", "makeup"),
    ("2025-10-01", "holiday"),
    ("2025-10-02", "holiday"),
    ("2025-10-03", "holiday"),
    ("2025-10-04", "holiday"),
    ("2025-10-05", "holiday"),
    ("2025-10-06", "holiday"),
    ("2025-10-07", "holiday"),
    ("2025-10-08", "holiday"),
    ("2025-10-11", "makeup"),
    ("2026-01-01", "holiday"),
    ("2026-01-02", "holiday"),
    ("2026-01-03", "holiday"),
    ("2026-01-04", "makeup"),
    ("2026-02-14", "makeup"),
    ("2026-02-15", "holiday"),
    ("2026-02-16", "holiday"),
    ("2026-02-17", "holiday"),
    ("2026-02-18", "holiday"),
    ("2026-02-19", "holiday"),
    ("2026-02-20", "holiday"),
    ("2026-02-21", "holiday"),
    ("2026-02-22", "holiday"),
    ("2026-02-23", "holiday"),
    ("2026-02-28", "makeup"),
    ("2026-04-04", "holiday"),
    ("2026-04-05", "holiday"),
    ("2026-04-06", "holiday"),
    ("2026-05-01", "holiday"),
    ("2026-05-02", "holiday"),
    ("2026-05-03", "holiday"),
    ("2026-05-04", "holiday"),
    ("2026-05-05", "holiday"),
    ("2026-05-09", "makeup"),
    ("2026-06-19", "holiday"),
    ("2026-06-20", "holiday"),
    ("2026-06-21", "holiday"),
    ("2026-09-20", "makeup"),
    ("2026-09-25", "holiday"),
    ("2026-09-26", "holiday"),
    ("2026-09-27", "holiday"),
    ("2026-10-01", "holiday"),
    ("2026-10-02", "holiday"),
    ("2026-10-03", "holiday"),
    ("2026-10-04", "holiday"),
    ("2026-10-05", "holiday"),
    ("2026-10-06", "holiday"),
    ("2026-10-07", "holiday"),
    ("2026-10-10", "makeup"),
];

pub(crate) fn official() -> BTreeMap<String, DayMark> {
    OFFICIAL
        .iter()
        .filter_map(|(date, mark)| Some(((*date).into(), parse_mark(mark)?)))
        .collect()
}

fn parse_mark(mark: &str) -> Option<DayMark> {
    match mark {
        "holiday" => Some(DayMark::Holiday),
        "makeup" => Some(DayMark::Makeup),
        _ => None,
    }
}

pub(crate) fn covered_years() -> &'static [i32] {
    &[2025, 2026]
}

pub(crate) fn year_covered(date: &str) -> bool {
    date.get(0..4)
        .and_then(|year| year.parse().ok())
        .is_some_and(|year| covered_years().contains(&year))
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum DayMark {
    Holiday,
    Makeup,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum DayKind {
    Work,
    Rest,
    Holiday,
    Makeup,
    Custom,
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
        Some(DayMark::Holiday) => DayKind::Holiday,
        Some(DayMark::Makeup) => DayKind::Makeup,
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

    #[test]
    fn official_calendar_marks_verified_holidays_and_makeup_days() {
        assert_eq!(weekday("2026-12-24"), Some(3));
        assert_eq!(weekday("2026-12-26"), Some(5));
        let calendar = official();
        let plan = Plan::default();
        assert_eq!(covered_years(), &[2025, 2026]);
        assert_eq!(day_kind("2026-01-01", &plan, &calendar), DayKind::Holiday);
        assert_eq!(day_kind("2026-01-04", &plan, &calendar), DayKind::Makeup);
        assert_eq!(day_kind("2026-12-24", &plan, &calendar), DayKind::Work);
        assert_eq!(day_kind("2026-12-26", &plan, &calendar), DayKind::Rest);
        assert!(is_workday("2026-01-04", &plan, &calendar));
        assert!(!is_workday("2025-10-01", &plan, &calendar));
        assert_eq!(day_kind("2027-01-01", &plan, &calendar), DayKind::Work);
        assert!(!year_covered("2027-01-01"));
        assert!(year_covered("2026-12-24"));
    }
}
