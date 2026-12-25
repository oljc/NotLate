import type { PlanRules, Shift, TimeRule } from './model'
import { defaultRules } from './model'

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

export function addMinutes(value: string, delta: number): string {
  const time = parseTime(value)
  if (!time) return value
  const total = Number(time.slice(0, 2)) * 60 + Number(time.slice(3)) + delta
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total))
  return `${digits(Math.floor(clamped / 60))}:${digits(clamped % 60)}`
}

export function shiftBounds(
  shift: Shift,
  rules: PlanRules = defaultRules,
): { min: string; max: string } {
  return shift === 'arrival'
    ? { min: rules.arrivalMin, max: rules.arrivalMax }
    : { min: rules.departureMin, max: '23:59' }
}

export function defaultStart(shift: Shift, rules: PlanRules = defaultRules): string {
  return shift === 'arrival' ? rules.arrivalDefault : rules.departureDefault
}

export function clampTime(value: string, min: string, max: string): string {
  const time = parseTime(value) ?? min
  if (time < min) return min
  if (time > max) return max
  return time
}

export function allowedHours(min: string, max: string): number[] {
  const start = Number(min.slice(0, 2))
  const end = Number(max.slice(0, 2))
  return Array.from({ length: end - start + 1 }, (_, index) => start + index)
}

export function allowedMinutes(hour: number, min: string, max: string): number[] {
  const startHour = Number(min.slice(0, 2))
  const endHour = Number(max.slice(0, 2))
  const start = hour === startHour ? Number(min.slice(3)) : 0
  const end = hour === endHour ? Number(max.slice(3)) : 59
  return Array.from({ length: Math.max(0, end - start + 1) }, (_, index) => start + index)
}

export function rangeFromFixed(
  shift: Shift,
  start: string,
  rules: PlanRules = defaultRules,
): TimeRule {
  const bounds = shiftBounds(shift, rules)
  let nextStart = clampTime(start, bounds.min, bounds.max)
  if (nextStart >= bounds.max) nextStart = addMinutes(bounds.max, -1)
  if (nextStart < bounds.min) nextStart = bounds.min
  let end = addMinutes(nextStart, 15)
  if (end > bounds.max) end = bounds.max
  if (end <= nextStart) end = bounds.max
  return { mode: 'range', start: nextStart, end }
}

// 仅用于输入辅助。换季日期、下班截止和实际执行资格不能从本地时间推断。
export function validateTime(
  shift: Shift,
  rule: TimeRule,
  rules: PlanRules = defaultRules,
): { error: string } | { value: TimeRule } {
  const start = parseTime(rule.start ?? '')
  const end = rule.mode === 'range' ? parseTime(rule.end) : start
  if (!start || !end) return { error: '请选择完整时间' }
  const bounds = shiftBounds(shift, rules)
  if (start < bounds.min || end > bounds.max) {
    return {
      error:
        shift === 'arrival'
          ? `上班时间须在 ${bounds.min}–${bounds.max} 内`
          : `下班时间不能早于 ${bounds.min}`,
    }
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

export function ruleLabel(rule: TimeRule): string {
  if (rule.mode === 'range') return `${rule.start}–${rule.end}`
  return rule.start ?? ''
}
