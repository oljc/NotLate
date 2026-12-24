import { Bell, Check, Palette, Power, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { Switch } from '@/components/ui/switch'
import { type DesktopSnapshot, setTheme, type Theme } from '@/lib/ipc'
import { cn } from '@/lib/utils'
import { AttendanceService } from './AttendanceService'
import { About, DataManagement } from './Maintenance'
import type { Preferences } from './model'

const THEMES = [
  ['light', '浅色'],
  ['dark', '深色'],
  ['system', '跟随系统'],
] as const

const OPTIONS = [
  ['autostart', Power, '开机启动', '登录系统后静默运行'],
  ['notifications', Bell, '系统通知', '提醒自动执行结果与异常'],
] as const

interface SettingsProps {
  snapshot: DesktopSnapshot
  onSaved: (snapshot: DesktopSnapshot) => void
  preview: boolean
  preferences: Preferences
  onChange: (value: Preferences, password?: string) => void
  onInvalidChange: (invalid: boolean) => void
  onClear: () => void
  onReset: () => Promise<void>
}

export default function Settings({
  snapshot,
  onSaved,
  preview,
  preferences,
  onChange,
  onInvalidChange,
  onClear,
  onReset,
}: SettingsProps) {
  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetCount, setResetCount] = useState(0)
  const [error, setError] = useState('')

  async function changeTheme(theme: Theme) {
    if (saving || resetting || theme === snapshot.theme) return
    setSaving(true)
    setError('')
    try {
      onSaved(await setTheme(theme))
    } catch {
      setError('未能保存外观，已保留原设置。请检查本地存储后重试。')
    } finally {
      setSaving(false)
    }
  }

  async function reset() {
    setResetting(true)
    try {
      await onReset()
      setResetCount(count => count + 1)
      onInvalidChange(false)
      setError('')
    } finally {
      setResetting(false)
    }
  }

  return (
    <div className="stack">
      <AttendanceService
        key={`${preview}-${resetCount}`}
        preview={preview}
        disabled={resetting}
        preferences={preferences}
        onChange={onChange}
        onInvalidChange={onInvalidChange}
      />
      <div className="two-col">
        <section className="surface p-4">
          <h2 className="section-title" id="appearance">
            <Palette aria-hidden size={16} />
            外观
          </h2>
          <fieldset
            aria-labelledby="appearance"
            aria-busy={saving}
            disabled={resetting}
            className="mt-4 grid grid-cols-3 gap-2"
          >
            {THEMES.map(([value, label]) => (
              <label
                key={value}
                className="group flex min-w-0 flex-col items-center gap-2 text-xs has-checked:font-medium has-checked:text-primary-text"
              >
                <input
                  type="radio"
                  name="theme"
                  className="sr-only"
                  checked={snapshot.theme === value}
                  aria-disabled={saving || resetting}
                  onChange={() => void changeTheme(value)}
                />
                <span
                  className={cn(
                    'relative w-full max-w-32 rounded-lg border border-border p-0.5 transition duration-150 group-has-focus-visible:outline-2 group-has-focus-visible:outline-offset-2 group-has-focus-visible:outline-primary-text group-has-checked:border-primary',
                    !saving &&
                      !resetting &&
                      'group-hover:bg-control motion-safe:group-hover:-translate-y-0.5',
                  )}
                >
                  <ThemePreview theme={value} />
                  {snapshot.theme === value && (
                    <Check
                      aria-hidden
                      size={16}
                      strokeWidth={3}
                      className="absolute right-1.5 bottom-1.5 rounded-full bg-primary p-0.5 text-primary-foreground"
                    />
                  )}
                </span>
                {label}
              </label>
            ))}
          </fieldset>
          {(error || snapshot.storageWarning) && (
            <p role="alert" className="mt-2 text-xs text-destructive">
              {error || '无法读取或保存外观偏好，暂时跟随系统。'}
            </p>
          )}
        </section>
        <section className="surface p-4">
          <h2 className="section-title">
            <SlidersHorizontal aria-hidden size={16} />
            运行偏好
          </h2>
          <div className="mt-3 space-y-3">
            {OPTIONS.map(([key, Icon, label, description]) => (
              <div key={key} className="flex items-center gap-2">
                <Icon aria-hidden size={16} className="shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <label className="block text-[13px] font-medium" htmlFor={key}>
                    {label}
                  </label>
                  <p id={`${key}-description`} className="text-xs text-muted-foreground">
                    {description}
                  </p>
                </div>
                <Switch
                  id={key}
                  aria-describedby={`${key}-description`}
                  checked={preferences[key]}
                  disabled={resetting}
                  onCheckedChange={checked => onChange({ ...preferences, [key]: checked })}
                />
              </div>
            ))}
          </div>
        </section>
      </div>
      <DataManagement
        key={String(preview)}
        preview={preview}
        saving={saving}
        onClear={onClear}
        onReset={reset}
      />
      <About version={snapshot.version} />
    </div>
  )
}

function ThemePreview({ theme }: { theme: Theme }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 80 64" className="w-full rounded-md">
      <rect
        width="80"
        height="64"
        className={theme === 'dark' ? 'fill-[#18181b]' : 'fill-[#f4f4f5]'}
      />
      {theme === 'system' && <path d="M40 0h40v64H40z" className="fill-[#18181b]" />}
      <rect
        x="5"
        y="5"
        width="21"
        height="54"
        rx="4"
        className={theme === 'dark' ? 'fill-white/10' : 'fill-white/70'}
      />
      {theme === 'system' && <path d="M40 5h6v54h-2a4 4 0 0 1-4-4z" className="fill-white/10" />}
      <rect x="8" y="15" width="15" height="5" rx="2.5" className="fill-primary" />
      <path
        d="M34 14h18M34 25h34M34 35h25"
        strokeLinecap="round"
        strokeWidth="4"
        className={theme === 'dark' ? 'stroke-[#a1a1aa]' : 'stroke-[#71717a]'}
      />
      {theme === 'system' && (
        <path
          d="M40 14h12M40 25h28M40 35h19"
          strokeLinecap="round"
          strokeWidth="4"
          className="stroke-[#a1a1aa]"
        />
      )}
    </svg>
  )
}
