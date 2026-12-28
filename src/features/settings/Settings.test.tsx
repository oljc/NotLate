import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { type ComponentProps, useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import {
  type DesktopSnapshot,
  dataLocation,
  openDestination,
  revealPassword,
  setTheme,
  verifyLogin,
} from '@/lib/ipc'
import { defaultPreferences, type Preferences } from './model'
import Settings from './Settings'

vi.mock('@/lib/ipc', () => ({
  setTheme: vi.fn(),
  openDestination: vi.fn(),
  verifyLogin: vi.fn(),
  revealPassword: vi.fn(),
  dataLocation: vi.fn(),
  openDataDir: vi.fn(),
  chooseDataDir: vi.fn(),
  resetDataDir: vi.fn(),
}))

const snapshot: DesktopSnapshot = {
  page: 'settings',
  version: '0.2.1',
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
  arrivalCard: { planned: null, actual: null, status: 'unset' },
  departureCard: { planned: null, actual: null, status: 'unset' },
}
const button = (name: string) => screen.getByRole('button', { name })
const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

function Page(props: ComponentProps<typeof Settings>) {
  const [preferences, setPreferences] = useState(props.preferences)
  function update(next: Preferences, password?: string) {
    if (password === undefined) props.onChange(next)
    else props.onChange(next, password)
    setPreferences({
      ...next,
      hasPassword: password === undefined ? next.hasPassword : password.length > 0,
    })
  }
  return <Settings {...props} preferences={preferences} onChange={update} />
}

function setup(options: Partial<ComponentProps<typeof Settings>> = {}) {
  const props = {
    preview: true,
    preferences: defaultPreferences,
    onChange: vi.fn(),
    onSaved: vi.fn(),
    onInvalidChange: vi.fn(),
    onClear: vi.fn(),
    onReset: vi.fn().mockResolvedValue(undefined),
    snapshot,
    ...options,
  }
  const view = render(
    <TooltipProvider>
      <Page {...props} />
    </TooltipProvider>,
  )
  return { ...props, ...view }
}

beforeEach(() => {
  vi.mocked(dataLocation).mockResolvedValue({
    path: '/tmp/notlate',
    isDefault: true,
    available: true,
  })
  vi.mocked(revealPassword).mockResolvedValue('saved-secret')
  vi.stubGlobal('fetch', vi.fn())
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

it('真实态保存地址、账号和密码，验证登录按企业页面流程认证', async () => {
  const { onChange } = setup({
    preview: false,
    preferences: { ...defaultPreferences, account: 'demo', hasPassword: true, verified: false },
  })
  vi.mocked(verifyLogin).mockResolvedValue({
    verified: false,
    submitted: false,
    webviewCreated: true,
    code: 'PAGE_OBSERVED',
    message: '登录未完成，仍停留在登录页',
    page: 'casLogin',
    arrival: null,
    departure: null,
  })
  expect(screen.queryByText(/传输安全/)).toBeNull()
  expect(screen.getByText('未验证')).toBeDefined()
  expect(screen.getByDisplayValue('demo')).toBeDefined()
  expect(screen.getByLabelText('密码').matches(':disabled')).toBe(false)
  expect(button('验证登录').matches(':disabled')).toBe(false)
  fireEvent.click(button('验证登录'))
  expect(await screen.findByText('登录未完成，仍停留在登录页')).toBeDefined()
  expect(verifyLogin).toHaveBeenCalledTimes(1)
  expect(screen.getByText('未验证')).toBeDefined()
  fireEvent.change(screen.getByLabelText('账号'), { target: { value: 'demo-2' } })
  fireEvent.change(screen.getByLabelText('密码'), { target: { value: 'local-only' } })
  fireEvent.blur(screen.getByLabelText('密码'))
  expect(onChange).toHaveBeenCalled()
  expect(JSON.stringify(vi.mocked(onChange).mock.calls)).toContain('local-only')
  const password = screen.getByLabelText<HTMLInputElement>('密码')
  fireEvent.change(password, { target: { value: 'visible-check' } })
  fireEvent.mouseDown(screen.getByRole('button', { name: '显示密码' }))
  fireEvent.click(screen.getByRole('button', { name: '显示密码' }))
  expect(password.type).toBe('text')
  expect(password.value).toBe('visible-check')
  expect(fetch).not.toHaveBeenCalled()
})

it('真实态修改密码后验证登录等待保存完成，成功不再重复保存偏好', async () => {
  let finishSave: () => void = () => {}
  const pendingSave = new Promise<void>(resolve => {
    finishSave = resolve
  })
  const onChange = vi.fn<(value: Preferences, password?: string) => Promise<void>>(
    () => pendingSave,
  )
  vi.mocked(verifyLogin).mockResolvedValue({
    verified: true,
    submitted: false,
    webviewCreated: true,
    code: 'AUTH_OK',
    message: '登录验证成功',
    page: 'portal',
    arrival: null,
    departure: null,
  })
  setup({
    preview: false,
    onChange,
    preferences: { ...defaultPreferences, account: 'demo', hasPassword: true, verified: false },
  })
  const input = screen.getByLabelText<HTMLInputElement>('密码')
  fireEvent.change(input, { target: { value: 'new-secret' } })
  fireEvent.blur(input)
  fireEvent.click(button('验证登录'))
  expect(verifyLogin).not.toHaveBeenCalled()
  await act(async () => finishSave())
  await waitFor(() => expect(verifyLogin).toHaveBeenCalledTimes(1))
  expect(
    vi.mocked(onChange).mock.calls.every(([preferences]) => preferences.verified === false),
  ).toBe(true)
})

it('仅在真实主题命令成功后上报快照，失败不泄露原始错误', async () => {
  const { onSaved } = setup({ preview: false })
  const dark = screen.getByRole('radio', { name: '深色' })
  vi.mocked(setTheme).mockRejectedValueOnce(new Error('internal'))
  fireEvent.click(dark)
  expect((await screen.findByRole('alert')).textContent).not.toContain('internal')
  expect(onSaved).not.toHaveBeenCalled()
  expect(screen.getByRole('radio', { checked: true })).not.toBe(dark)
  const next = { ...snapshot, theme: 'dark' } as const
  vi.mocked(setTheme).mockResolvedValueOnce(next)
  fireEvent.click(dark)
  await waitFor(() => expect(onSaved).toHaveBeenCalledWith(next))
  expect(setTheme).toHaveBeenCalledWith('dark')
})

it('日志、仓库与发布页仅打开固定目标，失败可重试', async () => {
  setup({ preview: false })
  expect(screen.getByText(`v${snapshot.version}`)).toBeDefined()
  vi.mocked(openDestination).mockRejectedValueOnce(new Error('internal'))
  fireEvent.click(button('打开日志目录'))
  expect((await screen.findByRole('alert')).textContent).not.toContain('internal')
  fireEvent.click(button('打开日志目录'))
  fireEvent.click(button('GitHub 仓库'))
  fireEvent.click(button('Releases'))
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  expect(vi.mocked(openDestination).mock.calls).toEqual([
    ['logs'],
    ['logs'],
    ['repository'],
    ['releases'],
  ])
})

it('预览仅传递密码是否填写，支持模拟失败、成功及修改后失效', async () => {
  const { onChange } = setup()
  expect(screen.getByText(/请只填测试信息/)).toBeDefined()
  expect(button('验证登录').matches(':disabled')).toBe(true)
  change('账号', 'fail')
  change('密码', 'example-only')
  const input = screen.getByLabelText<HTMLInputElement>('密码')
  fireEvent.blur(input)
  expect(input.value).toBe('')
  expect(input.placeholder).toBe('••••••••')
  fireEvent.click(button('验证登录'))
  expect(button('验证中').matches(':disabled')).toBe(true)
  expect(await screen.findByText('预览验证失败')).toBeDefined()
  change('账号', 'demo')
  fireEvent.keyDown(input, { key: 'Enter' })
  expect(await screen.findByText('预览验证通过')).toBeDefined()
  expect(await screen.findByRole('button', { name: '重新验证' })).toBeDefined()
  change('密码', 'example-only')
  expect(screen.getByText('未验证')).toBeDefined()
  expect(
    vi.mocked(onChange).mock.calls.every(([preferences]) => !('password' in preferences)),
  ).toBe(true)
  expect(fetch).not.toHaveBeenCalled()
  expect(openDestination).not.toHaveBeenCalled()
  expect(setTheme).not.toHaveBeenCalled()
})

it('非法地址与账号不覆盖上次有效值，均修正后才取消离开提示', () => {
  const preferences = { ...defaultPreferences, account: 'demo', hasPassword: true, verified: true }
  const { onChange, onInvalidChange } = setup({ preferences })
  change('网站地址', 'https://demo:sample@example.org/')
  expect(screen.getByText('未验证')).toBeDefined()
  expect(onChange).toHaveBeenLastCalledWith({ ...preferences, verified: false })
  change('账号', 'a b')
  change('网站地址', 'https://example.org/')
  expect(onInvalidChange).toHaveBeenLastCalledWith(true)
  expect(button('验证登录').matches(':disabled')).toBe(true)
  change('账号', 'demo-2')
  expect(onInvalidChange).toHaveBeenLastCalledWith(false)
  expect(button('验证登录').matches(':disabled')).toBe(false)
})

it('编辑或卸载使进行中的预览验证失效，旧结果不覆盖新输入', async () => {
  const preferences = { ...defaultPreferences, account: 'demo', hasPassword: true }
  const { onChange, unmount } = setup({ preferences })
  fireEvent.click(button('验证登录'))
  change('账号', 'demo-2')
  await act(() => new Promise<number>(resolve => requestAnimationFrame(resolve)))
  expect(screen.getByText('未验证')).toBeDefined()
  expect(onChange).toHaveBeenCalledExactlyOnceWith({ ...preferences, account: 'demo-2' })
  fireEvent.click(button('验证登录'))
  unmount()
  await act(() => new Promise<number>(resolve => requestAnimationFrame(resolve)))
  expect(onChange).toHaveBeenCalledTimes(1)
})

it('预览偏好按默认值展示并独立更新，不触发系统操作', () => {
  const { onChange } = setup()
  const startup = screen.getByRole('switch', { name: '开机启动', checked: false })
  const notifications = screen.getByRole('switch', { name: '系统通知', checked: true })
  fireEvent.click(startup)
  fireEvent.click(notifications)
  expect(onChange).toHaveBeenLastCalledWith({
    ...defaultPreferences,
    autostart: true,
    notifications: false,
  })
  expect(setTheme).not.toHaveBeenCalled()
  expect(openDestination).not.toHaveBeenCalled()
})

it('确认区默认聚焦取消，Esc 归还焦点、移出取消、仅展开一项，清空后不可重复操作', () => {
  const { onClear, onReset } = setup()
  const clear = button('清空执行记录')
  fireEvent.click(clear)
  expect(document.activeElement).toBe(button('取消'))
  fireEvent.keyDown(button('取消'), { key: 'Escape' })
  expect(document.activeElement).toBe(clear)
  expect(screen.queryByText('确认清空')).toBeNull()
  fireEvent.click(clear)
  act(() => button('打开日志目录').focus())
  expect(screen.queryByText('确认清空')).toBeNull()
  fireEvent.click(button('恢复默认设置'))
  fireEvent.click(clear)
  expect(screen.queryByText('确认恢复')).toBeNull()
  expect(onClear).not.toHaveBeenCalled()
  expect(onReset).not.toHaveBeenCalled()
  fireEvent.click(button('确认清空'))
  expect(onClear).toHaveBeenCalledTimes(1)
  expect(screen.getByText('暂无预览记录')).toBeDefined()
  fireEvent.click(clear)
  expect(screen.queryByText('确认清空')).toBeNull()
})

it('恢复失败保留确认区，重试期间阻止重复提交并等待父级完成后收起', async () => {
  let finish: () => void = () => {}
  const pending = new Promise<void>(resolve => {
    finish = resolve
  })
  const onReset = vi.fn().mockRejectedValueOnce(new Error('internal')).mockReturnValueOnce(pending)
  const { onClear } = setup({ onReset })
  const reset = button('恢复默认设置')
  fireEvent.click(reset)
  fireEvent.click(button('确认恢复'))
  expect((await screen.findByRole('alert')).textContent).not.toContain('internal')
  expect(document.activeElement).toBe(button('取消'))
  fireEvent.click(button('确认恢复'))
  fireEvent.click(button('确认恢复'))
  expect(onReset).toHaveBeenCalledTimes(2)
  expect(button('确认恢复').matches(':disabled')).toBe(true)
  await act(async () => finish())
  expect(screen.queryByText('确认恢复')).toBeNull()
  expect(document.activeElement).toBe(reset)
  expect(onClear).not.toHaveBeenCalled()
})
