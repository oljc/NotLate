use crate::{
    calendar::{self, Catalog},
    config::{
        ARRIVAL_WINDOW_END, ARRIVAL_WINDOW_START, DEPARTURE_SUMMER_START, DEPARTURE_WINTER_START,
        Plan, TimeRule, Triggers,
    },
    records::ExecutionRecord,
};

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[allow(dead_code)] // 换季日期确认前只保留映射，不构造具体季节。
pub(crate) enum Season {
    Winter,
    Summer,
}

/// 企业换季日期尚未确认，不推测具体切换日。
pub(crate) fn season(_date: &str) -> Option<Season> {
    None
}

pub(crate) fn departure_window_start(season: Option<Season>) -> &'static str {
    match season {
        Some(Season::Summer) => DEPARTURE_SUMMER_START,
        Some(Season::Winter) | None => DEPARTURE_WINTER_START,
    }
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Shift {
    Arrival,
    Departure,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub(crate) enum Trigger {
    Manual,
    Timer,
    Startup,
    Wake,
}

impl Shift {
    fn key(self) -> &'static str {
        match self {
            Self::Arrival => "arrival",
            Self::Departure => "departure",
        }
    }

    fn triggers(self, plan: &Plan) -> &Triggers {
        match self {
            Self::Arrival => &plan.triggers.arrival,
            Self::Departure => &plan.triggers.departure,
        }
    }

    fn rule<'a>(self, plan: &'a Plan, date: &str) -> &'a TimeRule {
        let times = match plan.overrides.get(date) {
            Some(crate::config::Override::Custom { times }) => times,
            _ => &plan.times,
        };
        match self {
            Self::Arrival => &times.arrival,
            Self::Departure => &times.departure,
        }
    }
}

impl Trigger {
    fn key(self) -> &'static str {
        match self {
            Self::Manual => "manual",
            Self::Timer => "timer",
            Self::Startup => "startup",
            Self::Wake => "wake",
        }
    }

    fn allowed(self, triggers: &Triggers) -> bool {
        match self {
            Self::Manual => true,
            Self::Timer => triggers.timer,
            Self::Startup => triggers.startup,
            Self::Wake => triggers.wake,
        }
    }
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub(crate) enum Decision {
    Ignore,
    Execute,
    Record {
        result: &'static str,
        reason: &'static str,
    },
}

pub(crate) fn decide(
    date: &str,
    now: &str,
    plan: &Plan,
    catalog: &Catalog,
    records: &[ExecutionRecord],
    shift: Shift,
    trigger: Trigger,
) -> Decision {
    if trigger != Trigger::Manual && !plan.enabled {
        return Decision::Ignore;
    }
    let triggers = shift.triggers(plan);
    if trigger != Trigger::Manual && (!triggers.enabled || !trigger.allowed(triggers)) {
        return Decision::Ignore;
    }
    if already_handled(records, date, shift) {
        return Decision::Ignore;
    }
    if !catalog.year_covered(date) && !plan.overrides.contains_key(date) {
        return Decision::Record {
            result: "skipped",
            reason: "当年官方节假日数据尚未覆盖，未将未知日期当作已确认工作日",
        };
    }
    if trigger == Trigger::Manual {
        return if manual_limit(now, plan, date, shift).is_none() {
            Decision::Execute
        } else {
            Decision::Ignore
        };
    }
    if !calendar::is_workday(date, plan, &catalog.marks()) {
        return Decision::Ignore;
    }
    if shift == Shift::Departure && season(date).is_none() {
        return Decision::Record {
            result: "skipped",
            reason: "换季日期尚未确认，暂不自动执行下班考勤",
        };
    }
    if !plan_reached(shift.rule(plan, date), now) {
        return Decision::Ignore;
    }
    match window(shift, date, now) {
        Window::Before => Decision::Ignore,
        Window::After => Decision::Record {
            result: "missed",
            reason: "已超出有效窗口，不自动补打历史考勤",
        },
        Window::Open => Decision::Execute,
    }
}

pub(crate) fn planned_label(rule: &TimeRule) -> Option<String> {
    match rule {
        TimeRule::Fixed { start: Some(start) } => Some(start.clone()),
        TimeRule::Range { start, end } => Some(format!("{start}–{end}")),
        TimeRule::Fixed { start: None } => None,
    }
}

pub(crate) fn card_status_on(
    shift: Shift,
    date: &str,
    now: &str,
    rule: &TimeRule,
    actual: Option<&str>,
) -> &'static str {
    if actual.is_some() {
        return "completed";
    }
    if planned_label(rule).is_none() {
        return "unset";
    }
    match window(shift, date, now) {
        Window::Before => "early",
        Window::Open => "pending",
        Window::After => "missed",
    }
}

