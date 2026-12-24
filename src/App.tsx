import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Tray } from '@/features/tray/Tray'
import { type DesktopSnapshot, desktopSnapshot } from '@/lib/ipc'

const Settings = lazy(() => import('@/features/settings/Settings'))

export function App({ label }: { label: string }) {
  const [snapshot, setSnapshot] = useState<DesktopSnapshot>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const theme = snapshot?.theme ?? 'system'

  useLayoutEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const sync = () => {
      root.setAttribute('data-theme', theme)
      root.classList.toggle('dark', theme === 'dark' || (theme === 'system' && media.matches))
    }
    sync()
    if (theme === 'system') media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [theme])

  useEffect(() => {
    if (label !== 'tray' && label !== 'main') return
    let current = attempt
    async function refresh() {
      const request = ++current
      try {
        const next = await desktopSnapshot()
        if (request !== current) return
        setSnapshot(next)
        setFailed(false)
      } catch {
        if (request === current) setFailed(true)
      }
    }
    void refresh()
    if (label === 'tray') window.addEventListener('focus', refresh)
    return () => {
      current++
      window.removeEventListener('focus', refresh)
    }
  }, [label, attempt])

  if (label !== 'main' && label !== 'tray') return <p role="alert">未知窗口</p>
  if (failed) {
    return (
      <div role="alert" className="space-y-3 p-4">
        <p>无法读取应用状态</p>
        <Button onClick={() => setAttempt(n => n + 1)}>重试</Button>
      </div>
    )
  }
  if (!snapshot) return null
  if (label === 'tray') return <Tray snapshot={snapshot} />
  return (
    <Suspense>
      <Settings snapshot={snapshot} onSaved={setSnapshot} />
    </Suspense>
  )
}
