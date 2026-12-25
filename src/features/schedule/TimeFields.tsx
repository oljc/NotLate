import { Sunrise, Sunset } from 'lucide-react'
import { useRef } from 'react'
import {
  defaultRules,
  type PlanRules,
  SHIFT_LABEL,
  SHIFTS,
  type TimeRule,
  type Times,
} from './model'
import { Segments } from './Segments'
import { TimePicker } from './TimePicker'
import { defaultStart, rangeFromFixed, shiftBounds, validateTime } from './time'

const MODES = [
  ['fixed', '固定时间'],
  ['range', '弹性区间'],
] as const

export function TimeFields({
  times,
  onChange,
  date = '',
  disabled,
  rules = defaultRules,
  showRuleHint = true,
}: {
  times: Times
  onChange: (times: Times) => void
  date?: string
  disabled: boolean
  rules?: PlanRules
  showRuleHint?: boolean
}) {
  const history = useRef<Record<string, { fixed?: TimeRule; range?: TimeRule }>>({})

  return (
    <div className={date ? 'flex flex-col gap-3' : 'two-col'}>
      {SHIFTS.map(shift => {
        const label = SHIFT_LABEL[shift]
        const Icon = shift === 'arrival' ? Sunrise : Sunset
        const key = `${date}:${shift}`
        const rule = times[shift]
        const bounds = shiftBounds(shift, rules)
        const start = rule.start ?? defaultStart(shift, rules)
        const remembered = history.current[key] ?? {}
        if (rule.mode === 'fixed') remembered.fixed = rule
        else remembered.range = rule
        history.current[key] = remembered

        function commit(next: TimeRule) {
          if (disabled) return
          const result = validateTime(shift, next, rules)
          if ('error' in result) return
          const current = times[shift]
          const value = result.value
          if (value.mode === current.mode && value.start === current.start) {
            if (value.mode === 'fixed' || (current.mode === 'range' && value.end === current.end))
              return
          }
          onChange({ ...times, [shift]: value })
        }

        return (
          <div key={shift} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-1">
              <span className="flex items-center gap-1.5 font-medium">
                <Icon size={15} className="text-muted-foreground" />
                {label}
              </span>
              <Segments
                label={`${label}时间模式`}
                options={MODES}
                value={rule.mode}
                disabled={disabled}
                onSelect={mode => {
                  if (mode === rule.mode) return
                  if (mode === 'fixed') {
                    commit(remembered.fixed ?? { mode: 'fixed', start })
                    return
                  }
                  commit(remembered.range ?? rangeFromFixed(shift, start, rules))
                }}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <TimePicker
                label={`${label}${rule.mode === 'range' ? '开始' : ''}时间`}
                value={start}
                min={bounds.min}
                max={
                  rule.mode === 'range' && rule.end
                    ? rule.end > bounds.min
                      ? addBound(rule.end, -1, bounds.min)
                      : bounds.min
                    : bounds.max
                }
                disabled={disabled}
                errorId={undefined}
                onChange={value =>
                  commit(
                    rule.mode === 'range'
                      ? { ...rule, start: value }
                      : { mode: 'fixed', start: value },
                  )
                }
              />
              {rule.mode === 'range' && (
                <>
                  <span className="text-muted-foreground">–</span>
                  <TimePicker
                    label={`${label}结束时间`}
                    value={rule.end}
                    min={addBound(start, 1, bounds.max)}
                    max={bounds.max}
                    disabled={disabled}
                    errorId={undefined}
                    onChange={value => commit({ ...rule, end: value })}
                  />
                </>
              )}
            </div>
            {(showRuleHint ||
              (shift === 'departure' &&
                rules.season === null &&
                start >= '17:30' &&
                start < '18:00')) && (
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {showRuleHint &&
                  (shift === 'arrival'
                    ? `${bounds.min} 起，须早于 08:30`
                    : rules.season === 'summer'
                      ? `${bounds.min} 起`
                      : rules.season === 'winter'
                        ? `${bounds.min} 起`
                        : '冬季 17:30 起 · 夏季 18:00 起')}
                {shift === 'departure' &&
                  rules.season === null &&
                  start >= '17:30' &&
                  start < '18:00' && (
                    <span className={showRuleHint ? 'ml-1 text-warning' : 'text-warning'}>
                      仅冬季
                    </span>
                  )}
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}

function addBound(value: string, delta: number, fallback: string): string {
  const hours = Number(value.slice(0, 2))
  const minutes = Number(value.slice(3))
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return fallback
  const total = hours * 60 + minutes + delta
  if (total < 0 || total > 23 * 60 + 59) return fallback
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}