pub(crate) fn manual_limit(
    now: &str,
    plan: &Plan,
    date: &str,
    shift: Shift,
) -> Option<&'static str> {
    if planned_label(shift.rule(plan, date)).is_none() {
        return Some("请先设置考勤计划");
    }
    match (shift, window(shift, date, now)) {
        (_, Window::Open) => None,
        (Shift::Arrival, Window::Before) => Some("未到上班时间"),
        (Shift::Departure, Window::Before) => Some("未到下班时间"),
        (_, Window::After) => Some("已错过打卡时间"),
    }
}

pub(crate) fn rule_for<'a>(shift: Shift, plan: &'a Plan, date: &str) -> &'a TimeRule {
    shift.rule(plan, date)
}

pub(crate) fn due_shifts(
    date: &str,
    now: &str,
    plan: &Plan,
    catalog: &Catalog,
    records: &[ExecutionRecord],
    trigger: Trigger,
) -> Vec<(Shift, Decision)> {
    [Shift::Arrival, Shift::Departure]
        .into_iter()
        .filter_map(|shift| {
            if trigger == Trigger::Timer && !timer_reached(shift.rule(plan, date), now) {
                return None;
            }
            let decision = decide(date, now, plan, catalog, records, shift, trigger);
            (decision != Decision::Ignore).then_some((shift, decision))
        })
        .collect()
}

pub(crate) fn record(
    date: &str,
    executed_at: &str,
    shift: Shift,
    trigger: Trigger,
    result: &'static str,
    reason: &'static str,
) -> ExecutionRecord {
    ExecutionRecord {
        id: format!("{date}-{}-{}-{executed_at}", shift.key(), trigger.key()),
        date: date.into(),
        executed_at: executed_at.into(),
        shift: shift.key().into(),
        trigger: trigger.key().into(),
        result: result.into(),
        reason: Some(reason.into()),
    }
}

fn already_handled(records: &[ExecutionRecord], date: &str, shift: Shift) -> bool {
    records.iter().any(|record| {
        record.date == date
            && record.shift == shift.key()
            && matches!(record.result.as_str(), "success" | "skipped" | "missed")
    })
}

fn plan_reached(rule: &TimeRule, now: &str) -> bool {
    match rule {
        TimeRule::Fixed { start: Some(start) } => now >= start.as_str(),
        TimeRule::Range { start, .. } => now >= start.as_str(),
        TimeRule::Fixed { start: None } => false,
    }
}

fn timer_reached(rule: &TimeRule, now: &str) -> bool {
    plan_reached(rule, now)
}

enum Window {
    Before,
    Open,
    After,
}

fn window(shift: Shift, date: &str, now: &str) -> Window {
    match shift {
        Shift::Arrival if now < ARRIVAL_WINDOW_START => Window::Before,
        Shift::Arrival if now < ARRIVAL_WINDOW_END => Window::Open,
        Shift::Arrival => Window::After,
        Shift::Departure if now < departure_window_start(season(date)) => Window::Before,
        Shift::Departure => Window::Open,
    }
}

