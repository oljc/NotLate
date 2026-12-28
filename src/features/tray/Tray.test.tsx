import { invoke } from '@tauri-apps/api/core'
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { AppSnapshot, DesktopSnapshot } from '@/lib/ipc'
import { orbitProgress } from './TimeOrbit'
import { Tray } from './Tray'
import { usePanelClock } from './usePanelClock'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))

const snapshot: DesktopSnapshot = {
  theme: 'system',
  version: '0.1.0',
  page: 'settings',
  storageWarning: false,
  configWarning: false,
  recordsWarning: false,
  enabled: false,
  next: null,
  dayKind: 'work',
  calendarCovered: true,
  verified: false,
  arrival: null,
  departure: null,
  syncedAt: null,
  arrivalCard: { planned: null, actual: null, status: 'unset' },
  departureCard: { planned: null, actual: null, status: 'unset' },
}
const ipc = vi.mocked(invoke)
const report = vi.fn()

function Panel({ preview = true }: { preview?: boolean }) {
  const [enabled, setEnabled] = useState(true)
  return (
    <TooltipProvider>
      <Tray
        snapshot={snapshot}
        preview={preview}
        enabled={enabled}
        onEnabledChange={setEnabled}
        onStatusChange={report}
      />
    </TooltipProvider>
  )
}

const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const advance = () => fireEvent.click(button(/^预览/))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 24, 11, 20, 56))
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  ipc.mockResolvedValue(undefined)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  ipc.mockReset()
  report.mockReset()
})

it('非开发环境即使传入预览开关也不启用样例', () => {
  vi.stubEnv('DEV', false)
  render(<Panel />)
  expect(screen.queryByText(/预览|08:12|18:08/)).toBeNull()
  expect(button('上班打卡').disabled).toBe(false)
})

it('上班已完成且下班未完成时默认选中下班，切换卡片不请求网络', () => {
  render(
    <TooltipProvider>
      <Tray
        snapshot={{
          ...snapshot,
          verified: true,
          arrival: '08:25',
          arrivalCard: { planned: '08:25', actual: '08:25', status: 'completed' },
          departureCard: { planned: '17:30', actual: null, status: 'early' },
        }}
        preview={false}
        enabled={false}
        onEnabledChange={() => undefined}
        onStatusChange={report}
      />
    </TooltipProvider>,
  )
  expect(
    screen.getByRole('button', { name: '上班 08:25 已完成' }).getAttribute('aria-pressed'),
  ).toBe('false')
  expect(
    screen.getByRole('button', { name: '下班 17:30 未到时间' }).getAttribute('aria-pressed'),
  ).toBe('true')
  expect(button('下班打卡').disabled).toBe(false)
  fireEvent.click(button(/上班/))
  expect(button('上班已完成').disabled).toBe(true)
  expect(ipc.mock.calls.filter(([command]) => command === 'attempt_attendance')).toEqual([])
})

it('正式态不显示样例或推断日类型，刷新和打卡只做登录与只读检查', async () => {
  const view = render(<Panel preview={false} />)
  expect(screen.queryByText(/预览|08:12|18:08/)).toBeNull()
  expect(screen.getByText('工作日')).toBeDefined()
  expect(screen.getByRole('progressbar').hasAttribute('aria-valuenow')).toBe(false)
  const automatic = screen.getByRole<HTMLButtonElement>('switch', {
    name: '自动执行',
    checked: false,
  })
  expect(automatic.disabled).toBe(false)
  fireEvent.click(automatic)
  expect(screen.getByText('请先完成登录验证。')).toBeDefined()
  ipc.mockResolvedValue({
    verified: false,
    submitted: false,
    webviewCreated: true,
    code: 'PAGE_UNAVAILABLE',
    message: '请先完成登录验证',
    page: null,
    arrival: null,
    departure: null,
  })
  fireEvent.click(button('刷新考勤状态'))
  expect(await screen.findByText('请先完成登录验证')).toBeDefined()
  fireEvent.click(button(/下班/))
  expect(button('下班打卡').disabled).toBe(false)
  ipc.mockResolvedValue({
    verified: true,
    submitted: false,
    webviewCreated: false,
    code: 'LOCAL_LIMIT',
    message: '请先设置考勤计划',
    page: null,
    arrival: null,
    departure: null,
  })
  fireEvent.click(button('下班打卡'))
  expect(await screen.findByText('请先设置考勤计划')).toBeDefined()
  for (const name of ['考勤计划', '执行记录', '应用设置', '退出 NotLate']) {
    fireEvent.click(button(name))
  }
  fireEvent.keyDown(window, { key: 'Escape', repeat: true })
  fireEvent.keyDown(window, { key: 'Escape' })
  view.unmount()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(ipc.mock.calls.filter(([command]) => command !== 'resize_panel')).toEqual([
    ['desktop_snapshot'],
    ['refresh_attendance'],
    ['desktop_snapshot'],
    ['attempt_attendance', { shift: 'departure' }],
    ['desktop_snapshot'],
    ['open_page', { page: 'schedule' }],
    ['open_page', { page: 'records' }],
    ['open_page', { page: 'settings' }],
    ['quit_app'],
    ['hide_panel'],
  ])
})

