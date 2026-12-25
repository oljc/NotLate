import { Clock3 } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { allowedHours, allowedMinutes, clampTime, digits, parseTime, timeParts } from './time'

const ROW = 32
const SETTLE_MS = 160

function Wheel({
  label,
  values,
  value,
  onSelect,
  onClose,
}: {
  label: string
  values: number[]
  value: number
  onSelect: (value: number) => void
  onClose: () => void
}) {
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const index = Math.max(0, values.indexOf(value))

  useLayoutEffect(() => {
    const node = list.current
    if (node && Math.round(node.scrollTop / ROW) !== index) node.scrollTop = index * ROW
  }, [index])

  function move(delta: number) {
    const next = values[Math.max(0, Math.min(values.length - 1, index + delta))]
    if (next !== undefined) onSelect(next)
  }

  return (
    <div
      ref={list}
      role="listbox"
      aria-label={label}
      aria-activedescendant={`${id}-${value}`}
      tabIndex={0}
      className="relative flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-lg [mask-image:linear-gradient(to_bottom,transparent,black_18%,black_82%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      style={{ height: ROW * 5, paddingBlock: ROW * 2 }}
      onScroll={event => {
        const next = values[Math.round(event.currentTarget.scrollTop / ROW)]
        if (next !== undefined && next !== value) onSelect(next)
      }}
      onKeyDown={event => {
        const node = event.currentTarget
        if (event.key === 'ArrowUp') move(-1)
        else if (event.key === 'ArrowDown') move(1)
        else if (event.key === 'PageUp') move(-10)
        else if (event.key === 'PageDown') move(10)
        else if (event.key === 'Home') move(-index)
        else if (event.key === 'End') move(values.length - 1 - index)
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          const sibling =
            event.key === 'ArrowLeft' ? node.previousElementSibling : node.nextElementSibling
          if (sibling instanceof HTMLElement) sibling.focus()
        } else if (event.key === 'Enter' || event.key === ' ') onClose()
        else return
        event.preventDefault()
      }}
    >
      {values.map(item => (
        <button
          type="button"
          role="option"
          tabIndex={-1}
          aria-selected={item === value}
          id={`${id}-${item}`}
          key={digits(item)}
          style={{ height: ROW }}
          className={cn(
            'block w-full snap-center rounded-md text-sm tabular-nums transition-colors',
            item === value
              ? 'font-semibold text-primary-text'
              : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
          )}
          onMouseDown={event => event.preventDefault()}
          onClick={() => {
            list.current?.focus({ preventScroll: true })
            onSelect(item)
          }}
        >
          <motion.span
            className="inline-block"
            initial={false}
            animate={{ scale: item === value && !reduced ? 1.12 : 1 }}
            transition={{ duration: 0.16 }}
          >
            {digits(item)}
          </motion.span>
        </button>
      ))}
    </div>
  )
}

type TimePickerProps = {
  label: string
  value: string
  min: string
  max: string
  disabled: boolean
  errorId: string | undefined
  onChange: (value: string) => void
}

export function TimePicker({
  label,
  value,
  min,
  max,
  disabled,
  errorId,
  onChange,
}: TimePickerProps) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const settle = useRef<number>(undefined)
  const latest = useRef(draft)
  latest.current = draft
  const shown = parseTime(open ? draft : value) ?? clampTime(value, min, max)
  const parts = timeParts(shown)
  const hours = allowedHours(min, max)
  const minutes = allowedMinutes(parts[0], min, max)

  useEffect(() => {
    if (!open) setDraft(value)
  }, [open, value])

  useEffect(() => () => window.clearTimeout(settle.current), [])

  function commit(next: string) {
    const time = clampTime(next, min, max)
    setDraft(time)
    window.clearTimeout(settle.current)
    settle.current = window.setTimeout(() => {
      if (time !== value) onChange(time)
    }, SETTLE_MS)
  }

  function flush() {
    window.clearTimeout(settle.current)
    const time = clampTime(latest.current, min, max)
    if (time !== value) onChange(time)
  }

  function choose(part: 0 | 1, number: number) {
    const next: [number, number] = [parts[0], parts[1]]
    next[part] = number
    if (part === 0) {
      const allowed = allowedMinutes(number, min, max)
      if (!allowed.includes(next[1])) next[1] = allowed[0] ?? 0
    }
    commit(`${digits(next[0])}:${digits(next[1])}`)
  }

  return (
    <Popover
      open={open}
      onOpenChange={shownOpen => {
        if (disabled) return
        if (shownOpen) setDraft(clampTime(value, min, max))
        else flush()
        setOpen(shownOpen)
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={label}
          aria-invalid={!!errorId}
          aria-describedby={errorId}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={cn(
            'field flex h-9 flex-1 items-center justify-between gap-2 pr-2 pl-2.5 text-left transition-[background-color,box-shadow] duration-150',
            'enabled:hover:bg-foreground/6 enabled:active:bg-foreground/10',
            'focus-visible:shadow-[0_0_0_2px_var(--primary-text)]',
            open && 'bg-foreground/8 shadow-[0_0_0_2px_var(--primary-text)]',
            disabled && 'opacity-60',
            errorId && 'ring-1 ring-destructive',
          )}
        >
          <span className="min-w-0 flex-1 text-sm font-medium tabular-nums">{shown}</span>
          <Clock3 size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-44 p-3" aria-label={`选择${label}`} collisionPadding={12}>
        <div className="mb-1 flex text-center text-xs text-muted-foreground" aria-hidden="true">
          <span className="flex-1">时</span>
          <span className="flex-1">分</span>
        </div>
        <div className="relative isolate flex gap-2">
          <span
            className="absolute inset-x-0 top-1/2 -z-10 flex h-8 -translate-y-1/2 items-center justify-center rounded-lg bg-primary/10 font-semibold text-primary-text"
            aria-hidden="true"
          >
            :
          </span>
          <Wheel
            label="小时"
            values={hours}
            value={parts[0]}
            onSelect={number => choose(0, number)}
            onClose={() => setOpen(false)}
          />
          <Wheel
            label="分钟"
            values={minutes}
            value={parts[1]}
            onSelect={number => choose(1, number)}
            onClose={() => setOpen(false)}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}