pub(crate) fn window_bounds(shift: Shift, date: &str) -> (&'static str, Option<&'static str>) {
    match shift {
        Shift::Arrival => (ARRIVAL_WINDOW_START, Some(ARRIVAL_WINDOW_END)),
        Shift::Departure => (departure_window_start(season(date)), None),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::{Override, TimeRule};

    fn enabled_plan() -> Plan {
        let mut plan = Plan {
            enabled: true,
            ..Plan::default()
        };
        plan.times.arrival = TimeRule::Fixed {
            start: Some("08:12".into()),
        };
        plan.times.departure = TimeRule::Fixed {
            start: Some("18:08".into()),
        };
        plan
    }

    #[test]
    fn executes_open_arrival_and_does_not_invent_departure_season_windows() {
        let catalog = calendar::builtin_catalog();
        let plan = enabled_plan();
        assert_eq!(
            decide(
                "2026-12-24",
                "08:12",
                &plan,
                &catalog,
                &[],
                Shift::Arrival,
                Trigger::Timer
            ),
            Decision::Execute
        );
        assert_eq!(
            decide(
                "2026-12-24",
                "08:10",
                &plan,
                &catalog,
                &[],
                Shift::Arrival,
                Trigger::Startup
            ),
            Decision::Ignore
        );
        assert_eq!(
            decide(
                "2026-12-24",
                "08:28",
                &plan,
                &catalog,
                &[],
                Shift::Arrival,
                Trigger::Startup
            ),
            Decision::Execute
        );
        assert_eq!(
            decide(
                "2026-12-24",
                "08:29",
                &plan,
                &catalog,
                &[],
                Shift::Arrival,
                Trigger::Wake
            ),
            Decision::Execute
        );
        assert_eq!(
            decide(
                "2026-12-24",
                "08:40",
                &plan,
                &catalog,
                &[],
                Shift::Arrival,
                Trigger::Startup
            ),
            Decision::Record {
                result: "missed",
                reason: "已超出有效窗口，不自动补打历史考勤"
            }
        );
        assert_eq!(
            decide(
                "2026-12-24",
                "18:08",
                &plan,
                &catalog,
                &[],
                Shift::Departure,
                Trigger::Timer
            ),
            Decision::Record {
                result: "skipped",
                reason: "换季日期尚未确认，暂不自动执行下班考勤"
            }
        );
        let mut rest = plan.clone();
        rest.overrides.insert("2026-12-24".into(), Override::Rest);
        assert_eq!(
            decide(
                "2026-12-24",
                "08:12",
                &rest,
                &catalog,
                &[],
                Shift::Arrival,
                Trigger::Timer
            ),
            Decision::Ignore
        );
        assert_eq!(
            decide(
                "2028-01-04",
                "08:12",
                &plan,
                &catalog,
                &[],
                Shift::Arrival,
                Trigger::Timer
            ),
            Decision::Record {
                result: "skipped",
                reason: "当年官方节假日数据尚未覆盖，未将未知日期当作已确认工作日"
            }
        );
    }

    #[test]
    fn manual_limits_follow_local_windows_without_using_plan_time() {
        let plan = enabled_plan();
        assert_eq!(
            manual_limit("07:59", &plan, "2026-12-24", Shift::Arrival),
            Some("未到上班时间")
        );
        assert_eq!(
            manual_limit("08:00", &plan, "2026-12-24", Shift::Arrival),
            None
        );
        assert_eq!(
            manual_limit("08:12", &plan, "2026-12-24", Shift::Arrival),
            None
        );
        assert_eq!(
            manual_limit("08:30", &plan, "2026-12-24", Shift::Arrival),
            Some("已错过打卡时间")
        );
        assert_eq!(
            manual_limit("17:29", &plan, "2026-12-24", Shift::Departure),
            Some("未到下班时间")
        );
        assert_eq!(
            manual_limit("17:30", &plan, "2026-12-24", Shift::Departure),
            None
        );
        assert_eq!(
            card_status_on(
                Shift::Arrival,
                "2026-12-24",
                "07:59",
                &plan.times.arrival,
                None
            ),
            "early"
        );
        assert_eq!(
            card_status_on(
                Shift::Arrival,
                "2026-12-24",
                "08:05",
                &plan.times.arrival,
                None
            ),
            "pending"
        );
        assert_eq!(
            card_status_on(
                Shift::Arrival,
                "2026-12-24",
                "08:30",
                &plan.times.arrival,
                None
            ),
            "missed"
        );
        assert_eq!(
            card_status_on(
                Shift::Departure,
                "2026-12-24",
                "17:29",
                &plan.times.departure,
                None
            ),
            "early"
        );
        assert_eq!(
            card_status_on(
                Shift::Departure,
                "2026-12-24",
                "17:30",
                &plan.times.departure,
                None
            ),
            "pending"
        );
        assert_eq!(
            card_status_on(
                Shift::Arrival,
                "2026-12-24",
                "08:40",
                &plan.times.arrival,
                Some("08:25")
            ),
            "completed"
        );
        assert_eq!(departure_window_start(Some(Season::Winter)), "17:30");
        assert_eq!(departure_window_start(Some(Season::Summer)), "18:00");
        assert_eq!(
            window_bounds(Shift::Arrival, "2026-12-24"),
            ("08:00", Some("08:30"))
        );
        let mut unset = Plan::default();
        unset.times.arrival = TimeRule::Fixed { start: None };
        assert_eq!(
            manual_limit("08:12", &unset, "2026-12-24", Shift::Arrival),
            Some("请先设置考勤计划")
        );
        assert_eq!(
            decide(
                "2026-12-24",
                "08:26",
                &Plan {
                    enabled: true,
                    ..Plan::default()
                },
                &calendar::builtin_catalog(),
                &[],
                Shift::Arrival,
                Trigger::Startup
            ),
            Decision::Execute
        );
        assert_eq!(
            planned_label(&TimeRule::Range {
                start: "08:00".into(),
                end: "08:20".into()
            })
            .as_deref(),
            Some("08:00–08:20")
        );
    }
}
