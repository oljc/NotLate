import { CalendarDays } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Popover, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { DayEditor } from './DayEditor'
import {
  DAY_LABEL,
  dateLabel,
  effectiveKind,
  holidayName,
  isDate,
  localDate,
  monthGrid,
  navigationDate,
  planSummary,
  WEEKDAYS,
} from './dates'
import { MonthPicker } from './MonthPicker'
import { type CalendarView, defaultRules, type Plan, type PlanRules } from './model'

function useToday(): string {
  const [today, setToday] = useState(() => localDate(new Date()))
  useEffect(() => {
    let timer: number | undefined
    function refresh() {
      window.clearTimeout(timer)
      if (document.hidden) return
      const now = new Date()
      setToday(localDate(now))
      const midnight = new Date(now).setHours(24, 0, 0, 0)
      timer = window.setTimeout(refresh, midnight - now.getTime())
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])
  return today
}

const MARK = { work: '', rest: '', holiday: '休', makeup: '班', custom: '自' }
const LEGEND = [
  ['work', '工作日'],
  ['rest', '休息日'],
  ['holiday', '节假日'],
  ['makeup', '调休'],
  ['custom', '自定义'],
] as const

export function Calendar({
  plan,
  onChange,
  view,
  onViewChange,
  preview,
  calendarYears = [],
  rules = defaultRules,
}: {
  plan: Plan
  onChange: (plan: Plan) => void
  view: CalendarView
  onViewChange: (view: CalendarView) => void
  preview: boolean
  calendarYears?: number[]
  rules?: PlanRules
}) {
  const reduced = useReducedMotion()
  const today = useToday()
  const month = isDate(`${view.month}-01`) ? view.month : today.slice(0, 7)
  const [open, setOpen] = useState<string | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [direction, setDirection] = useState(0)
  const dates = monthGrid(month)
  const year = Number(month.slice(0, 4))
  const covered = preview || calendarYears.includes(year)
  const tabStop =
    [cursor, view.selected, today].find(date => date && dates.includes(date)) ?? `${month}-01`
  const activeButton = useRef<HTMLButtonElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  const pendingFocus = useRef(false)
  const previousMonth = useRef(month)

  useLayoutEffect(() => {
    if (!pendingFocus.current || !tabStop.startsWith(month)) return
    pendingFocus.current = false
    activeButton.current?.focus({ preventScroll: true })
  }, [tabStop, month])

  useLayoutEffect(() => {
    if (previousMonth.current === month) return
    previousMonth.current = month
    const node = grid.current
    if (!node || reduced || !direction) return
    node.animate(
      [
        { opacity: 0.72, transform: `translateX(${direction * 10}px)` },
        { opacity: 1, transform: 'translateX(0)' },
      ],
      { duration: 200, easing: 'ease-out' },
    )
  }, [direction, month, reduced])

  function navigate(next: string, selected = view.selected) {
    setDirection(next > month ? 1 : -1)
    setOpen(null)
    setCursor(null)
    onViewChange({ month: next, selected })
  }

  function openDay(date: string, next = month) {
    setOpen(date)
    setCursor(date)
    onViewChange({ month: next, selected: date })
  }

  return (
    <section className="surface p-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="section-title">
          <CalendarDays size={16} className="text-muted-foreground" />
          工作日历
        </h2>
        <MonthPicker
          month={month}
          onSelect={navigate}
          onToday={() => navigate(today.slice(0, 7), today)}
        />
      </div>
      <p className="mb-1.5 h-4 text-xs leading-4 text-warning">
        {!preview && !covered ? `${year} 年暂无官方节假日数据` : '\u00a0'}
      </p>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] leading-6 text-muted-foreground">
        {WEEKDAYS.map(day => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <div ref={grid} className="overflow-hidden">
        <div className="grid grid-cols-7 gap-1 tabular-nums">
          {dates.map(date => {
            if (!isDate(date)) return <span key={date} />
            const kind = effectiveKind(date, plan)
            const mark = MARK[kind]
            const name = holidayName(date, plan.calendar)
            const summary = planSummary(date, plan)
            const current = date === today
            const selected = date === view.selected
            const outside = !date.startsWith(month)
            const label = `${dateLabel(date)} ${DAY_LABEL[kind]}${name ? ` ${name}` : ''}${summary.primary ? ` ${summary.primary}${summary.secondary ? ` ${summary.secondary}` : ''}` : ''}`
            return (
              <Popover
                key={date}
                open={open === date}
                onOpenChange={shown => {
                  if (shown) openDay(date)
                  else setOpen(previous => (previous === date ? null : previous))
                }}
              >
                <PopoverTrigger asChild>
                  <button
                    ref={date === tabStop ? activeButton : undefined}
                    id={`day-${date}`}
                    type="button"
                    tabIndex={date === tabStop ? 0 : -1}
                    aria-label={label}
                    aria-pressed={selected}
                    aria-current={current ? 'date' : undefined}
                    className={cn(
                      'relative flex h-[60px] flex-col items-stretch rounded-lg px-1.5 py-1.5 text-left transition-[background-color,box-shadow,opacity] duration-150',
                      'hover:bg-foreground/6 active:bg-foreground/10',
                      kind === 'holiday' && 'bg-destructive/8 hover:bg-destructive/12',
                      kind === 'makeup' && 'bg-warning/10 hover:bg-warning/14',
                      kind === 'custom' && 'bg-primary/8 hover:bg-primary/12',
                      selected && 'bg-primary/10 shadow-[inset_0_0_0_1px_var(--primary-text)]',
                      outside && 'opacity-45',
                    )}
                    onKeyDown={event => {
                      const target = navigationDate(date, event.key, event.shiftKey)
                      if (!target) return
                      event.preventDefault()
                      if (!isDate(target) || target === date) return
                      const next = target.slice(0, 7)
                      if (next !== month) navigate(next)
                      pendingFocus.current = true
                      setCursor(target)
                    }}
                  >
                    <span className="flex items-start justify-between gap-1">
                      <span
                        className={cn(
                          'inline-flex size-5 items-center justify-center rounded-md text-[14px] leading-none font-semibold',
                          kind === 'rest' && !current && 'font-medium text-muted-foreground',
                          kind === 'holiday' && !current && 'text-destructive',
                          kind === 'makeup' && !current && 'text-warning',
                          current && 'bg-primary text-primary-foreground',
                        )}
                      >
                        {Number(date.slice(8))}
                      </span>
                      {mark && (
                        <span
                          className={cn(
                            'pt-0.5 text-[10px] font-medium',
                            kind === 'holiday' && 'text-destructive',
                            kind === 'makeup' && 'text-warning',
                            kind === 'custom' && 'text-primary-text',
                          )}
                        >
                          {mark}
                        </span>
                      )}
                    </span>
                    <span
                      className={cn(
                        'mt-auto min-h-6 text-[10px] leading-3',
                        kind === 'custom' ? 'text-primary-text' : 'text-muted-foreground',
                        kind === 'holiday' && 'text-destructive/80',
                      )}
                    >
                      <span className="block truncate">{summary.primary}</span>
                      {summary.secondary && (
                        <span className="block truncate">{summary.secondary}</span>
                      )}
                    </span>
                  </button>
                </PopoverTrigger>
                {selected && (
                  <DayEditor
                    date={date}
                    plan={plan}
                    onChange={onChange}
                    preview={preview}
                    rules={rules}
                  />
                )}
              </Popover>
            )
          })}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
        {LEGEND.map(([kind, text]) => (
          <span key={kind} className="inline-flex items-center gap-1">
            <span
              className={cn(
                'size-1.5 rounded-full',
                kind === 'work' && 'bg-foreground/35',
                kind === 'rest' && 'bg-muted-foreground/45',
                kind === 'holiday' && 'bg-destructive/70',
                kind === 'makeup' && 'bg-warning/80',
                kind === 'custom' && 'bg-primary',
              )}
            />
            {text}
          </span>
        ))}
      </div>
    </section>
  )
}
