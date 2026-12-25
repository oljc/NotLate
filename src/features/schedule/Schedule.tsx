import { Clock4, Info } from 'lucide-react'
import { useEffect } from 'react'
import { HelpTip } from '@/components/ui/tooltip'
import { Calendar } from './Calendar'
import { type CalendarView, defaultRules, type Plan, type PlanRules } from './model'
import { TimeFields } from './TimeFields'
import { TriggerPanels } from './TriggerPanels'

type ScheduleProps = {
  plan: Plan
  onChange: (plan: Plan) => void
  view: CalendarView
  onViewChange: (view: CalendarView) => void
  onInvalidChange: (invalid: boolean) => void
  preview: boolean
  calendarYears?: number[]
  rules?: PlanRules
}

export default function Schedule({
  plan,
  onChange,
  view,
  onViewChange,
  onInvalidChange,
  preview,
  calendarYears = [],
  rules = defaultRules,
}: ScheduleProps) {
  useEffect(() => {
    onInvalidChange(false)
  }, [onInvalidChange])

  return (
    <div className="stack">
      {preview && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Info size={14} className="shrink-0" />
          本地预览 · 时间与日历均为非官方示例，修改不写入存储，不执行考勤。
        </p>
      )}
      <section className="surface flex flex-col gap-3 p-4">
        <h2 className="section-title">
          <Clock4 size={16} className="text-muted-foreground" />
          <span className="inline-flex items-center gap-1.5">
            考勤时间
            <HelpTip
              label="考勤时间说明"
              content={
                <div className="flex flex-col gap-1">
                  <p>上班有效时间为 08:00 起，须早于 08:30。</p>
                  <p>下班有效时间：冬季 17:30 起，夏季 18:00 起，至当天结束。</p>
                  <p>
                    固定时间在计划时刻由定时触发检查；弹性区间从开始时间起检查。两种模式都不表示只能在某一分钟执行。
                  </p>
                  <p>
                    错过计划时间但仍处于当天有效窗口时，已启用的启动检查或唤醒检查会立即补触发。
                  </p>
                  <p>未到有效时间时由本地拦截，不登录企业系统，也不写入失败记录。</p>
                  <p>
                    换季日期尚未确认。当前下班可选时间按 17:30 起；17:30 至 18:00
                    仅适用于冬季。换季确认前，下班自动执行会跳过。
                  </p>
                </div>
              }
            />
          </span>
        </h2>
        <TimeFields
          times={plan.times}
          onChange={times => onChange({ ...plan, times })}
          disabled={false}
          rules={rules}
          showRuleHint={false}
        />
      </section>
      <TriggerPanels plan={plan} onChange={onChange} disabled={false} />
      <Calendar
        plan={plan}
        onChange={onChange}
        view={view}
        onViewChange={onViewChange}
        preview={preview}
        calendarYears={calendarYears}
        rules={rules}
      />
      {!preview && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          仅在真实到离岗且获授权后执行。错过窗口只提醒，不补打。
        </p>
      )}
    </div>
  )
}
