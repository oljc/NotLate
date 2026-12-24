import { invoke } from '@tauri-apps/api/core'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from './App'

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }))
const ipc = vi.mocked(invoke)
const snapshot = { version: '0.1.0', theme: 'system', storageWarning: false }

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
  ipc.mockResolvedValueOnce(snapshot).mockResolvedValue(undefined)
  const view = render(<App label="tray" />)
  fireEvent.click(await screen.findByRole('button', { name: '应用设置' }))
  fireEvent.keyDown(window, { key: 'Escape' })
  fireEvent.click(screen.getByRole('button', { name: '退出 NotLate' }))
  view.unmount()
  fireEvent.keyDown(window, { key: 'Escape' })
  expect(ipc.mock.calls.map(([command]) => command)).toEqual([
    'desktop_snapshot',
    'open_settings',
    'hide_panel',
    'quit_app',
  ])
})

it('无效快照可重试，拒绝显示未校验的版本', async () => {
  ipc.mockResolvedValueOnce({ ...snapshot, theme: 'invalid' }).mockResolvedValueOnce(snapshot)
  render(<App label="main" />)
  fireEvent.click(await screen.findByRole('button', { name: '重试' }))
  expect(await screen.findByText(`v${snapshot.version}`)).toBeDefined()
})

it('保存失败不切换主题，不暴露原始错误，重试成功后才切换', async () => {
  ipc
    .mockResolvedValueOnce(snapshot)
    .mockRejectedValueOnce({ code: 'STORAGE', detail: 'internal' })
    .mockResolvedValueOnce({ ...snapshot, theme: 'dark' })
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
  ipc.mockReturnValueOnce(old).mockResolvedValueOnce({ ...snapshot, theme: 'dark' })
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
