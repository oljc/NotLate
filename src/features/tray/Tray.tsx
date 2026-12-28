import {
  CalendarDays,
  Check,
  ChevronRight,
  Fingerprint,
  History,
  LoaderCircle,
  Power,
  RefreshCw,
  RotateCw,
  Search,
  Settings,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Tip } from '@/components/ui/tooltip'
import { Wordmark } from '@/components/Wordmark'
import {
  appSnapshot,
  attemptAttendance,
  type DesktopSnapshot,
  desktopSnapshot,
  hidePanel,
  invokeCode,
  openPage,
  quitApp,
  refreshAttendance,
  resizePanel,
  type ServiceOutcome,
  type ShiftCard,
  savePlan,
} from '@/lib/ipc'
import { enter } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { usePreview } from './preview'
import { TimeOrbit } from './TimeOrbit'
import { type CardStatus, TrayCard } from './TrayCard'
import { usePanelClock } from './usePanelClock'

type TrayStatus = 'normal' | 'paused' | 'running' | 'error'
interface TrayProps {
  snapshot: DesktopSnapshot
  preview: boolean
  enabled: boolean
  onEnabledChange: (enabled: boolean) => void
  onStatusChange: (status: TrayStatus) => void
  onSnapshot?: (snapshot: DesktopSnapshot) => void
}

const date = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' })
const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'long' })
const time = new Intl.DateTimeFormat('zh-CN', {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})
const names = { start: '上班', end: '下班' }
const entries = [
  { name: '考勤计划', icon: CalendarDays, open: () => openPage('schedule') },
  { name: '执行记录', icon: History, open: () => openPage('records') },
  { name: '应用设置', icon: Settings, open: () => openPage('settings') },
  { name: '退出 NotLate', icon: Power, open: quitApp },
]

type Preview = ReturnType<typeof usePreview>
type PanelProps = TrayProps & ReturnType<typeof usePanelClock>

export function Tray(props: TrayProps) {
  const clock = usePanelClock()
  if (import.meta.env.DEV && props.preview) return <PreviewPanel {...props} {...clock} />
  return <Panel {...props} {...clock} />
}

function PreviewPanel(props: PanelProps) {
  const sample = usePreview(props.now)
  return <Panel {...props} sample={sample} />
}

function mainAction(status: CardStatus, name: string, rest: boolean) {
  switch (status) {
    case 'loading':
      return { text: '请先刷新考勤状态', icon: RefreshCw }
    case 'running':
      return { text: `${name}打卡中`, icon: LoaderCircle }
    case 'verifying':
      return { text: `正在核验${name}结果`, icon: LoaderCircle }
    case 'unknown':
      return { text: `查询${name}结果`, icon: Search }
    case 'failed':
      return { text: `重试${name}打卡`, icon: RotateCw }
    case 'completed':
      return { text: `${name}已完成`, icon: Check }
    case 'success':
      return { text: `${name}打卡成功`, icon: Check }
    case 'unset':
    case 'early':
    case 'pending':
    case 'missed':
      return { text: `${rest ? '手动' : ''}${name}打卡`, icon: Fingerprint }
  }
}

function liveCard(card: ShiftCard, busy: boolean) {
  if (busy) {
    return { status: 'running' as const, time: card.actual ?? card.planned ?? undefined }
  }
  if (card.status === 'completed') {
    return { status: 'completed' as const, time: card.actual ?? undefined }
  }
  if (card.status === 'unset') return { status: 'unset' as const, time: undefined }
  return { status: card.status, time: card.planned ?? undefined }
}

