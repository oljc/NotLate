import { expect, it } from 'vitest'
import { activity, dayHeading, type ExecutionRecord } from './model'

const records: ExecutionRecord[] = [
  {
    id: '1',
    date: '2026-12-25',
    executedAt: '2026-12-25T08:12:00+08:00',
    shift: 'arrival',
    trigger: 'timer',
    result: 'success',
    reason: null,
  },
  {
    id: '2',
    date: '2026-12-25',
    executedAt: '2026-12-25T18:08:00+08:00',
    shift: 'departure',
    trigger: 'manual',
    result: 'skipped',
    reason: '已有有效的下班记录',
  },
  {
    id: '3',
    date: '2026-12-24',
    executedAt: '2026-12-24T08:30:00+08:00',
    shift: 'arrival',
    trigger: 'startup',
    result: 'missed',
    reason: '已超出上班有效窗口',
  },
  {
    id: '4',
    date: '2026-12-24',
    executedAt: '2026-12-24T18:19:00+08:00',
    shift: 'departure',
    trigger: 'wake',
    result: 'failed',
    reason: '无法连接考勤服务',
  },
]

it('统计始终基于全部记录，筛选只影响分组列表', () => {
  const all = activity(records, 'all')
  expect(all.counts).toEqual({ all: 4, success: 1, skipped: 1, exception: 2 })
  expect(all.days.map(([date]) => date)).toEqual(['2026-12-25', '2026-12-24'])
  expect(all.days[0]?.[1].map(item => item.id)).toEqual(['2', '1'])
  const skipped = activity(records, 'skipped')
  expect(skipped.counts).toEqual(all.counts)
  expect(skipped.days).toHaveLength(1)
  expect(skipped.days[0]?.[1].map(item => item.id)).toEqual(['2'])
})

it('日期标题区分今天、昨天和其他日期，且不重复展示同一日期', () => {
  const now = new Date('2026-12-25T16:00:00')
  expect(dayHeading('2026-12-25', now)).toEqual({
    primary: '今天',
    secondary: '12月25日 星期五',
  })
  expect(dayHeading('2026-12-24', now)).toEqual({
    primary: '昨天',
    secondary: '12月24日 星期四',
  })
  expect(dayHeading('2026-12-23', now)).toEqual({ primary: '12月23日', secondary: '星期三' })
  expect(dayHeading('2025-12-25', now)).toEqual({
    primary: '2025年12月25日',
    secondary: '星期四',
  })
})
