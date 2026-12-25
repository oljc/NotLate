export type Result = 'running' | 'success' | 'skipped' | 'failed' | 'missed' | 'unknown'
export type Filter = 'all' | 'success' | 'skipped' | 'exception'

export interface ExecutionRecord {
  id: string
  date: string
  executedAt: string
  shift: 'arrival' | 'departure'
  trigger: 'manual' | 'timer' | 'startup' | 'wake'
  result: Result
  reason: string | null
}

function category(result: Result): Exclude<Filter, 'all'> | null {
  switch (result) {
    case 'success':
    case 'skipped':
      return result
    case 'running':
      return null
    case 'failed':
    case 'missed':
    case 'unknown':
      return 'exception'
  }
}

// 只消费 Rust 提供的保留期内记录。业务日期与执行时间的时区不可相互替代。
export function activity(records: readonly ExecutionRecord[], filter: Filter) {
  const counts = { all: records.length, success: 0, skipped: 0, exception: 0 }
  const groups = new Map<string, ExecutionRecord[]>()
  for (const item of records) {
    const key = category(item.result)
    if (key) counts[key]++
    if (filter !== 'all' && key !== filter) continue
    const list = groups.get(item.date)
    if (list) list.push(item)
    else groups.set(item.date, [item])
  }
  for (const items of groups.values()) {
    items.sort((a, b) => Date.parse(b.executedAt) - Date.parse(a.executedAt))
  }
  return { counts, days: [...groups].sort(([a], [b]) => b.localeCompare(a)) }
}

export function dayHeading(date: string, now: Date): { primary: string; secondary: string } {
  const day = new Date(`${date}T12:00:00`)
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  const weekday = `星期${'日一二三四五六'[day.getDay()]}`
  const year = day.getFullYear() === now.getFullYear() ? '' : `${day.getFullYear()}年`
  const calendar = `${year}${day.getMonth() + 1}月${day.getDate()}日`
  if (day.toDateString() === now.toDateString())
    return { primary: '今天', secondary: `${calendar} ${weekday}` }
  if (day.toDateString() === yesterday.toDateString())
    return { primary: '昨天', secondary: `${calendar} ${weekday}` }
  return { primary: calendar, secondary: weekday }
}