it('选择卡片不执行，运行中禁止重复操作，关闭自动执行不会中断手动样例', () => {
  render(<Panel />)
  expect(report).toHaveBeenLastCalledWith('normal')
  expect(button(/下班 18:08 待打卡/).getAttribute('aria-pressed')).toBe('true')
  fireEvent.click(button(/上班 08:12/))
  expect(button('上班已完成').disabled).toBe(true)
  fireEvent.click(button(/下班 18:08 待打卡/))
  fireEvent.click(button('下班打卡'))
  expect(report).toHaveBeenLastCalledWith('running')
  expect(button(/下班 执行中/).disabled).toBe(true)
  expect(button('下班打卡中').disabled).toBe(true)
  expect(button('刷新考勤状态').disabled).toBe(true)
  fireEvent.click(screen.getByRole('switch'))
  fireEvent.click(button('下班打卡中'))
  fireEvent.click(button(/预览 · 查看结果/))
  expect(button('下班打卡成功').disabled).toBe(true)
  expect(report).toHaveBeenLastCalledWith('paused')
  expect(screen.getByText('已暂停')).toBeDefined()
  expect(ipc).not.toHaveBeenCalled()
})

it('仅可恢复失败允许重试，未知结果先查询，核验已有记录后禁用操作', () => {
  render(<Panel />)
  advance()
  expect(report).toHaveBeenLastCalledWith('error')
  expect(button('重试上班打卡').disabled).toBe(false)
  advance()
  fireEvent.click(button('查询上班结果'))
  expect(button('正在核验上班结果').disabled).toBe(true)
  advance()
  expect(button('上班已完成').disabled).toBe(true)
  expect(screen.queryByText('上班打卡成功')).toBeNull()
  advance()
  fireEvent.click(screen.getByRole('switch'))
  expect(screen.getByText('休息日')).toBeDefined()
  expect(button('手动上班打卡').disabled).toBe(false)
  advance()
  expect(button('下班已完成').disabled).toBe(true)
  expect(ipc).not.toHaveBeenCalled()
})

it('无缓存显示局部待同步，刷新失败保留缓存，重新刷新只更新样例', () => {
  render(<Panel />)
  for (let index = 0; index < 5; index++) advance()
  expect(screen.getAllByText('待同步')).toHaveLength(2)
  expect(button('请先刷新考勤状态').disabled).toBe(true)
  advance()
  expect(screen.getByRole('alert').textContent).toContain('刷新失败')
  expect(screen.getByText('缓存 11:20')).toBeDefined()
  vi.setSystemTime(new Date(2026, 11, 24, 11, 21))
  fireEvent.click(button('刷新考勤状态'))
  expect(button('正在刷新').disabled).toBe(true)
  advance()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('同步 11:21')).toBeDefined()
  expect(ipc).not.toHaveBeenCalled()
})

it('可见时对齐分钟，仅保留一个计时器，失焦、隐藏和卸载时清理', () => {
  vi.useRealTimers()
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 24, 11, 20, 56))
  vi.spyOn(document, 'hasFocus').mockReturnValue(true)
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  const { result, unmount } = renderHook(usePanelClock)
  fireEvent.focus(window)
  expect(vi.getTimerCount()).toBe(1)
  act(() => vi.advanceTimersByTime(4000))
  expect(new Date(result.current.now).getMinutes()).toBe(21)
  fireEvent.blur(window)
  expect(vi.getTimerCount()).toBe(0)
  hidden.mockReturnValue(true)
  fireEvent.focus(window)
  expect(vi.getTimerCount()).toBe(0)
  hidden.mockReturnValue(false)
  fireEvent(document, new Event('visibilitychange'))
  expect(vi.getTimerCount()).toBe(1)
  unmount()
  expect(vi.getTimerCount()).toBe(0)
})

