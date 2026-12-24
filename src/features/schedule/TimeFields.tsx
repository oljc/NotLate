import { Sunrise, Sunset } from 'lucide-react'
import { useId } from 'react'
import { SHIFT_LABEL, SHIFTS, type TimeRule, type Times } from './model'
import { Segments } from './Segments'
import { TimePicker } from './TimePicker'
import { validateTime } from './time'

type Draft = { rule: TimeRule; error: string | null; checked: boolean }
export type Editing = {
  drafts: Record<string, Draft>
  setDraft: (key: string, draft: Draft | null) => void
}

const MODES = [
  ['fixed', '固定时间'],
  ['range', '弹性区间'],
] as const

export function TimeFields({
  times,
  onChange,
  date = '',
  editing,
  disabled,
}: {
  times: Times
  onChange: (times: Times) => void
  date?: string
  editing: Editing
  disabled: boolean
}) {
  const id = useId()

  return (
    <div className="flex flex-col gap-3">
      {SHIFTS.map(shift => {
        const label = SHIFT_LABEL[shift]
        const Icon = shift === 'arrival' ? Sunrise : Sunset
        const key = `${date}:${shift}`
        const draft = editing.drafts[key]
        const rule = draft?.rule ?? times[shift]
        const error = draft?.checked && draft.error
        const errorId = error ? `${id}-${shift}` : undefined
        const start = rule.start ?? ''

        function update(next: TimeRule, commit: boolean) {
          if (disabled) return
          const result = validateTime(shift, next)
          if (!commit || 'error' in result) {
            editing.setDraft(key, {
              rule: next,
              checked: commit,
              error: 'error' in result ? result.error : null,
            })
            return
          }
          editing.setDraft(key, null)
          const current = times[shift]
          const value = result.value
          if (value.mode === current.mode && value.start === current.start) {
            if (value.mode === 'fixed' || (current.mode === 'range' && value.end === current.end))
              return
          }
          onChange({ ...times, [shift]: value })
        }

        const picker = {
          disabled,
          errorId,
          onRevert: () => editing.setDraft(key, null),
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
                  if (mode === 'fixed') update({ mode, start }, true)
                  else
                    editing.setDraft(key, {
                      rule: { mode, start, end: '' },
                      checked: false,
                      error: '请填写结束时间',
                    })
                }}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <TimePicker
                {...picker}
                label={`${label}${rule.mode === 'range' ? '开始' : ''}时间`}
                value={start}
                onEdit={(value, commit) => update({ ...rule, start: value }, commit)}
              />
              {rule.mode === 'range' && (
                <>
                  <span className="text-muted-foreground">–</span>
                  <TimePicker
                    {...picker}
                    label={`${label}结束时间`}
                    value={rule.end}
                    onEdit={(value, commit) => update({ ...rule, end: value }, commit)}
                  />
                </>
              )}
            </div>
            {error ? (
              <p id={errorId} role="alert" className="text-xs text-destructive">
                {error}
              </p>
            ) : (
              <p className="text-[11px] text-muted-foreground tabular-nums">
                {shift === 'arrival' ? '08:00 起，须早于 08:30' : '冬季 17:30 起 · 夏季 18:00 起'}
                {shift === 'departure' && start >= '17:30' && start < '18:00' && (
                  <span className="ml-1 text-warning">仅冬季</span>
                )}
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}
