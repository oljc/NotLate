import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { isDate, moveMonth } from './dates'
import { digits } from './time'

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1)

function Step({
  next,
  year = false,
  disabled,
  onClick,
}: {
  next: boolean
  year?: boolean
  disabled: boolean
  onClick: () => void
}) {
  const label = `${next ? '下' : '上'}${year ? '一年' : '个月'}`
  const Icon = next ? ChevronRight : ChevronLeft
  return (
    <Tip label={label}>
      <button
        className="icon-button"
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={onClick}
      >
        <Icon size={16} />
      </button>
    </Tip>
  )
}

export function MonthPicker({
  month,
  onSelect,
  onToday,
}: {
  month: string
  onSelect: (month: string) => void
  onToday: () => void
}) {
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(month.slice(0, 4))
  const valid = /^\d{1,4}$/.test(year) && Number(year) > 0
  const previous = moveMonth(month, -1)
  const next = moveMonth(month, 1)

  function choose(value: string) {
    if (!valid) return
    setOpen(false)
    onSelect(`${year.padStart(4, '0')}-${value}`)
  }

  return (
    <div className="flex items-center gap-0.5">
      <Step next={false} disabled={!isDate(`${previous}-01`)} onClick={() => onSelect(previous)} />
      <Popover
        open={open}
        onOpenChange={shown => {
          if (shown) setYear(month.slice(0, 4))
          setOpen(shown)
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            className="flex h-8 min-w-28 items-center justify-center gap-1 rounded-lg font-medium tabular-nums transition-colors hover:bg-foreground/5"
          >
            {month.slice(0, 4)} 年 {Number(month.slice(5))} 月
            <ChevronDown size={14} className="text-muted-foreground" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-60 p-3" aria-label="快速选择年月">
          <div className="mb-2 flex items-center justify-between">
            <Step
              next={false}
              year
              disabled={!valid || Number(year) <= 1}
              onClick={() => setYear(String(Number(year) - 1))}
            />
            <input
              aria-label="年份"
              aria-invalid={!valid}
              className="field w-24 text-center"
              maxLength={4}
              value={year}
              inputMode="numeric"
              onFocus={event => event.target.select()}
              onChange={event => setYear(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') choose(month.slice(5))
              }}
            />
            <Step
              next
              year
              disabled={!valid || Number(year) >= 9999}
              onClick={() => setYear(String(Number(year) + 1))}
            />
          </div>
          {!valid && (
            <p role="alert" className="mb-2 text-center text-xs text-destructive">
              请输入 1–9999 年
            </p>
          )}
          <div className="grid grid-cols-4 gap-1">
            {MONTHS.map(number => {
              const selected = `${year.padStart(4, '0')}-${digits(number)}` === month
              return (
                <button
                  type="button"
                  key={number}
                  disabled={!valid}
                  aria-pressed={selected}
                  className={cn(
                    'h-8 rounded-lg tabular-nums transition-colors disabled:opacity-40',
                    selected
                      ? 'bg-primary text-primary-foreground'
                      : 'enabled:hover:bg-foreground/5',
                  )}
                  onClick={() => choose(digits(number))}
                >
                  {number} 月
                </button>
              )
            })}
          </div>
        </PopoverContent>
      </Popover>
      <Step next disabled={!isDate(`${next}-01`)} onClick={() => onSelect(next)} />
      <Button
        variant="ghost"
        onClick={onToday}
        className="ml-1 bg-control px-2.5 text-xs text-foreground"
      >
        今天
      </Button>
    </div>
  )
}