it('跨午夜重新展开时丢弃上日样例，刷新前不允许手动操作', () => {
  render(<Panel />)
  fireEvent.blur(window)
  vi.setSystemTime(new Date(2026, 11, 25, 0, 1))
  fireEvent.focus(window)
  expect(screen.getByText('12月25日')).toBeDefined()
  expect(screen.queryByText('08:12')).toBeNull()
  expect(button('请先刷新考勤状态').disabled).toBe(true)
})

it('重新聚焦时立刻重算进度和下一次绝对时间，不自动请求刷新', () => {
  render(<Panel />)
  const progress = screen.getByRole('progressbar')
  const previous = Number(progress.getAttribute('aria-valuenow'))
  expect(screen.getByText('今天 18:08')).toBeDefined()
  fireEvent.blur(window)
  vi.setSystemTime(new Date(2026, 11, 24, 17, 50))
  fireEvent.focus(window)
  expect(Number(progress.getAttribute('aria-valuenow'))).toBeGreaterThan(previous)
  fireEvent.blur(window)
  vi.setSystemTime(new Date(2026, 11, 24, 18, 10))
  fireEvent.focus(window)
  expect(screen.getByText('明天 08:12')).toBeDefined()
  expect(ipc).not.toHaveBeenCalled()
})

it('已验证时切换自动执行会保存计划，非校验错误不误报未登录', async () => {
  const verified: DesktopSnapshot = { ...snapshot, verified: true }
  const app: AppSnapshot = {
    ...verified,
    plan: {
      enabled: false,
      times: {
        arrival: { mode: 'fixed', start: '08:25' },
        departure: { mode: 'fixed', start: '17:31' },
      },
      triggers: {
        arrival: { enabled: true, timer: true, startup: true, wake: true },
        departure: { enabled: true, timer: true, startup: true, wake: true },
      },
      overrides: {},
      calendar: {},
    },
    preferences: {
      address: 'http://neis.ffcs.cn/',
      account: 'demo',
      hasPassword: true,
      verified: true,
      autostart: false,
      notifications: true,
    },
    records: [],
    calendarYears: [2026],
    rules: {
      arrivalMin: '08:00',
      arrivalMax: '08:29',
      arrivalDefault: '08:25',
      departureMin: '17:30',
      departureDefault: '17:31',
      season: 'winter',
    },
  }
  const onSnapshot = vi.fn()
  const saved: AppSnapshot = { ...app, enabled: true, plan: { ...app.plan, enabled: true } }
  ipc.mockImplementation(async command => {
    if (command === 'app_snapshot') return app
    if (command === 'save_plan') return saved
    return verified
  })
  render(
    <TooltipProvider>
      <Tray
        snapshot={verified}
        preview={false}
        enabled={false}
        onEnabledChange={() => undefined}
        onStatusChange={report}
        onSnapshot={onSnapshot}
      />
    </TooltipProvider>,
  )
  const automatic = screen.getByRole<HTMLButtonElement>('switch', {
    name: '自动执行',
    checked: false,
  })
  fireEvent.click(automatic)
  await vi.waitFor(() => {
    expect(ipc).toHaveBeenCalledWith('app_snapshot')
    expect(ipc).toHaveBeenCalledWith('save_plan', {
      plan: {
        enabled: true,
        times: app.plan.times,
        triggers: app.plan.triggers,
        overrides: app.plan.overrides,
      },
    })
    expect(onSnapshot).toHaveBeenCalledWith(saved)
  })
  ipc.mockImplementation(async command => {
    if (command === 'app_snapshot') return Promise.reject('Command app_snapshot not allowed')
    return verified
  })
  fireEvent.click(automatic)
  expect(await screen.findByText('无法更新自动执行。')).toBeDefined()
  expect(screen.queryByText('请先完成登录验证。')).toBeNull()
})

it('相邻计划进度钳制在 0–100%，缺少有效边界时留空', () => {
  const plan = { previous: 10, next: 30 }
  expect(orbitProgress(0, plan)).toBe(0)
  expect(orbitProgress(15, plan)).toBe(0.25)
  expect(orbitProgress(40, plan)).toBe(1)
  expect(orbitProgress(20, null)).toBeNull()
  expect(orbitProgress(20, { previous: 40, next: 30 })).toBeNull()
  expect(orbitProgress(20, { previous: 10, next: 10 })).toBeNull()
})
