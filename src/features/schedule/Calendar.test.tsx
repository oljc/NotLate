import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Calendar } from './Calendar'
import { defaultPlan } from './model'

afterEach(cleanup)

const view = { month: '2026-01', selected: null }
it('已覆盖年份展示节假日名称和休标记，不显示来源说明', () => {
  render(
    <TooltipProvider>
      <Calendar
        plan={{
          ...defaultPlan,
          calendar: {
            '2026-01-01': { mark: 'holiday', name: '元旦' },
            '2026-01-04': { mark: 'makeup', name: '' },
          },
        }}
        onChange={() => {}}
        view={view}
        onViewChange={() => {}}
        preview={false}
        calendarYears={[2026, 2027]}
      />
    </TooltipProvider>,
  )
  expect(screen.getByRole('button', { name: /2026年1月1日.*元旦/ })).toBeDefined()
  expect(screen.getByText('元旦')).toBeDefined()
  expect(screen.getByText('休')).toBeDefined()
  expect(screen.getByText('班')).toBeDefined()
  expect(screen.getAllByText('08:25–17:31').length).toBeGreaterThan(0)
  expect(screen.queryByText(/国务院/)).toBeNull()
  expect(screen.queryByText(/暂无官方节假日数据/)).toBeNull()
})

it('未收录年份只提示缺少数据，不编造节假日', () => {
  render(
    <TooltipProvider>
      <Calendar
        plan={defaultPlan}
        onChange={() => {}}
        view={{ month: '2028-01', selected: null }}
        onViewChange={() => {}}
        preview={false}
        calendarYears={[2026, 2027]}
      />
    </TooltipProvider>,
  )
  expect(screen.getByText('2028 年暂无官方节假日数据')).toBeDefined()
  expect(screen.queryByText('休')).toBeNull()
  expect(screen.queryByText('元旦')).toBeNull()
})
