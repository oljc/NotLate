import { CalendarDays, Info } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Popover, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { DayEditor } from './DayEditor'
import {
  DAY_LABEL,
  dateLabel,
  dayType,
  isDate,
  localDate,
  monthGrid,
  navigationDate,
  WEEKDAYS,
} from './dates'
import { MonthPicker } from './MonthPicker'
import type { CalendarView, Plan } from './model'
import type { Editing } from './TimeFields'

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

const DAY_STYLE = {
  work: 'hover:bg-foreground/6',
  rest: 'text-muted-foreground hover:bg-foreground/6',
  holiday: 'bg-destructive/10 text-destructive hover:bg-destructive/15',
  makeup: 'bg-warning/10 text-warning hover:bg-warning/15',
  custom: 'bg-primary/10 text-primary-text hover:bg-primary/15',
}

const MARK = { work: '', rest: '', holiday: '休', makeup: '班', custom: '自' }

export function Calendar({
  plan,
  onChange,
  view,
  onViewChange,
  preview,
  editing,
  calendarYears = [],
}: {
  plan: Plan
  onChange: (plan: Plan) => void
  view: CalendarView
  onViewChange: (view: CalendarView) => void
  preview: boolean
  editing: Editing
  calendarYears?: number[]
}) {
  const reduced = useReducedMotion()
  const today = useToday()
  const month = isDate(`${view.month}-01`) ? view.month : today.slice(0, 7)
  const [open, setOpen] = useState<string | null>(null)
  const [cursor, setCursor] = useState<string | null>(null)
  const [direction, setDirection] = useState(0)
  const dates = monthGrid(month)
  const tabStop =
    [cursor, view.selected, today].find(date => date && dates.includes(date)) ?? `${month}-01`
  const activeButton = useRef<HTMLButtonElement>(null)
  const pendingFocus = useRef(false)
  const invalid = Object.keys(editing.drafts)
    .find(key => !key.startsWith(':') && editing.drafts[key]?.error)
    ?.slice(0, 10)

  useLayoutEffect(() => {
    if (!pendingFocus.current || !tabStop.startsWith(month)) return
    pendingFocus.current = false
    activeButton.current?.focus()
  }, [tabStop, month])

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
    document.getElementById(`day-${date}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  return (
    <section className="surface p-4">
      <div className="mb-2 flex items-center justify-between">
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
      <p
        className={cn(
          'mb-2 flex items-center gap-1.5 text-xs',
          preview || calendarYears.includes(Number(month.slice(0, 4)))
            ? 'text-muted-foreground'
            : 'text-warning',
        )}
      >
        <Info size={13} className="shrink-0" />
        {preview
          ? '周一至周五工作，周末休息。节假日与调休为非官方示例。'
          : calendarYears.includes(Number(month.slice(0, 4)))
            ? `${month.slice(0, 4)} 年节假日及调休来自国务院办公厅放假安排通知。`
            : `${month.slice(0, 4)} 年暂无已核验的官方节假日及调休数据，仅按星期展示。`}
      </p>
      <div className="grid grid-cols-7 gap-1 text-center text-xs leading-7 text-muted-foreground">
        {WEEKDAYS.map(day => (
          <span key={day}>{day}</span>
        ))}
      </div>
      <motion.div
        key={month}
        className="grid grid-cols-7 gap-1 tabular-nums"
        initial={reduced || !direction ? false : { opacity: 0, x: direction * 12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
      >
        {dates.map(date => {
          if (!isDate(date)) return <span key={date} />
          const override = plan.overrides[date]
          const kind = override?.kind ?? dayType(date, plan.calendar)
          const mark = MARK[kind] || (override && '改')
          const current = date === today
          const selected = date === view.selected
          const label = `${dateLabel(date)} ${override ? '单日' : ''}${DAY_LABEL[kind]}`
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
                    'relative flex h-9 items-center justify-center rounded-lg transition-colors duration-150',
                    selected ? 'bg-primary font-semibold text-primary-foreground' : DAY_STYLE[kind],
                    current &&
                      !selected &&
                      'font-semibold text-primary-text ring-1 ring-primary ring-inset',
                    !date.startsWith(month) && !selected && !current && 'opacity-45',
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
                  {Number(date.slice(8))}
                  {mark && (
                    <span className="absolute top-1 right-1.5 text-[10px] font-medium">{mark}</span>
                  )}
                </button>
              </PopoverTrigger>
              {selected && (
                <DayEditor
                  date={date}
                  plan={plan}
                  onChange={onChange}
                  editing={editing}
                  preview={preview}
                />
              )}
            </Popover>
          )
        })}
      </motion.div>
      {invalid && open !== invalid && (
        <button
          type="button"
          className="mt-2 text-xs text-destructive underline underline-offset-2"
          onClick={() => openDay(invalid, invalid.slice(0, 7))}
        >
          {invalid} 的时间未保存，继续编辑
        </button>
      )}
    </section>
  )
}
