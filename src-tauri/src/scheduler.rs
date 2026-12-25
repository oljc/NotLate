use crate::{
    calendar::{self, DayMark},
    config::{Plan, TimeRule},
};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct NextRun {
    pub(crate) date: String,
    pub(crate) time: String,
    pub(crate) shift: &'static str,
    pub(crate) label: String,
}

pub(crate) fn next_run(
    today: &str,
    now_time: &str,
    plan: &Plan,
    calendar: &BTreeMap<String, DayMark>,
    years: &[i32],
) -> Option<NextRun> {
    if !plan.enabled {
        return None;
    }
    for offset in 0..16 {
        let date = add_days(today, offset)?;
        if !calendar::year_covered(&date, years) && !plan.overrides.contains_key(&date) {
            continue;
        }
        if !calendar::is_workday(&date, plan, calendar) {
            continue;
        }
        let times = match plan.overrides.get(&date) {
            Some(crate::config::Override::Custom { times }) => times,
            _ => &plan.times,
        };
        if offset == 0 {
            if let Some(next) = due(
                &date,
                now_time,
                "arrival",
                &times.arrival,
                &plan.triggers.arrival,
            ) {
                return Some(next);
            }
            if let Some(next) = due(
                &date,
                now_time,
                "departure",
                &times.departure,
                &plan.triggers.departure,
            ) {
                return Some(next);
            }
        } else {
            if let Some(next) = first(&date, "arrival", &times.arrival, &plan.triggers.arrival) {
                return Some(next);
            }
            if let Some(next) = first(
                &date,
                "departure",
                &times.departure,
                &plan.triggers.departure,
            ) {
                return Some(next);
            }
        }
    }
    None
}

fn due(
    date: &str,
    now_time: &str,
    shift: &'static str,
    rule: &TimeRule,
    triggers: &crate::config::Triggers,
) -> Option<NextRun> {
    if !triggers.enabled || !triggers.timer {
        return None;
    }
    let time = start_of(rule)?;
    (time > now_time).then(|| stamp(date, time, shift))
}

fn first(
    date: &str,
    shift: &'static str,
    rule: &TimeRule,
    triggers: &crate::config::Triggers,
) -> Option<NextRun> {
    if !triggers.enabled || !triggers.timer {
        return None;
    }
    Some(stamp(date, start_of(rule)?, shift))
}

fn start_of(rule: &TimeRule) -> Option<&str> {
    match rule {
        TimeRule::Fixed { start } => start.as_deref(),
        TimeRule::Range { start, .. } => Some(start),
    }
}

fn stamp(date: &str, time: &str, shift: &'static str) -> NextRun {
    NextRun {
        date: date.into(),
        time: time.into(),
        shift,
        label: format!("{date} {time}"),
    }
}

fn add_days(date: &str, days: i32) -> Option<String> {
    if !crate::config::is_date(date) {
        return None;
    }
    let mut year: i32 = date[0..4].parse().ok()?;
    let mut month: u32 = date[5..7].parse().ok()?;
    let mut day: u32 = date[8..10].parse().ok()?;
    let mut left = days;
    while left > 0 {
        let dim = days_in_month(year, month)?;
        if day < dim {
            day += 1;
        } else {
            day = 1;
            if month == 12 {
                month = 1;
                year += 1;
            } else {
                month += 1;
            }
        }
        left -= 1;
    }
    Some(format!("{year:04}-{month:02}-{day:02}"))
}

fn days_in_month(year: i32, month: u32) -> Option<u32> {
    Some(match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) {
                29
            } else {
                28
            }
        }
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{Override, TimeRule};

    #[test]
    fn skips_disabled_plans_and_rest_days_without_inventing_default_times() {
        let catalog = calendar::builtin_catalog();
        let calendar = catalog.marks();
        let mut plan = Plan::default();
        assert!(next_run("2026-12-24", "09:00", &plan, &calendar, &catalog.years).is_none());
        plan.enabled = true;
        plan.times.arrival = TimeRule::Fixed { start: None };
        plan.times.departure = TimeRule::Fixed { start: None };
        assert!(next_run("2026-12-24", "09:00", &plan, &calendar, &catalog.years).is_none());
        plan.times.arrival = TimeRule::Fixed {
            start: Some("08:12".into()),
        };
        plan.times.departure = TimeRule::Fixed {
            start: Some("18:08".into()),
        };
        let next = next_run("2026-12-24", "09:00", &plan, &calendar, &catalog.years).unwrap();
        assert_eq!(next.shift, "departure");
        assert_eq!(next.time, "18:08");
        plan.overrides.insert("2026-12-24".into(), Override::Rest);
        let next = next_run("2026-12-24", "09:00", &plan, &calendar, &catalog.years).unwrap();
        assert_eq!(next.date, "2026-12-25");
        assert_eq!(next.shift, "arrival");
        let next = next_run("2027-01-04", "07:00", &plan, &calendar, &catalog.years).unwrap();
        assert_eq!(next.date, "2027-01-04");
        assert_eq!(next.shift, "arrival");
        assert!(next_run("2028-01-04", "07:00", &plan, &calendar, &catalog.years).is_none());
    }
}
