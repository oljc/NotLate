import { Check, Settings as SettingsIcon } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useState } from 'react'
import orbit from '@/assets/orbit.svg'
import { Wordmark } from '@/components/Wordmark'
import { type DesktopSnapshot, setTheme, type Theme } from '@/lib/ipc'
import { enter } from '@/lib/motion'

const themes = [
  ['light', '浅色'],
  ['dark', '深色'],
  ['system', '跟随系统'],
] as const

interface SettingsProps {
  snapshot: DesktopSnapshot
  onSaved: (snapshot: DesktopSnapshot) => void
}

export default function Settings({ snapshot, onSaved }: SettingsProps) {
  const reduced = useReducedMotion()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function changeTheme(theme: Theme) {
    if (saving) return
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

  return (
    <div className="flex h-screen gap-3 p-3">
      <aside className="w-40 shrink-0 rounded-xl bg-surface p-3">
        <div className="px-2 py-3">
          <Wordmark />
        </div>
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-primary/10 p-2 font-medium text-primary-text">
          <SettingsIcon aria-hidden size={16} />
          应用设置
        </div>
      </aside>
      <motion.main {...enter(reduced)} className="flex-1 space-y-5 overflow-auto p-6">
        <h1 className="text-[22px] font-semibold">应用设置</h1>
        <fieldset className="space-y-3" aria-busy={saving}>
          <legend className="mb-3 text-base font-semibold">外观</legend>
          <div className="grid grid-cols-3 gap-3">
            {themes.map(([value, label]) => (
              <label
                key={value}
                className="rounded-xl border border-border p-3 transition-colors hover:bg-surface has-checked:border-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
              >
                <input
                  type="radio"
                  name="theme"
                  className="sr-only"
                  checked={snapshot.theme === value}
                  disabled={saving}
                  onChange={() => void changeTheme(value)}
                />
                <svg viewBox="0 0 120 64" aria-hidden="true" className="w-full rounded-md">
                  <defs>
                    <linearGradient id={`preview-${value}`}>
                      <stop offset="50%" stopColor="#e4e4e7" />
                      <stop offset="50%" stopColor="#27272a" />
                    </linearGradient>
                  </defs>
                  <rect width="120" height="64" fill={previewColors[value]} />
                  <rect x="7" y="7" width="30" height="50" rx="4" fill="white" opacity=".45" />
                  <rect x="11" y="15" width="22" height="6" rx="3" fill="var(--primary)" />
                  <path
                    d="M47 18h31M47 30h60M47 42h45"
                    stroke="#a1a1aa"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="mt-3 flex items-center justify-between">
                  {label}
                  {snapshot.theme === value && (
                    <Check aria-hidden size={16} className="text-primary-text" />
                  )}
                </span>
              </label>
            ))}
          </div>
          {snapshot.storageWarning && <p role="alert">无法读取或保存外观偏好，暂时跟随系统。</p>}
          {error && (
            <p role="alert" className="text-destructive">
              {error}
            </p>
          )}
        </fieldset>
        <section className="flex items-center gap-4 rounded-xl bg-surface p-5">
          <img src={orbit} className="size-16" alt="" />
          <div>
            <h2>
              <Wordmark />{' '}
              <span className="text-xs text-muted-foreground">v{snapshot.version}</span>
            </h2>
            <p className="mt-1 text-muted-foreground">关闭窗口后，仍可从系统托盘打开 NotLate。</p>
          </div>
        </section>
      </motion.main>
    </div>
  )
}

const previewColors = { light: '#e4e4e7', dark: '#27272a', system: 'url(#preview-system)' }
