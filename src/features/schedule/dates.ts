import type { Plan } from './model'
import { digits } from './time'

export const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日']
export const DAY_LABEL = {
  work: '工作日',
  rest: '休息日',
  holiday: '节假日',
  makeup: '调休工作日',
  custom: '自定义',
}

export function localDate(now: Date): string {
  return `${String(now.getFullYear()).padStart(4, '0')}-${digits(now.getMonth() + 1)}-${digits(now.getDate())}`
}

// 日历运算以日为单位，和设备所在时区的夏令时变更无关。
function utc(date: string): Date {
  return new Date(`${date}T00:00:00Z`)
}

export function isDate(date: string): boolean {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || date.startsWith('0000')) return false
  const value = utc(date)
  return Number.isFinite(value.getTime()) && value.toISOString().startsWith(date)
}

export function weekday(date: string): number {
  return (utc(date).getUTCDay() + 6) % 7
}

export function dateLabel(date: string): string {
  return `${Number(date.slice(0, 4))}年${Number(date.slice(5, 7))}月${Number(date.slice(8))}日 星期${WEEKDAYS[weekday(date)]}`
}

export function addDays(date: string, count: number): string {
  const value = utc(date)
  value.setUTCDate(value.getUTCDate() + count)
  return value.toISOString().split('T')[0] ?? ''
}

export function moveMonth(month: string, offset: number): string {
  const value = utc(`${month}-01`)
  value.setUTCMonth(value.getUTCMonth() + offset)
  return value.toISOString().slice(0, 7)
}

export function monthGrid(month: string): string[] {
  const first = `${month}-01`
  const leading = weekday(first)
  return Array.from({ length: 42 }, (_, index) => addDays(first, index - leading))
}

export function dayType(date: string, calendar: Plan['calendar']) {
  return calendar[date] ?? (weekday(date) < 5 ? 'work' : 'rest')
}

export function navigationDate(date: string, key: string, shift: boolean): string | null {
  switch (key) {
    case 'ArrowLeft':
      return addDays(date, -1)
    case 'ArrowRight':
      return addDays(date, 1)
    case 'ArrowUp':
      return addDays(date, -7)
    case 'ArrowDown':
      return addDays(date, 7)
    case 'Home':
      return addDays(date, -weekday(date))
    case 'End':
      return addDays(date, 6 - weekday(date))
    case 'PageUp':
    case 'PageDown': {
      const offset = (key === 'PageUp' ? -1 : 1) * (shift ? 12 : 1)
      const month = moveMonth(date.slice(0, 7), offset)
      if (!isDate(`${month}-01`)) return null
      const last = utc(`${month}-01`)
      last.setUTCMonth(last.getUTCMonth() + 1, 0)
      return `${month}-${digits(Math.min(Number(date.slice(8)), last.getUTCDate()))}`
    }
    default:
      return null
  }
}
