use crate::{
    calendar::{self, DayMark},
    config::{Plan, TimeRule, Triggers},
    records::ExecutionRecord,
};
use std::collections::BTreeMap;

const BLOCKED: &str = "企业服务尚未接入，HTTP 传输安全未确认，未发送凭据";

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
    Record {
        result: &'static str,
        reason: &'static str,
    },
}

pub(crate) fn decide(
    date: &str,
    now: &str,
    plan: &Plan,
    calendar: &BTreeMap<String, DayMark>,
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
    if !calendar::year_covered(date) && !plan.overrides.contains_key(date) {
        return Decision::Record {
            result: "skipped",
            reason: "当年官方节假日数据尚未覆盖，未将未知日期当作已确认工作日",
        };
    }
    if !calendar::is_workday(date, plan, calendar) {
        return if trigger == Trigger::Manual {
            Decision::Record {
                result: "skipped",
                reason: "休息日不自动执行；手动操作仍须真实出勤并获企业授权",
            }
        } else {
            Decision::Ignore
        };
    }
    match window(shift, now) {
        Window::Before => Decision::Ignore,
        Window::After => Decision::Record {
            result: "missed",
            reason: "已超出有效窗口，不自动补打历史考勤",
        },
        Window::Open => Decision::Record {
            result: "failed",
            reason: BLOCKED,
        },
        Window::Unconfirmed => Decision::Record {
            result: "skipped",
            reason: "换季日期尚未确认，暂不自动执行下班考勤",
        },
    }
}

pub(crate) fn due_shifts(
    date: &str,
    now: &str,
    plan: &Plan,
    calendar: &BTreeMap<String, DayMark>,
    records: &[ExecutionRecord],
    trigger: Trigger,
) -> Vec<(Shift, Decision)> {
    [Shift::Arrival, Shift::Departure]
        .into_iter()
        .filter_map(|shift| {
            if trigger == Trigger::Timer && !timer_reached(shift.rule(plan, date), now) {
                return None;
            }
            let decision = decide(date, now, plan, calendar, records, shift, trigger);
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
            && matches!(
                record.result.as_str(),
                "running" | "success" | "skipped" | "failed" | "missed" | "unknown"
            )
    })
}

fn timer_reached(rule: &TimeRule, now: &str) -> bool {
    match rule {
        TimeRule::Fixed { start: Some(start) } => now >= start.as_str(),
        TimeRule::Range { start, .. } => now >= start.as_str(),
        TimeRule::Fixed { start: None } => false,
    }
}

enum Window {
    Before,
    Open,
    After,
    Unconfirmed,
}

fn window(shift: Shift, now: &str) -> Window {
    match shift {
        Shift::Arrival if now < "08:00" => Window::Before,
        Shift::Arrival if now < "08:30" => Window::Open,
        Shift::Arrival => Window::After,
        // 换季日期未确认前，不把 17:30 或 18:00 当作已生效的下班窗口。
        Shift::Departure => Window::Unconfirmed,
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
    fn refuses_network_and_does_not_invent_departure_season_windows() {
        let calendar = calendar::official();
        let plan = enabled_plan();
        assert_eq!(
            decide(
                "2026-12-24",
                "08:12",
                &plan,
                &calendar,
                &[],
                Shift::Arrival,
                Trigger::Timer
            ),
            Decision::Record {
                result: "failed",
                reason: BLOCKED
            }
        );
        assert_eq!(
            decide(
                "2026-12-24",
                "08:40",
                &plan,
                &calendar,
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
                &calendar,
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
                &calendar,
                &[],
                Shift::Arrival,
                Trigger::Timer
            ),
            Decision::Ignore
        );
        assert_eq!(
            decide(
                "2027-01-04",
                "08:12",
                &plan,
                &calendar,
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
}
