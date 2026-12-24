import { Power, Settings } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import orbit from '@/assets/orbit.svg'
import { Button } from '@/components/ui/button'
import { Wordmark } from '@/components/Wordmark'
import { type DesktopSnapshot, hidePanel, openSettings, quitApp } from '@/lib/ipc'
import { enter } from '@/lib/motion'

const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' })

export function Tray({ snapshot }: { snapshot: DesktopSnapshot }) {
  const reduced = useReducedMotion()
  const [error, setError] = useState('')

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.repeat) {
        void hidePanel().catch(() => setError('无法收起面板'))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <motion.main {...enter(reduced, 0.35)} className="flex min-h-screen flex-col gap-3 p-4">
      <header className="flex items-center justify-between">
        <Wordmark />
        <span className="text-xs text-muted-foreground">{date.format(new Date())}</span>
      </header>
      <section className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
        <img src={orbit} alt="" className="mb-2 size-16" />
        <h1 className="text-base font-semibold">未接入考勤服务</h1>
        <p className="text-muted-foreground">当前版本不会读取或提交考勤。</p>
        {snapshot.storageWarning && <p role="alert">外观偏好不可用，已跟随系统。</p>}
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </section>
      <footer className="flex items-center justify-between">
        <Button
          onClick={() => {
            setError('')
            void openSettings().catch(() => setError('无法打开应用设置'))
          }}
        >
          <Settings aria-hidden />
          应用设置
        </Button>
        <Button
          variant="ghost"
          className="w-8 px-0"
          aria-label="退出 NotLate"
          title="退出 NotLate"
          onClick={() => void quitApp().catch(() => setError('无法退出应用'))}
        >
          <Power aria-hidden />
        </Button>
      </footer>
    </motion.main>
  )
}
