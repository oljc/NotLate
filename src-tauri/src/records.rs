use serde::{Deserialize, Serialize};

const KEEP_DAYS: i64 = 30;

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct ExecutionRecord {
    pub(crate) id: String,
    pub(crate) date: String,
    pub(crate) executed_at: String,
    pub(crate) shift: String,
    pub(crate) trigger: String,
    pub(crate) result: String,
    pub(crate) reason: Option<String>,
}

#[derive(Clone, Debug, Default, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct RecordFile {
    pub(crate) records: Vec<ExecutionRecord>,
}

impl RecordFile {
    pub(crate) fn prune(&mut self, today: &str) {
        self.records.retain(|record| keep(record, today));
        self.records
            .sort_by(|a, b| b.executed_at.cmp(&a.executed_at));
    }
}

fn keep(record: &ExecutionRecord, today: &str) -> bool {
    matches!(
        record.result.as_str(),
        "running" | "success" | "skipped" | "failed" | "missed" | "unknown"
    ) && matches!(record.shift.as_str(), "arrival" | "departure")
        && matches!(
            record.trigger.as_str(),
            "manual" | "timer" | "startup" | "wake"
        )
        && crate::config::is_date(&record.date)
        && days_between(&record.date, today).is_some_and(|days| (0..KEEP_DAYS).contains(&days))
}

fn days_between(from: &str, to: &str) -> Option<i64> {
    Some(ordinal(to)? - ordinal(from)?)
}

fn ordinal(date: &str) -> Option<i64> {
    if !crate::config::is_date(date) {
        return None;
    }
    let year: i64 = date[0..4].parse().ok()?;
    let month: i64 = date[5..7].parse().ok()?;
    let day: i64 = date[8..10].parse().ok()?;
    let mut ordinal = day;
    for m in 1..month {
        ordinal += days_in_month(year, m)?;
    }
    for y in 1..year {
        ordinal += if leap(y) { 366 } else { 365 };
    }
    Some(ordinal)
}

fn days_in_month(year: i64, month: i64) -> Option<i64> {
    Some(match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if leap(year) {
                29
            } else {
                28
            }
        }
        _ => return None,
    })
}

fn leap(year: i64) -> bool {
    year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn record(date: &str) -> ExecutionRecord {
        ExecutionRecord {
            id: date.into(),
            date: date.into(),
            executed_at: format!("{date}T08:12:00+08:00"),
            shift: "arrival".into(),
            trigger: "timer".into(),
            result: "success".into(),
            reason: None,
        }
    }

    #[test]
    fn keeps_only_the_latest_thirty_days() {
        let mut file = RecordFile {
            records: vec![
                record("2026-11-24"),
                record("2026-11-25"),
                record("2026-12-24"),
            ],
        };
        file.prune("2026-12-24");
        assert_eq!(
            file.records
                .iter()
                .map(|r| r.date.as_str())
                .collect::<Vec<_>>(),
            ["2026-12-24", "2026-11-25"]
        );
    }
}
