import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { CalendarDays, ListChecks, Settings2 } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { lazy, Suspense, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import orbit from '@/assets/orbit.svg'
import { Loading } from '@/components/Loading'
import { Button } from '@/components/ui/button'
import { Wordmark } from '@/components/Wordmark'
import type { Filter } from '@/features/records/model'
import {
  type CalendarView,
  defaultPlan,
  defaultRules,
  type PlanRules,
} from '@/features/schedule/model'
import { defaultPreferences } from '@/features/settings/model'
import {
  type AppSnapshot,
  appSnapshot,
  clearRecords,
  closeMain,
  type DesktopSnapshot,
  invokeCode,
  type Page,
  parseAppSnapshot,
  resetSettings,
  savePlan,
  savePreferences,
  setTheme,
} from '@/lib/ipc'
import { enter, glide } from '@/lib/motion'
import { cn } from '@/lib/utils'

const Schedule = lazy(() => import('@/features/schedule/Schedule'))
const Records = lazy(() => import('@/features/records/Records'))
const Settings = lazy(() => import('@/features/settings/Settings'))
const pages = {
  schedule: {
    title: '考勤计划',
    description: '设置上下班时间、触发条件和特殊日期',
    icon: CalendarDays,
  },
  records: {
    title: '执行记录',
    description: '最近 30 天 · 仅包含 NotLate 的本地执行记录',
    icon: ListChecks,
  },
  settings: { title: '应用设置', description: '管理考勤服务、外观与运行偏好', icon: Settings2 },
}
const order: Page[] = ['schedule', 'records', 'settings']

const samples =
  import.meta.env.DEV && import.meta.env.MODE === 'preview'
    ? await Promise.all([
        import('@/features/schedule/preview'),
        import('@/features/records/preview'),
      ])
    : null

interface WorkspaceProps {
  snapshot: DesktopSnapshot
  request: { page: Page } | undefined
  onSaved: (value: DesktopSnapshot) => void
  enabled: boolean
  onEnabledChange: (value: boolean) => void
}

export default function Workspace({
  snapshot,
  request,
  onSaved,
  enabled,
  onEnabledChange,
}: WorkspaceProps) {
  const [page, setPage] = useState(request?.page ?? snapshot.page)
  const [plan, setPlan] = useState(samples?.[0].previewPlan ?? defaultPlan)
  const [calendar, setCalendar] = useState<CalendarView>(() => {
    const now = new Date()
    return {
      month: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
      selected: null,
    }
  })
  const [preferences, setPreferences] = useState(defaultPreferences)
  const [records, setRecords] = useState(() => samples?.[1].sampleRecords(new Date()) ?? [])
  const [filter, setFilter] = useState<Filter>('all')
  const [cleared, setCleared] = useState(false)
  const [invalid, setInvalid] = useState(false)
  const [pending, setPending] = useState<Page | 'close'>()
  const [compact, setCompact] = useState(false)
  const [ready, setReady] = useState(samples !== null)
  const [loadError, setLoadError] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [calendarYears, setCalendarYears] = useState<number[]>([])
  const [rules, setRules] = useState<PlanRules>(defaultRules)
  const offsets = useRef({ schedule: 0, records: 0, settings: 0 })
  const reduce = useReducedMotion()
  const preview = samples !== null

  const apply = useEffectEvent((next: AppSnapshot) => {
    setPlan(next.plan)
    setPreferences(next.preferences)
    setRecords(next.records)
    onEnabledChange(next.enabled)
    onSaved(next)
    setCalendarYears(next.calendarYears)
    setRules(next.rules)
    setSaveError('')
  })

  useEffect(() => {
    if (preview) return
    let disposed = false
    void appSnapshot()
      .then(next => {
        if (!disposed) {
          apply(next)
          setReady(true)
          setLoadError(false)
        }
      })
      .catch(() => {
        if (!disposed) setLoadError(true)
      })
    const stop = listen<unknown>('state-changed', event => {
      if (disposed) return
      try {
        apply(parseAppSnapshot(event.payload))
      } catch {
        setLoadError(true)
      }
    })
    return () => {
      disposed = true
      void stop.then(unlisten => unlisten())
    }
  }, [preview])

  function navigate(next: Page) {
    if (page === next) return
    if (invalid) return setPending(next)
    setPage(next)
  }

  const handleRequest = useEffectEvent(navigate)
  useEffect(() => {
    if (request) handleRequest(request.page)
  }, [request])

  useEffect(() => {
    if (!invalid) return
    const stop = getCurrentWindow().onCloseRequested(event => {
      event.preventDefault()
      setPending('close')
    })
    return () => {
      void stop.then(unlisten => unlisten())
    }
  }, [invalid])

  async function persistPlan(next: typeof plan) {
    if (preview) {
      setPlan(next)
      if (next.enabled !== enabled) onEnabledChange(next.enabled)
      return
    }
    try {
      apply(await savePlan(next))
    } catch (error) {
      if (invokeCode(error) === 'VALIDATION' && next.enabled) {
        setSaveError('请先完成登录验证。')
        return
      }
      setSaveError('未能保存考勤计划，已保留上次有效配置。')
    }
  }

  async function persistPreferences(next: typeof preferences, password?: string) {
    if (preview) {
      setPreferences({
        ...next,
        hasPassword: password === undefined ? next.hasPassword : password.length > 0,
      })
      return
    }
    try {
      apply(await savePreferences(next, password))
    } catch {
      setSaveError('未能保存设置，已保留上次有效配置。')
    }
  }

  async function reset() {
    if (preview) {
      const next = await setTheme('system')
      onSaved(next)
      setPlan(defaultPlan)
      onEnabledChange(false)
      setPreferences(previous => ({
        ...defaultPreferences,
        account: previous.account,
        hasPassword: previous.hasPassword,
      }))
      return
    }
    apply(await resetSettings())
  }

  async function clear() {
    if (preview) {
      setRecords([])
      setCleared(true)
      setFilter('all')
      return
    }
    apply(await clearRecords())
    setCleared(true)
    setFilter('all')
  }

  if (loadError) {
    return (
      <div role="alert" className="space-y-3 p-6">
        <p>无法读取本地配置</p>
        <Button
          onClick={() => {
            setLoadError(false)
            setReady(false)
            void appSnapshot()
              .then(next => {
                apply(next)
                setReady(true)
              })
              .catch(() => setLoadError(true))
          }}
        >
          重试
        </Button>
      </div>
    )
  }
  if (!ready) return <Loading />

  const header = pages[page]
  return (
    <div className="workspace flex h-screen flex-col overflow-hidden">
      <div data-tauri-drag-region className="titlebar-safe shrink-0" />
      <div className="flex min-h-0 flex-1 gap-3 px-3 pb-3">
        <aside className="sidebar w-40 shrink-0 px-2 py-3">
          <div data-tauri-drag-region className="flex h-10 items-center gap-1.5 px-2">
            <img src={orbit} alt="" className="size-7" />
            <Wordmark />
          </div>
          <nav aria-label="功能导航" className="mt-5 grid gap-1">
            {order.map(key => {
              const { title, icon: Icon } = pages[key]
              return (
                <motion.button
                  type="button"
                  key={key}
                  onClick={() => navigate(key)}
                  aria-current={page === key ? 'page' : undefined}
                  whileTap={reduce ? {} : { scale: 0.98 }}
                  className={cn(
                    'relative isolate flex h-10 items-center gap-2.5 rounded-lg px-3 text-[13px] font-medium transition-colors',
                    page === key ? 'text-primary-text' : 'hover:bg-foreground/5',
                  )}
                >
                  {page === key && (
                    <motion.span
                      layoutId="navigation"
                      transition={glide}
                      className="absolute inset-0 -z-10 rounded-lg bg-primary/10"
                    />
                  )}
                  <Icon aria-hidden size={17} strokeWidth={1.8} />
                  {title}
                </motion.button>
              )
            })}
          </nav>
        </aside>
        <main className="flex min-w-0 flex-1 flex-col">
          <header
            data-tauri-drag-region
            className={cn(
              'flex shrink-0 items-center justify-between px-3 transition-[height] duration-250',
              compact ? 'h-9' : 'h-16',
            )}
          >
            <motion.div key={page} {...enter(reduce)}>
              <h1
                className={cn(
                  'font-semibold transition-[font-size] duration-250',
                  compact ? 'text-sm' : 'text-[22px]',
                )}
              >
                {header.title}
              </h1>
              {!compact && <p className="text-xs text-muted-foreground">{header.description}</p>}
            </motion.div>
            {preview && (
              <span className="rounded-md bg-primary/9 px-2 py-1 text-xs font-medium text-primary-text">
                界面预览 · 模拟数据
              </span>
            )}
          </header>
          {(saveError || snapshot.configWarning || snapshot.recordsWarning) && (
            <p role="alert" className="px-3 text-xs text-destructive">
              {saveError ||
                (snapshot.configWarning
                  ? '本地配置损坏，已恢复默认并关闭自动执行。'
                  : '执行记录损坏，已重新初始化本地记录。')}
            </p>
          )}
          <Suspense fallback={<Loading />}>
            <ScrollPage
              key={page}
              initial={offsets.current[page]}
              onOffset={offset => {
                offsets.current[page] = offset
                setCompact(current => offset > (current ? 6 : 38))
              }}
            >
              {page === 'schedule' && (
                <Schedule
                  plan={{ ...plan, enabled: preview ? enabled : plan.enabled }}
                  preview={preview}
                  onChange={value => void persistPlan(value)}
                  view={calendar}
                  onViewChange={setCalendar}
                  onInvalidChange={setInvalid}
                  calendarYears={calendarYears}
                  rules={rules}
                />
              )}
              {page === 'records' && (
                <Records records={records} cleared={cleared} filter={filter} onFilter={setFilter} />
              )}
              {page === 'settings' && (
                <Settings
                  snapshot={snapshot}
                  onSaved={onSaved}
                  preview={preview}
                  preferences={preferences}
                  onChange={(value, password) => void persistPreferences(value, password)}
                  onInvalidChange={setInvalid}
                  onClear={() => void clear()}
                  onReset={reset}
                />
              )}
            </ScrollPage>
          </Suspense>
        </main>
      </div>
      {pending && (
        <LeaveDialog
          cancel={() => setPending(undefined)}
          discard={async () => {
            if (pending === 'close') return closeMain()
            setInvalid(false)
            setPending(undefined)
            setPage(pending)
          }}
        />
      )}
    </div>
  )
}

function ScrollPage({
  initial,
  onOffset,
  children,
}: {
  initial: number
  onOffset: (offset: number) => void
  children: React.ReactNode
}) {
  const scroll = useRef<HTMLDivElement>(null)
  const restore = useEffectEvent(() => {
    const node = scroll.current
    if (node) {
      node.scrollTop = initial
      onOffset(node.scrollTop)
    }
  })
  useLayoutEffect(() => restore(), [])
  return (
    <div
      ref={scroll}
      onScroll={event => onOffset(event.currentTarget.scrollTop)}
      className="scroll-page min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-5"
    >
      <div className="page-body">{children}</div>
    </div>
  )
}

function LeaveDialog({ cancel, discard }: { cancel: () => void; discard: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      onCancel={cancel}
      aria-labelledby="discard-title"
      className="floating-layer m-auto w-80 rounded-[11px] p-5 text-foreground backdrop:bg-black/20"
    >
      <h2 id="discard-title" className="section-title">
        放弃未保存的输入？
      </h2>
      <p className="my-3 text-muted-foreground">部分内容无效。离开后，这些输入将丢失。</p>
      {failed && <p role="alert">无法关闭窗口，请重试。</p>}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" onClick={cancel}>
          继续编辑
        </Button>
        <Button onClick={() => void discard().catch(() => setFailed(true))}>放弃并离开</Button>
      </div>
    </dialog>
  )
}
