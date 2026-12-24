import type { Shift, TimeRule } from './model'

export function digits(value: number): string {
  return String(value).padStart(2, '0')
}

export function parseTime(text: string): string | null {
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(text) ?? /^(\d{1,2})(\d{2})$/.exec(text)
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return `${digits(hours)}:${digits(minutes)}`
}

// 仅用于输入辅助。换季日期、下班截止和实际执行资格不能从本地时间推断。
export function validateTime(
  shift: Shift,
  rule: TimeRule,
): { error: string } | { value: TimeRule } {
  const start = parseTime(rule.start ?? '')
  const end = rule.mode === 'range' ? parseTime(rule.end) : start
  if (!start || !end) return { error: '请输入完整时间（时:分）' }
  if (shift === 'arrival' && (start < '08:00' || end >= '08:30')) {
    return { error: '上班时间须在 08:00–08:29 内' }
  }
  if (shift === 'departure' && start < '17:30') {
    return { error: '下班时间不能早于 17:30' }
  }
  if (rule.mode === 'range') {
    if (start >= end) return { error: '结束时间须晚于开始时间' }
    return { value: { mode: 'range', start, end } }
  }
  return { value: { mode: 'fixed', start } }
}

export function timeParts(value: string): [number, number] {
  const time = parseTime(value)
  return time ? [Number(time.slice(0, 2)), Number(time.slice(3))] : [0, 0]
}

export function setPart(value: string, part: 0 | 1, number: number): string {
  const parts = timeParts(value)
  parts[part] = Math.max(0, Math.min(part === 0 ? 23 : 59, number))
  return parts.map(digits).join(':')
}
