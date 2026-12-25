import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { ExecutionRecord } from './model'
import Records from './Records'

afterEach(cleanup)

const records: ExecutionRecord[] = [
  {
    id: 'a',
    date: '2026-12-25',
    executedAt: '2026-12-25T08:12:03+08:00',
    shift: 'arrival',
    trigger: 'timer',
    result: 'success',
    reason: null,
  },
  {
    id: 'b',
    date: '2026-12-25',
    executedAt: '2026-12-25T18:08:11+08:00',
    shift: 'departure',
    trigger: 'manual',
    result: 'failed',
    reason: '无法连接考勤服务，请检查企业网络后重试。',
  },
  {
    id: 'c',
    date: '2026-12-24',
    executedAt: '2026-12-24T08:20:00+08:00',
    shift: 'arrival',
    trigger: 'wake',
    result: 'skipped',
    reason: '已有有效的上班记录',
  },
]

it('统计数量基于全部记录，筛选后只显示匹配分组', async () => {
  const view = render(
    <Records records={records} filter="all" onFilter={() => {}} cleared={false} />,
  )
  expect(screen.getByRole('button', { name: /全部/ }).textContent).toContain('3')
  expect(screen.getByRole('button', { name: /成功/ }).textContent).toContain('1')
  expect(screen.getByRole('button', { name: /跳过/ }).textContent).toContain('1')
  expect(screen.getByRole('button', { name: /异常/ }).textContent).toContain('1')
  expect(screen.getAllByText('上班打卡')).toHaveLength(2)
  expect(screen.getByText('下班打卡')).toBeDefined()
  expect(screen.getByText('无法连接考勤服务，请检查企业网络后重试。')).toBeDefined()
  expect(screen.getByText('08:12:03')).toBeDefined()
  view.rerender(<Records records={records} filter="success" onFilter={() => {}} cleared={false} />)
  expect(screen.getByRole('button', { name: /全部/ }).textContent).toContain('3')
  await waitFor(() => expect(screen.queryByText('下班打卡')).toBeNull())
  expect(screen.getByText('上班打卡')).toBeDefined()
  expect(screen.queryByText('已有有效的上班记录')).toBeNull()
})

it('点击统计项切换筛选，空列表区分无记录和筛选无结果', () => {
  const selected: string[] = []
  const view = render(
    <Records
      records={records}
      filter="all"
      onFilter={value => selected.push(value)}
      cleared={false}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: /异常/ }))
  expect(selected).toEqual(['exception'])
  view.rerender(<Records records={[]} filter="all" onFilter={() => {}} cleared={false} />)
  expect(screen.getByText('暂无执行记录')).toBeDefined()
  expect(screen.getByRole('button', { name: /全部/ })).toBeDefined()
  view.rerender(<Records records={records} filter="success" onFilter={() => {}} cleared={false} />)
  view.rerender(
    <Records records={records} filter="exception" onFilter={() => {}} cleared={false} />,
  )
  view.rerender(
    <Records
      records={records.filter(item => item.result === 'success')}
      filter="skipped"
      onFilter={() => {}}
      cleared={false}
    />,
  )
  expect(screen.getByText('没有匹配的记录')).toBeDefined()
})
