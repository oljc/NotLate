import { AlarmClock, MonitorUp, Power, SlidersHorizontal, Sun } from 'lucide-react'
import { useId } from 'react'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { type Plan, SHIFT_LABEL, SHIFTS } from './model'

const ROWS = [
  ['enabled', '独立启用', Power],
  ['timer', '定时触发', AlarmClock],
  ['startup', '启动检查', MonitorUp],
  ['wake', '唤醒检查', Sun],
] as const

export function TriggerMatrix({
  plan,
  onChange,
  disabled,
  lockAutomatic = false,
}: {
  plan: Plan
  onChange: (plan: Plan) => void
  disabled: boolean
  lockAutomatic?: boolean
}) {
  const id = useId()
  return (
    <section className="surface flex flex-col gap-2 p-4">
      <div className="flex items-center justify-between">
        <h2 className="section-title">
          <SlidersHorizontal size={16} className="text-muted-foreground" />
          触发规则
        </h2>
        <label htmlFor={id} className="flex items-center gap-2 text-xs font-medium">
          自动执行
          <Switch
            id={id}
            checked={plan.enabled}
            disabled={disabled || lockAutomatic}
            onCheckedChange={enabled => onChange({ ...plan, enabled })}
          />
        </label>
      </div>
      <table className="w-full flex-1 table-fixed text-center" aria-label="触发规则">
        <thead className="text-xs text-muted-foreground">
          <tr className="h-7">
            <th scope="col" className="w-[44%]">
              <span className="sr-only">条件</span>
            </th>
            {SHIFTS.map(shift => (
              <th key={shift} scope="col" className="font-normal">
                {SHIFT_LABEL[shift]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([key, name, Icon]) => (
            <tr
              key={key}
              className={cn('h-9', key === 'enabled' && 'border-b border-foreground/8')}
            >
              <th scope="row" className="font-normal">
                <span className="flex items-center gap-1.5">
                  <Icon size={14} className="text-muted-foreground" />
                  {name}
                </span>
              </th>
              {SHIFTS.map(shift => {
                const column = plan.triggers[shift]
                return (
                  <td key={shift}>
                    <Switch
                      className="align-middle"
                      aria-label={`${SHIFT_LABEL[shift]}${name}`}
                      checked={column[key]}
                      disabled={disabled || (key !== 'enabled' && !column.enabled)}
                      onCheckedChange={checked =>
                        onChange({
                          ...plan,
                          triggers: {
                            ...plan.triggers,
                            [shift]: { ...column, [key]: checked },
                          },
                        })
                      }
                    />
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[11px] leading-5 text-pretty text-muted-foreground">
        {plan.enabled ? '多种触发只执行一次。' : '自动执行已关闭，配置仍然保留。'}
        手动入口始终可用。
      </p>
    </section>
  )
}
