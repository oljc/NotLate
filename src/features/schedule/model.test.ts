import { expect, it } from 'vitest'
import { dayType, isDate, monthGrid, moveMonth, navigationDate } from './dates'
import { defaultPlan, SHIFTS } from './model'
import { parseTime, setPart, validateTime } from './time'

it('默认计划不开启自动考勤，不预设时刻或节假日', () => {
  expect(defaultPlan.enabled).toBe(false)
  expect(defaultPlan.calendar).toEqual({})
  expect(defaultPlan.overrides).toEqual({})
  for (const shift of SHIFTS) {
    expect(defaultPlan.times[shift]).toEqual({ mode: 'fixed', start: null })
    expect(defaultPlan.triggers[shift]).toEqual({
      enabled: true,
      timer: true,
      startup: true,
      wake: true,
    })
  }
})

it('补零时不接受溢出、负数或不完整时刻', () => {
  for (const valid of ['8:5', '8:05', '805', '0805']) expect(parseTime(valid)).toBe('08:05')
  for (const bad of ['2400', '08:60', '0:0:0', '8:', '-1:20', '', '8x05', '8:005']) {
    expect(parseTime(bad)).toBeNull()
  }
  expect(setPart('23:59', 0, 24)).toBe('23:59')
  expect(setPart('08:00', 1, -1)).toBe('08:00')
})

it('上班开始含 08:00，结束不含 08:30；下班只检查已知的最早起点', () => {
  const fixed = (start: string) => ({ mode: 'fixed' as const, start })
  expect(validateTime('arrival', fixed('07:59'))).toHaveProperty('error')
  expect(validateTime('arrival', fixed('8:0'))).toEqual({ value: fixed('08:00') })
  expect(validateTime('arrival', fixed('08:29'))).toHaveProperty('value')
  expect(validateTime('arrival', fixed('08:30'))).toHaveProperty('error')
  expect(validateTime('departure', fixed('17:29'))).toHaveProperty('error')
  expect(validateTime('departure', fixed('17:30'))).toHaveProperty('value')
  expect(validateTime('departure', fixed('18:00'))).toHaveProperty('value')
})

it('弹性区间的两个端点都须合法，且不允许倒序、相等或跨日', () => {
  const range = (start: string, end: string) => ({ mode: 'range' as const, start, end })
  expect(validateTime('arrival', range('0800', '8:29'))).toEqual({ value: range('08:00', '08:29') })
  for (const rule of [
    range('08:00', ''),
    range('07:59', '08:00'),
    range('08:15', '08:30'),
    range('08:15', '08:15'),
    range('08:24', '08:14'),
  ]) {
    expect(validateTime('arrival', rule)).toHaveProperty('error')
  }
  expect(validateTime('departure', range('21:00', '00:30'))).toHaveProperty('error')
})

it('固定六周、周一起始，校验真实公历日期并正确跨年', () => {
  expect(isDate('2024-02-29')).toBe(true)
  expect(isDate('2023-02-29')).toBe(false)
  expect(isDate('2024-13-01')).toBe(false)
  expect(isDate('2024-2-1')).toBe(false)
  const days = monthGrid('2024-02')
  expect(days).toHaveLength(42)
  expect(days[0]).toBe('2024-01-29')
  expect(days.at(-1)).toBe('2024-03-10')
  expect(moveMonth('2024-12', 1)).toBe('2025-01')
  expect(moveMonth('2024-01', -1)).toBe('2023-12')
  expect(navigationDate('2024-02-29', 'PageDown', true)).toBe('2025-02-28')
  expect(navigationDate('2024-03-31', 'PageUp', false)).toBe('2024-02-29')
  expect(navigationDate('2024-02-29', 'Home', false)).toBe('2024-02-26')
  expect(navigationDate('2024-02-29', 'End', false)).toBe('2024-03-03')
})

it('节假日和调休优先于星期基线', () => {
  const calendar = { '2024-02-01': 'holiday', '2024-02-03': 'makeup' } as const
  expect(dayType('2024-02-01', calendar)).toBe('holiday')
  expect(dayType('2024-02-02', calendar)).toBe('work')
  expect(dayType('2024-02-03', calendar)).toBe('makeup')
  expect(dayType('2024-02-04', calendar)).toBe('rest')
})
