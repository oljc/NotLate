import { addDays, localDate, weekday } from './dates'
import { defaultPlan, type Plan } from './model'

// 仅在本地预览的当月演示不同标记，不对应任何官方或企业日历。
const first = `${localDate(new Date()).slice(0, 7)}-01`
const monday = addDays(first, (7 - weekday(first)) % 7)

export const previewPlan: Plan = {
  ...defaultPlan,
  times: {
    arrival: { mode: 'fixed', start: '08:15' },
    departure: { mode: 'fixed', start: '18:10' },
  },
  calendar: {
    [monday]: { mark: 'holiday', name: '示例' },
    [addDays(monday, 5)]: { mark: 'makeup', name: '' },
  },
  overrides: {
    [addDays(monday, 10)]: {
      kind: 'custom',
      times: {
        arrival: { mode: 'range', start: '08:05', end: '08:20' },
        departure: { mode: 'fixed', start: '18:20' },
      },
    },
  },
}
