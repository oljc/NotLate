import { Clock3 } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { digits, setPart, timeParts } from './time'

const ROW = 32

function Wheel({
  part,
  value,
  onSelect,
  onClose,
}: {
  part: 0 | 1
  value: number
  onSelect: (value: number) => void
  onClose: () => void
}) {
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const reduced = useReducedMotion()
  const count = part === 0 ? 24 : 60

  useLayoutEffect(() => {
    const node = list.current
    // 不重置滚动中的偏移量，让系统惯性和 scroll-snap 完成对齐。
    if (node && Math.round(node.scrollTop / ROW) !== value) node.scrollTop = value * ROW
  }, [value])

  return (
    <div
      ref={list}
      role="listbox"
      aria-label={part === 0 ? '小时' : '分钟'}
      aria-activedescendant={`${id}-${value}`}
      tabIndex={0}
      className="relative flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-lg [mask-image:linear-gradient(to_bottom,transparent,black_18%,black_82%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      style={{ height: ROW * 5, paddingBlock: ROW * 2 }}
      onScroll={event => {
        const index = Math.round(event.currentTarget.scrollTop / ROW)
        if (index !== value && index >= 0 && index < count) onSelect(index)
      }}
      onKeyDown={event => {
        const node = event.currentTarget
        const deltas: Record<string, number> = {
          ArrowUp: -1,
          ArrowDown: 1,
          PageUp: -10,
          PageDown: 10,
          Home: -value,
          End: count - 1 - value,
        }
        const delta = deltas[event.key]
        if (delta !== undefined) {
          onSelect(value + delta)
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          const sibling =
            event.key === 'ArrowLeft' ? node.previousElementSibling : node.nextElementSibling
          if (sibling instanceof HTMLElement) sibling.focus()
        } else if (event.key === 'Enter' || event.key === ' ') {
          onClose()
        } else return
        event.preventDefault()
      }}
    >
      {Array.from({ length: count }, (_, index) => (
        <button
          type="button"
          role="option"
          tabIndex={-1}
          aria-selected={index === value}
          id={`${id}-${index}`}
          key={digits(index)}
          style={{ height: ROW }}
          className={cn(
            'block w-full snap-center rounded-md text-sm tabular-nums transition-colors',
            index === value
              ? 'font-semibold text-primary-text'
              : 'text-muted-foreground hover:bg-foreground/5 hover:text-foreground',
          )}
          onMouseDown={event => event.preventDefault()}
          onClick={() => {
            list.current?.focus({ preventScroll: true })
            onSelect(index)
          }}
        >
          <motion.span
            className="inline-block"
            initial={false}
            animate={{ scale: index === value && !reduced ? 1.2 : 1 }}
            transition={{ type: 'spring', duration: 0.2, bounce: 0.12 }}
          >
            {digits(index)}
          </motion.span>
        </button>
      ))}
    </div>
  )
}

type TimePickerProps = {
  label: string
  value: string
  disabled: boolean
  errorId: string | undefined
  onEdit: (value: string, commit: boolean) => void
  onRevert: () => void
}

export function TimePicker({ label, value, disabled, errorId, onEdit, onRevert }: TimePickerProps) {
  const [open, setOpen] = useState(false)
  const parts = timeParts(value)
  return (
    <div
      className={cn(
        'field flex flex-1 items-center pr-0.5 pl-2.5',
        disabled && 'opacity-60',
        errorId && 'ring-1 ring-destructive',
      )}
    >
      <input
        aria-label={label}
        aria-invalid={!!errorId}
        aria-describedby={errorId}
        aria-keyshortcuts="Alt+ArrowDown"
        className="min-w-0 flex-1 text-sm font-medium outline-none placeholder:font-normal placeholder:text-muted-foreground"
        disabled={disabled}
        value={value}
        inputMode="numeric"
        autoComplete="off"
        placeholder="未设置"
        onChange={event => onEdit(event.target.value, false)}
        onBlur={event => onEdit(event.target.value, true)}
        onKeyDown={event => {
          if (event.nativeEvent.isComposing) return
          const input = event.currentTarget
          if (event.key === 'Enter') {
            onEdit(value, true)
          } else if (event.key === 'Escape') {
            onRevert()
            event.stopPropagation()
          } else if (event.altKey && event.key === 'ArrowDown') {
            setOpen(true)
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            const part = (input.selectionStart ?? 0) < 3 ? 0 : 1
            const number = parts[part] + (event.key === 'ArrowUp' ? 1 : -1)
            onEdit(setPart(value, part, number), true)
            queueMicrotask(() => input.setSelectionRange(part * 3, part * 3 + 2))
          } else return
          event.preventDefault()
        }}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <Tip label="选择时间">
          <PopoverTrigger asChild>
            <button
              type="button"
              disabled={disabled}
              className="icon-button data-[state=open]:text-primary-text"
              aria-label={`选择${label}`}
            >
              <Clock3 size={15} />
            </button>
          </PopoverTrigger>
        </Tip>
        <PopoverContent className="w-44 p-3" aria-label={`选择${label}`}>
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
            {([0, 1] as const).map(part => (
              <Wheel
                key={part}
                part={part}
                value={parts[part]}
                onSelect={number => onEdit(setPart(value, part, number), true)}
                onClose={() => setOpen(false)}
              />
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
}