function Panel({
  snapshot,
  enabled,
  onEnabledChange,
  onStatusChange,
  onSnapshot,
  now,
  visible,
  sample,
}: PanelProps & { sample?: Preview }) {
  const [error, setError] = useState('')
  const [hint, setHint] = useState('')
  const [picked, setPicked] = useState<'start' | 'end' | null>(null)
  const [busy, setBusy] = useState(false)
  const panel = useRef<HTMLElement>(null)
  const latestNow = useRef(now)
  latestNow.current = now
  const reduced = useReducedMotion()
  const animate = visible && !reduced
  const automatic = sample ? enabled : snapshot.enabled
  const defaultTarget =
    snapshot.arrivalCard.status === 'completed' && snapshot.departureCard.status !== 'completed'
      ? 'end'
      : 'start'
  const selected = sample?.target ?? picked ?? defaultTarget
  const live = liveCard(selected === 'start' ? snapshot.arrivalCard : snapshot.departureCard, busy)
  const status = sample?.cards[selected].status ?? live.status
  const done = status === 'success' || status === 'completed'
  const needsRefresh = sample?.refreshFailed || sample?.loading
  const action = sample
    ? mainAction(needsRefresh ? 'loading' : status, names[selected], !!sample.rest)
    : busy
      ? { text: `${names[selected]}打卡中`, icon: LoaderCircle }
      : done
        ? { text: `${names[selected]}已完成`, icon: Check }
        : { text: `${names[selected]}打卡`, icon: Fingerprint }
  const ActionIcon = sample?.refreshing ? LoaderCircle : action.icon
  let trayStatus: TrayStatus = automatic ? 'normal' : 'paused'
  if (sample?.error || sample?.unknown) trayStatus = 'error'
  if (sample?.busy) trayStatus = 'running'
  const report = useEffectEvent(onStatusChange)
  useEffect(() => {
    report(trayStatus)
  }, [trayStatus])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape' && !event.repeat && !event.isComposing) {
        void hidePanel().catch(() => setError('无法收起面板'))
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useLayoutEffect(() => {
    const node = panel.current
    if (!node || typeof ResizeObserver === 'undefined') return
    let last = 0
    let frame = 0
    const sync = () => {
      const height = Math.ceil(node.getBoundingClientRect().height)
      if (height < 1 || Math.abs(height - last) < 1) return
      last = height
      void resizePanel(height).catch(() => undefined)
    }
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(sync)
    })
    observer.observe(node)
    sync()
    return () => {
      observer.disconnect()
      cancelAnimationFrame(frame)
    }
  }, [])

  const canAct = sample ? !sample.busy && !needsRefresh && !done : !busy && !done
  const refreshLabel = '刷新考勤状态'

  useEffect(() => {
    if (!visible) {
      setPicked(null)
      setHint('')
    }
  }, [visible])

  useEffect(() => {
    if (sample || !visible) return
    const requestedAt = now
    void desktopSnapshot()
      .then(next => {
        if (requestedAt === latestNow.current) onSnapshot?.(next)
      })
      .catch(() => undefined)
  }, [now, visible, sample, onSnapshot])

  useEffect(() => {
    if (!hint) return
    const timer = window.setTimeout(() => setHint(''), 2400)
    return () => window.clearTimeout(timer)
  }, [hint])

  async function run(task: () => Promise<ServiceOutcome>) {
    if (busy) return
    setBusy(true)
    setError('')
    setHint('')
    try {
      const outcome = await task()
      if (outcome.code === 'LOCAL_LIMIT') setHint(outcome.message)
      else if (
        !outcome.verified ||
        outcome.code === 'ATTENDANCE_UNKNOWN' ||
        outcome.code === 'ATTENDANCE_BLOCKED'
      ) {
        setError(outcome.message)
      }
      const next = await desktopSnapshot().catch(() => undefined)
      if (next) onSnapshot?.(next)
    } catch {
      setError('本次操作没有完成，请稍后重试。')
    } finally {
      setBusy(false)
    }
  }
  let next = sample?.plan?.label ?? snapshot.next?.label ?? '暂无计划'
  if (sample && !automatic) next = '已暂停'
  if (!sample && !automatic) next = snapshot.next?.label ?? '已暂停'
  const normalState = done ? 'success' : 'waiting'
  const orbit = trayStatus === 'normal' ? normalState : trayStatus
  const dayType = sample?.rest
    ? '休息日'
    : snapshot.dayKind === 'holiday'
      ? '节假日'
      : snapshot.dayKind === 'makeup'
        ? '调休工作日'
        : snapshot.dayKind === 'rest'
          ? '休息日'
          : snapshot.dayKind === 'custom'
            ? '自定义'
            : '工作日'

  return (
    <motion.main
      ref={panel}
      {...enter(!animate, 0.22)}
      className="flex flex-col gap-3 px-5 py-4 [&>*]:shrink-0"
    >
      <header className="grid gap-2">
        <div className="flex h-8 items-center gap-2">
          <Wordmark />
          {sample && (
            <Tip label={sample.busy ? '展示样例结果' : '切换预览样例'}>
              <button
                type="button"
                className="inline-flex h-6 items-center gap-0.5 rounded-md bg-warning/12 pr-1 pl-2 text-[11px] font-medium text-foreground transition-colors hover:bg-warning/22"
                onClick={sample.advance}
              >
                预览 · {sample.label}
                <ChevronRight aria-hidden size={12} />
              </button>
            </Tip>
          )}
          <Tip label={refreshLabel}>
            <button
              type="button"
              aria-label="刷新考勤状态"
              className="icon-button ml-auto"
              disabled={sample ? sample.busy : busy}
              onClick={() => {
                if (sample) sample.refresh()
                else void run(refreshAttendance)
              }}
            >
              <RefreshCw
                aria-hidden
                size={16}
                className={cn(sample?.refreshing && animate && 'motion-safe:animate-spin')}
              />
            </button>
          </Tip>
        </div>
        <div className="flex min-h-5 items-center gap-2 leading-5">
          <span className="font-medium tabular-nums">{date.format(now)}</span>
          <span className="text-muted-foreground">{weekday.format(now)}</span>
          <span className="rounded-md bg-control px-1.5 text-[11px]">
            {sample?.loading ? '日类型未知' : dayType}
          </span>
          {sample?.syncedAt && (
            <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">
              {sample.refreshFailed ? '缓存' : '同步'} {time.format(sample.syncedAt)}
            </span>
          )}
          {!sample && snapshot.syncedAt && (
            <span className="ml-auto text-[11px] text-muted-foreground tabular-nums">
              同步 {time.format(new Date(snapshot.syncedAt))}
            </span>
          )}
          {!sample && !snapshot.calendarCovered && (
            <span className="ml-auto text-[11px] text-warning">节假日未覆盖</span>
          )}
        </div>
      </header>
      <section aria-label="今日考勤" className="grid grid-cols-2 gap-2">
        {(['start', 'end'] as const).map(key => {
          const card = liveCard(
            key === 'start' ? snapshot.arrivalCard : snapshot.departureCard,
            busy && selected === key,
          )
          return (
            <TrayCard
              key={key}
              name={names[key]}
              status={sample?.cards[key].status ?? card.status}
              time={sample?.cards[key].time ?? card.time}
              selected={!sample?.loading && selected === key}
              disabled={sample ? sample.busy || sample.loading : busy}
              animate={animate}
              onSelect={() => {
                setHint('')
                setError('')
                if (sample) sample.select(key)
                else setPicked(key)
              }}
            />
          )
        })}
      </section>
      <div className="relative">
        <Button
          disabled={!canAct}
          aria-busy={sample ? !!sample.busy : busy}
          aria-live="polite"
          onClick={() => {
            if (sample) sample.execute()
            else void run(() => attemptAttendance(selected === 'start' ? 'arrival' : 'departure'))
          }}
          className={cn(
            'w-full rounded-[10px] disabled:opacity-100',
            !canAct && !sample?.busy && 'bg-control text-muted-foreground',
            done && !needsRefresh && !sample?.busy && 'bg-success/10 text-success',
          )}
        >
          <motion.span
            key={sample?.refreshing ? 'refresh' : action.text}
            className="inline-flex items-center gap-2"
            initial={animate ? { y: 3, opacity: 0 } : false}
            animate={{ y: 0, opacity: 1 }}
            transition={{ duration: done ? 0.4 : 0.17 }}
          >
            <ActionIcon
              aria-hidden
              className={cn((sample?.busy || busy) && animate && 'motion-safe:animate-spin')}
            />
            {sample?.refreshing ? '正在刷新' : action.text}
          </motion.span>
        </Button>
        <p
          className={cn(
            'pointer-events-none absolute inset-x-0 top-full z-10 pt-0.5 text-center text-xs leading-4',
            hint ? 'text-muted-foreground' : 'text-transparent',
          )}
          aria-live="polite"
        >
          {hint}
        </p>
      </div>
      <section className="surface flex min-h-16 items-center gap-3 px-3 py-2">
        <TimeOrbit
          state={sample?.unknown && orbit === 'error' ? 'unknown' : orbit}
          now={now}
          plan={sample?.plan ?? null}
          animate={animate}
        />
        <div className="flex-1">
          <h2 className="text-xs text-muted-foreground">下次执行</h2>
          <p className="text-sm font-semibold tabular-nums">{next}</p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <label htmlFor="tray-automatic">自动执行</label>
          <Switch
            id="tray-automatic"
            checked={automatic}
            onCheckedChange={value => {
              if (sample) {
                setError('')
                onEnabledChange(value)
                return
              }
              if (value && !snapshot.verified) {
                setError('请先完成登录验证。')
                return
              }
              setError('')
              void appSnapshot()
                .then(current => savePlan({ ...current.plan, enabled: value }))
                .then(next => onSnapshot?.(next))
                .catch(err => {
                  setError(
                    value && invokeCode(err) === 'VALIDATION'
                      ? '请先完成登录验证。'
                      : '无法更新自动执行。',
                  )
                })
            }}
          />
        </div>
      </section>
      {(snapshot.storageWarning || error || sample?.refreshFailed) && (
        <div role="alert" className="space-y-1 rounded-lg bg-warning/10 px-3 py-2 text-xs">
          {sample?.refreshFailed && <p>刷新失败，当前显示上次同步的状态。</p>}
          {snapshot.storageWarning && <p>外观偏好不可用，已跟随系统。</p>}
          {snapshot.configWarning && <p>本地配置损坏，已恢复默认并关闭自动执行。</p>}
          {error && <p className="text-destructive">{error}</p>}
        </div>
      )}
      <footer className="flex items-center justify-between px-3">
        {entries.map(({ name, icon: Icon, open }) => (
          <Tip key={name} label={name}>
            <button
              type="button"
              aria-label={name}
              className="icon-button"
              onClick={() => {
                setError('')
                void open().catch(() => setError(`无法${Icon === Power ? '' : '打开'}${name}`))
              }}
            >
              <Icon aria-hidden size={17} />
            </button>
          </Tip>
        ))}
      </footer>
    </motion.main>
  )
}
