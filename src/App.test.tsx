import { invoke } from '@tauri-apps/api/core'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from './App'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => vi.fn() }))
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({ onCloseRequested: async () => vi.fn() }),
}))
const ipc = vi.mocked(invoke)
const snapshot = {
  version: '0.1.0',
  theme: 'system',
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
  arrivalCard: { planned: '08:25', actual: null, status: 'missed' },
  departureCard: { planned: '17:31', actual: null, status: 'early' },
  page: 'settings',
}
const appState = {
  ...snapshot,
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
    account: '',
    hasPassword: false,
    verified: false,
    autostart: false,
    notifications: true,
  },
  records: [],
  calendarYears: [],
  rules: {
    arrivalMin: '08:00',
    arrivalMax: '08:29',
    arrivalDefault: '08:25',
    departureMin: '17:30',
    departureDefault: '17:31',
    season: null,
  },
}

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  ipc.mockReset()
})

it('托盘只发送对应的桌面命令，卸载后不再响应 Esc', async () => {
  ipc.mockImplementation(async command => (command === 'desktop_snapshot' ? snapshot : undefined))
  const view = render(<App label="tray" />)
  fireEvent.click(await screen.findByRole('button', { name: '应用设置' }))
  fireEvent.keyDown(window, { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: '退出 NotLate' }))
  view.unmount()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(
    ipc.mock.calls
      .map(([command]) => command)
      .filter(command => command !== 'resize_panel' && command !== 'desktop_snapshot'),
  ).toEqual(['open_page', 'hide_panel', 'quit_app'])
  expect(ipc).toHaveBeenCalledWith('desktop_snapshot')
  expect(ipc).toHaveBeenCalledWith('open_page', { page: 'settings' })
})

it('无效快照可重试，拒绝显示未校验的版本', async () => {
  ipc.mockImplementation(async command => {
    if (command === 'desktop_snapshot') {
      return ipc.mock.calls.filter(([name]) => name === 'desktop_snapshot').length === 1
        ? { ...snapshot, theme: 'invalid' }
        : snapshot
    }
    if (command === 'app_snapshot') return appState
    return undefined
  })
  render(<App label="main" />)
  fireEvent.click(await screen.findByRole('button', { name: '重试' }))
  expect(await screen.findByText(`v${snapshot.version}`)).toBeDefined()
})

it('保存失败不切换主题，不暴露原始错误，重试成功后才切换', async () => {
  ipc.mockImplementation(async (command, payload) => {
    if (command === 'desktop_snapshot') return snapshot
    if (command === 'app_snapshot') return appState
    if (command === 'set_theme') {
      if (ipc.mock.calls.filter(([name]) => name === 'set_theme').length === 1) {
        throw { code: 'STORAGE', detail: 'internal' }
      }
      return { ...snapshot, theme: (payload as { theme: string }).theme }
    }
    return undefined
  })
  render(<App label="main" />)
  const dark = await screen.findByRole('radio', { name: '深色' })
  fireEvent.click(dark)
  expect((await screen.findByRole('alert')).textContent).not.toContain('internal')
  expect(screen.getByRole('radio', { checked: true })).not.toBe(dark)
  fireEvent.click(dark)
  await waitFor(() => expect(screen.getByRole('radio', { checked: true })).toBe(dark))
  expect(ipc).toHaveBeenLastCalledWith('set_theme', { theme: 'dark' })
  expect(document.documentElement.classList.contains('dark')).toBe(true)
})

it('重新展开时的快照优先于过期响应', async () => {
  let respond: (value: unknown) => void
  const old = new Promise(resolve => {
    respond = resolve
  })
  ipc.mockImplementation(async command => {
    if (command !== 'desktop_snapshot') return undefined
    const count = ipc.mock.calls.filter(([name]) => name === 'desktop_snapshot').length
    if (count === 1) return old
    return { ...snapshot, theme: 'dark' }
  })
  render(<App label="tray" />)
  fireEvent.focus(window)
  await screen.findByRole('button', { name: '应用设置' })
  await act(async () => respond(snapshot))
  expect(document.documentElement.classList.contains('dark')).toBe(true)
})

it('未知窗口不能读取应用状态', () => {
  render(<App label="other" />)
  expect(ipc).not.toHaveBeenCalled()
})

it('托盘指定执行记录时直接定位，切换页面卸载非活动内容', async () => {
  ipc.mockImplementation(async command => {
    if (command === 'desktop_snapshot') return { ...snapshot, page: 'records' }
    if (command === 'app_snapshot') return { ...appState, page: 'records' }
    return undefined
  })
  render(<App label="main" />)
  expect(await screen.findByText('暂无执行记录')).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: '应用设置' }))
  await screen.findByRole('radio', { name: '浅色' })
  expect(screen.queryByText('暂无执行记录')).toBeNull()
  expect(ipc).toHaveBeenCalledWith('desktop_snapshot')
  expect(ipc).toHaveBeenCalledWith('app_snapshot')
})
