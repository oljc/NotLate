import { RotateCcw } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { PopoverContent } from '@/components/ui/popover'
import { Tip } from '@/components/ui/tooltip'
import { DAY_LABEL, dateLabel, dayType } from './dates'
import { type Override, type Plan, SHIFTS } from './model'
import { Segments } from './Segments'
import { type Editing, TimeFields } from './TimeFields'

const OPTIONS = [
  ['work', '工作日'],
  ['rest', '休息日'],
  ['custom', '自定义'],
] as const

export function DayEditor({
  date,
  plan,
  onChange,
  editing,
  preview,
}: {
  date: string
  plan: Plan
  onChange: (plan: Plan) => void
  editing: Editing
  preview: boolean
}) {
  const reduced = useReducedMotion()
  const override = plan.overrides[date]
  const base = dayType(date, plan.calendar)
  const title = dateLabel(date)

  function setOverride(value: Override | null) {
    const overrides = { ...plan.overrides }
    if (value) overrides[date] = value
    else delete overrides[date]
    if (value?.kind !== 'custom') {
      for (const shift of SHIFTS) editing.setDraft(`${date}:${shift}`, null)
    }
    onChange({ ...plan, overrides })
  }

  return (
    <PopoverContent
      side="bottom"
      align="center"
      aria-label={title}
      className="flex flex-col gap-2 p-3"
      onOpenAutoFocus={event => {
        event.preventDefault()
        if (event.currentTarget instanceof HTMLElement)
          event.currentTarget.focus({ preventScroll: true })
      }}
    >
      <div className="flex items-center justify-between">
        <div className="flex flex-col gap-1">
          <h3 className="text-sm font-semibold tabular-nums">{title}</h3>
          <p className="text-xs text-muted-foreground">
            默认：{DAY_LABEL[base]} · {preview ? '非官方示例' : '按星期与已核验节假日'}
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
        value={override?.kind ?? null}
        disabled={false}
        onSelect={kind => setOverride(kind === 'custom' ? { kind, times: plan.times } : { kind })}
      />
      {override?.kind === 'custom' && (
        <motion.div
          initial={reduced ? false : { opacity: 0, y: -5 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <TimeFields
            times={override.times}
            date={date}
            onChange={times => setOverride({ kind: 'custom', times })}
            editing={editing}
            disabled={false}
          />
        </motion.div>
      )}
      {!preview && (
        <p className="text-xs text-muted-foreground">单日规则即时保存。官方节假日数据尚未内置。</p>
      )}
    </PopoverContent>
  )
}
