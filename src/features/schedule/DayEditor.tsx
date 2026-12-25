import { RotateCcw } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { PopoverContent } from '@/components/ui/popover'
import { Tip } from '@/components/ui/tooltip'
import {
  DAY_LABEL,
  dateLabel,
  dayType,
  effectiveTimes,
  holidayName,
  isRestDay,
  overrideMode,
} from './dates'
import {
  defaultRules,
  type Override,
  type Plan,
  type PlanRules,
  SHIFT_LABEL,
  SHIFTS,
} from './model'
import { Segments } from './Segments'
import { TimeFields } from './TimeFields'
import { ruleLabel } from './time'

const OPTIONS = [
  ['default', '默认'],
  ['rest', '休息'],
  ['custom', '自定义'],
] as const

export function DayEditor({
  date,
  plan,
  onChange,
  preview,
  rules = defaultRules,
}: {
  date: string
  plan: Plan
  onChange: (plan: Plan) => void
  preview: boolean
  rules?: PlanRules
}) {
  const reduced = useReducedMotion()
  const override = plan.overrides[date]
  const mode = overrideMode(override)
  const base = dayType(date, plan.calendar)
  const festival = holidayName(date, plan.calendar)
  const title = dateLabel(date)
  const times = effectiveTimes(date, plan)
  const rest = isRestDay(date, plan)

  function setOverride(value: Override | null) {
    const overrides = { ...plan.overrides }
    if (value) overrides[date] = value
    else delete overrides[date]
    onChange({ ...plan, overrides })
  }

  return (
    <PopoverContent
      side="bottom"
      align="center"
      aria-label={title}
      className="flex w-[244px] flex-col gap-2 p-3"
      collisionPadding={12}
      onOpenAutoFocus={event => {
        event.preventDefault()
        if (event.currentTarget instanceof HTMLElement)
          event.currentTarget.focus({ preventScroll: true })
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-0.5">
          <h3 className="text-sm font-semibold tabular-nums">{title}</h3>
          <p className="text-xs text-muted-foreground">
            {mode === 'custom' ? '自定义' : mode === 'rest' ? '休息日' : DAY_LABEL[base]}
            {festival ? ` · ${festival}` : ''}
            {preview ? ' · 示例' : ''}
          </p>
        </div>
        <Tip label="恢复默认规则">
          <button
            type="button"
            aria-label="恢复默认规则"
            className="icon-button"
            disabled={!override}
            onClick={() => setOverride(null)}
          >
            <RotateCcw size={15} />
          </button>
        </Tip>
      </div>
      <Segments
        label="单日规则"
        options={OPTIONS}
        value={mode}
        disabled={false}
        onSelect={kind => {
          if (kind === 'default') setOverride(null)
          else if (kind === 'rest') setOverride({ kind: 'rest' })
          else setOverride({ kind: 'custom', times: effectiveTimes(date, plan) })
        }}
      />
      {!rest && mode !== 'custom' && (
        <div className="flex flex-col gap-1 text-xs tabular-nums text-muted-foreground">
          {SHIFTS.map(shift => (
            <p key={shift} className="flex justify-between gap-2">
              <span>{SHIFT_LABEL[shift]}</span>
              <span className="text-foreground">{ruleLabel(times[shift])}</span>
            </p>
          ))}
        </div>
      )}
      {mode === 'custom' && (
        <motion.div
          initial={reduced ? false : { opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          transition={{ duration: 0.2 }}
          className="overflow-hidden"
        >
          <TimeFields
            times={times}
            date={date}
            onChange={next => setOverride({ kind: 'custom', times: next })}
            disabled={false}
            rules={rules}
          />
        </motion.div>
      )}
    </PopoverContent>
  )
}
