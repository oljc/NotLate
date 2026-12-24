import { Clock4, Info, LockKeyhole } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Calendar } from './Calendar'
import type { CalendarView, Plan } from './model'
import { type Editing, TimeFields } from './TimeFields'
import { TriggerMatrix } from './TriggerMatrix'

type ScheduleProps = {
  plan: Plan
  onChange: (plan: Plan) => void
  view: CalendarView
  onViewChange: (view: CalendarView) => void
  onInvalidChange: (invalid: boolean) => void
  preview: boolean
  calendarYears?: number[]
}

export default function Schedule({
  plan,
  onChange,
  view,
  onViewChange,
  onInvalidChange,
  preview,
  calendarYears = [],
}: ScheduleProps) {
  const [drafts, setDrafts] = useState<Editing['drafts']>({})
  const invalid = Object.values(drafts).some(draft => draft.error !== null)
  useEffect(() => {
    onInvalidChange(invalid)
  }, [invalid, onInvalidChange])

  const editing: Editing = {
    drafts,
    setDraft(key, draft) {
      setDrafts(previous => {
        if (draft) return { ...previous, [key]: draft }
        if (!previous[key]) return previous
        const next = { ...previous }
        delete next[key]
        return next
      })
    },
  }
  const Notice = preview ? Info : LockKeyhole

  return (
    <div className="stack">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Notice size={14} className="shrink-0" />
        {preview
          ? '本地预览 · 时间与日历均为非官方示例，修改不写入存储，不执行考勤。'
          : '计划即时保存。自动执行须在账号验证及传输安全确认后才能开启。'}
      </p>
      <div className="two-col">
        <section className="surface flex flex-col gap-3 p-4">
          <h2 className="section-title">
            <Clock4 size={16} className="text-muted-foreground" />
            考勤时间
          </h2>
          <TimeFields
            times={plan.times}
            onChange={times => onChange({ ...plan, times })}
            editing={editing}
            disabled={false}
          />
        </section>
        <TriggerMatrix plan={plan} onChange={onChange} disabled={false} lockAutomatic={!preview} />
      </div>
      <Calendar
        plan={plan}
        onChange={onChange}
        view={view}
        onViewChange={onViewChange}
        preview={preview}
        editing={editing}
        calendarYears={calendarYears}
      />
      <p className="text-xs leading-relaxed text-muted-foreground">
        仅在真实到离岗且获授权后，才可在有效窗口内核验考勤状态。错过窗口只提醒，不补打。换季日期、下班截止时间和弹性执行规则待确认。
      </p>
    </div>
  )
}
