import { listen } from '@tauri-apps/api/event'
import { MotionConfig } from 'motion/react'
import {
  lazy,
  type ReactNode,
  Suspense,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { Loading } from '@/components/Loading'
import { Button } from '@/components/ui/button'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Tray } from '@/features/tray/Tray'
import {
  type DesktopSnapshot,
  desktopSnapshot,
  isPage,
  type Page,
  parseSnapshot,
  previewTrayStatus,
} from '@/lib/ipc'

const Workspace = lazy(() => import('./Workspace'))
const preview = import.meta.env.DEV && import.meta.env.MODE === 'preview'

function reportStatus(status: 'normal' | 'paused' | 'running' | 'error') {
  if (preview) void previewTrayStatus(status).catch(() => console.warn('无法显示预览角标'))
}

export function App({ label }: { label: string }) {
  const [snapshot, setSnapshot] = useState<DesktopSnapshot>()
  const [request, setRequest] = useState<{ page: Page }>()
  const [enabled, setEnabled] = useState(false)
  const channelRef = useRef<BroadcastChannel | null>(null)
  const currentEnabled = useEffectEvent(() => enabled)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const theme = snapshot?.theme ?? 'system'

  // 预览窗口只同步样例开关，关闭应用后丢弃。真实模式不创建通道。
  useEffect(() => {
    if (!preview) return
    const channel = new BroadcastChannel('notlate-preview')
    channelRef.current = channel
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (typeof data === 'boolean') setEnabled(data)
      else if (data === 'read') channel.postMessage(currentEnabled())
    }
    channel.postMessage('read')
    return () => {
      channel.close()
      channelRef.current = null
    }
  }, [])

  function changeEnabled(value: boolean) {
    if (!preview) return
    setEnabled(value)
    channelRef.current?.postMessage(value)
  }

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

  useLayoutEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-reduced-transparency: reduce)')
    const sync = () => root.toggleAttribute('data-reduced-transparency', media.matches)
    sync()
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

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
    let disposed = false
    let unsubscribe: (() => void) | undefined
    const stops: Array<() => void> = []
    void listen<unknown>('theme-changed', event => {
      if (disposed) return
      try {
        const next = parseSnapshot(event.payload)
        setSnapshot(next)
        setFailed(false)
      } catch {
        void refresh()
      }
    })
      .then(stop => {
        if (disposed) stop()
        else stops.push(stop)
      })
      .catch(() => {
        if (!disposed) setFailed(true)
      })
    void listen<unknown>('state-changed', event => {
      if (disposed) return
      try {
        setSnapshot(parseSnapshot(event.payload))
        setFailed(false)
      } catch {
        void refresh()
      }
    })
      .then(stop => {
        if (disposed) stop()
        else stops.push(stop)
      })
      .catch(() => {
        if (!disposed) setFailed(true)
      })
    if (label === 'tray') {
      void refresh()
      window.addEventListener('focus', refresh)
    } else {
      // 先订阅再读取初始页，避免快速连续点击托盘入口时丢失后一次请求。
      void listen<unknown>('open-page', event => {
        if (!disposed && isPage(event.payload)) setRequest({ page: event.payload })
      })
        .then(stop => {
          if (disposed) return stop()
          unsubscribe = stop
          return refresh()
        })
        .catch(() => {
          if (!disposed) setFailed(true)
        })
    }
    return () => {
      disposed = true
      unsubscribe?.()
      for (const stop of stops) stop()
      current++
      window.removeEventListener('focus', refresh)
    }
  }, [label, attempt])

  if (label !== 'main' && label !== 'tray') return <p role="alert">未知窗口</p>
  const frame = (content: ReactNode) =>
    label === 'main' ? (
      <div className="flex h-screen flex-col">
        <div data-tauri-drag-region className="titlebar-safe shrink-0" />
        <div className="min-h-0 flex-1">{content}</div>
      </div>
    ) : (
      content
    )
  if (failed) {
    return frame(
      <div role="alert" className="space-y-3 p-4">
        <p>无法读取应用状态</p>
        <Button onClick={() => setAttempt(n => n + 1)}>重试</Button>
      </div>,
    )
  }
  if (!snapshot) return frame(<Loading />)
  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider>
        <Suspense fallback={frame(<Loading />)}>
          {label === 'tray' ? (
            <Tray
              snapshot={snapshot}
              preview={preview}
              enabled={enabled}
              onEnabledChange={changeEnabled}
              onStatusChange={reportStatus}
              onSnapshot={setSnapshot}
            />
          ) : (
            <Workspace
              snapshot={snapshot}
              request={request}
              onSaved={setSnapshot}
              enabled={enabled}
              onEnabledChange={changeEnabled}
            />
          )}
        </Suspense>
      </TooltipProvider>
    </MotionConfig>
  )
}
