import {
  ArrowUpRight,
  ChevronRight,
  Database,
  FolderOpen,
  LoaderCircle,
  RotateCcw,
  Trash2,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useLayoutEffect, useRef, useState } from 'react'
import orbit from '@/assets/orbit.svg'
import { Button } from '@/components/ui/button'
import { Wordmark } from '@/components/Wordmark'
import { openDestination } from '@/lib/ipc'
import { enter } from '@/lib/motion'
import { cn } from '@/lib/utils'

const ACTIONS = [
  {
    key: 'clear',
    label: '清空本地记录',
    icon: Trash2,
    message: '仅清空本地记录，不影响企业记录。此操作无法撤销。',
    confirm: '确认清空',
  },
  {
    key: 'reset',
    label: '恢复默认设置',
    icon: RotateCcw,
    message: '主题将跟随系统，设置恢复默认并关闭自动考勤。保留账号和记录。',
    confirm: '确认恢复',
  },
] as const

type Action = (typeof ACTIONS)[number]['key']

interface DataProps {
  preview: boolean
  saving: boolean
  onClear: () => void
  onReset: () => Promise<void>
}

export function DataManagement({ preview, saving, onClear, onReset }: DataProps) {
  const [action, setAction] = useState<Action>()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [empty, setEmpty] = useState(false)
  const cancel = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const reduced = useReducedMotion()

  useLayoutEffect(() => {
    if (action && !busy) cancel.current?.focus()
  }, [action, busy])

  function dismiss() {
    setAction(undefined)
    trigger.current?.focus()
  }

  async function confirm() {
    if (!action || busy || saving) return
    setBusy(true)
    setFailed(false)
    try {
      if (action === 'clear') {
        onClear()
        setEmpty(true)
      } else {
        await onReset()
      }
      dismiss()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="surface p-4">
      <h2 className="section-title mb-2">
        <Database aria-hidden size={16} />
        数据管理
      </h2>
      <Destination target="logs" />
      <div className="mt-1 border-t border-border pt-1">
        {ACTIONS.map(({ key, label, message, confirm: confirmLabel, icon: Icon }) => {
          const expanded = action === key
          const cleared = key === 'clear' && empty
          return (
            <fieldset
              key={key}
              aria-label={label}
              aria-describedby={expanded ? `${key}-details` : undefined}
              aria-busy={expanded && busy}
              onKeyDown={event => {
                if (expanded && event.key === 'Escape') {
                  event.preventDefault()
                  event.stopPropagation()
                  if (!busy) dismiss()
                }
              }}
              onBlur={event => {
                if (expanded && !busy && !event.currentTarget.contains(event.relatedTarget)) {
                  setAction(undefined)
                }
              }}
            >
              <button
                type="button"
                aria-label={label}
                aria-expanded={expanded}
                aria-disabled={cleared || busy || saving}
                disabled={false}
                className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 text-left transition-colors aria-[disabled=false]:hover:bg-control aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
                onClick={event => {
                  if (cleared || saving || busy) return
                  trigger.current = event.currentTarget
                  setFailed(false)
                  setAction(expanded ? undefined : key)
                }}
              >
                <Icon size={16} aria-hidden className="text-muted-foreground" />
                <span className="flex-1">{label}</span>
                {cleared && (
                  <span className="text-xs text-muted-foreground">
                    {preview ? '暂无预览记录' : '暂无本地记录'}
                  </span>
                )}
                <ChevronRight
                  aria-hidden
                  size={15}
                  className={cn(
                    'text-muted-foreground transition-transform',
                    expanded && 'rotate-90',
                  )}
                />
              </button>
              {expanded && (
                <motion.div
                  {...enter(reduced, 0.25)}
                  className="mb-1 flex items-center gap-3 rounded-lg bg-control p-3"
                >
                  <div className="flex-1 text-xs leading-5" id={`${key}-details`}>
                    {message}
                    {failed && (
                      <p role="alert" className="text-destructive">
                        操作失败，请重试。
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button
                      ref={cancel}
                      variant="ghost"
                      disabled={busy}
                      onMouseDown={event => event.preventDefault()}
                      onClick={dismiss}
                    >
                      取消
                    </Button>
                    <Button
                      variant="ghost"
                      className="text-destructive enabled:hover:bg-destructive/10 enabled:hover:text-destructive"
                      disabled={busy || saving}
                      onMouseDown={event => event.preventDefault()}
                      onClick={() => void confirm()}
                    >
                      {busy && <LoaderCircle aria-hidden className="motion-safe:animate-spin" />}
                      {confirmLabel}
                    </Button>
                  </div>
                </motion.div>
              )}
            </fieldset>
          )
        })}
      </div>
    </section>
  )
}

const DESTINATIONS = {
  repository: 'GitHub 仓库',
  releases: 'Releases',
  logs: '打开日志目录',
}

function Destination({ target }: { target: keyof typeof DESTINATIONS }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const logs = target === 'logs'
  async function open() {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try {
      await openDestination(target)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <Button
        variant="ghost"
        className={cn(
          'px-2 text-[13px] font-normal enabled:hover:bg-control',
          logs && 'h-10 w-full justify-start text-foreground',
        )}
        disabled={busy}
        aria-busy={busy}
        onClick={() => void open()}
      >
        {logs && <FolderOpen aria-hidden className="text-muted-foreground" />}
        {DESTINATIONS[target]}
        {busy ? (
          <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
        ) : (
          <ArrowUpRight aria-hidden className={cn('text-muted-foreground', logs && 'ml-auto')} />
        )}
      </Button>
      {failed && (
        <p role="alert" className="px-2 text-xs text-destructive">
          无法打开{logs ? '日志目录' : '链接'}，请重试。
        </p>
      )}
    </div>
  )
}

export function About({ version }: { version: string }) {
  const reduced = useReducedMotion()
  return (
    <section
      className="surface relative isolate overflow-hidden px-4 py-6 text-center"
      aria-label="关于应用"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 560 200"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full text-primary-text/10"
        fill="none"
        stroke="currentColor"
      >
        <ellipse cx="280" cy="105" rx="270" ry="98" transform="rotate(-13 280 105)" />
        <ellipse cx="280" cy="105" rx="222" ry="146" transform="rotate(-13 280 105)" />
        <circle cx="72" cy="105" r="4" fill="currentColor" />
      </svg>
      <motion.img {...enter(reduced)} src={orbit} className="mx-auto size-14" alt="" />
      <h2 className="mt-1">
        <Wordmark />
      </h2>
      <p className="text-xs text-muted-foreground">
        <span className="tabular-nums">v{version}</span> · 通过 Releases 手动更新
      </p>
      <div className="mt-2 flex items-start justify-center gap-2">
        <Destination target="repository" />
        <Destination target="releases" />
      </div>
    </section>
  )
}
