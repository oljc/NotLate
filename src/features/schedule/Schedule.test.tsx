import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { defaultPlan, type Plan } from './model'
import Schedule from './Schedule'

afterEach(cleanup)

function renderSchedule(plan: Plan = defaultPlan, onChange: (plan: Plan) => void = () => {}) {
  return render(
    <TooltipProvider>
      <Schedule
        plan={plan}
        onChange={onChange}
        view={{ month: '2026-12', selected: null }}
        onViewChange={() => {}}
        onInvalidChange={() => {}}
        preview={false}
        calendarYears={[2026, 2027]}
      />
    </TooltipProvider>,
  )
}

it('考勤时间用问号收纳规则，字段下不再常驻窗口说明', () => {
  renderSchedule()
  expect(screen.getByRole('button', { name: '考勤时间说明' })).toBeDefined()
  expect(screen.queryByText('08:00 起，须早于 08:30')).toBeNull()
  expect(screen.queryByText('冬季 17:30 起 · 夏季 18:00 起')).toBeNull()
  expect(screen.getByText('仅冬季')).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: '考勤时间说明' }))
  expect(screen.getByText('上班有效时间为 08:00 起，须早于 08:30。')).toBeDefined()
})

it('触发规则改为独立任务面板，关闭任务后保留已选触发方式', () => {
  const changes: Plan[] = []
  const view = renderSchedule(defaultPlan, plan => changes.push(plan))
  expect(screen.getByRole('button', { name: '触发规则说明' })).toBeDefined()
  expect(screen.queryByText('自动执行')).toBeNull()
  expect(screen.queryByText('独立启用')).toBeNull()
  expect(screen.getByRole('switch', { name: '上班打卡' })).toBeDefined()
  expect(screen.getAllByRole('button', { name: '定时触发', pressed: true })).toHaveLength(2)

  fireEvent.click(screen.getByRole('switch', { name: '上班打卡' }))
  expect(changes.at(-1)?.triggers.arrival.enabled).toBe(false)
  expect(changes.at(-1)?.triggers.arrival.timer).toBe(true)

  const arrival = changes.at(-1)
  if (!arrival) throw new Error('缺少更新后的计划')
  view.rerender(
    <TooltipProvider>
      <Schedule
        plan={arrival}
        onChange={plan => changes.push(plan)}
        view={{ month: '2026-12', selected: null }}
        onViewChange={() => {}}
        onInvalidChange={() => {}}
        preview={false}
        calendarYears={[2026, 2027]}
      />
    </TooltipProvider>,
  )
  expect(
    screen.getAllByRole('button', { name: '定时触发', pressed: true })[0]?.hasAttribute('disabled'),
  ).toBe(true)
})
