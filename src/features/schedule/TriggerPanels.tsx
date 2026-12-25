import { AlarmClock, Check, MonitorUp, Moon, SlidersHorizontal, Sun, Sunrise } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { Switch } from '@/components/ui/switch'
import { HelpTip, Tip } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { type Plan, SHIFTS, type Shift } from './model'

const TASKS = {
  arrival: ['上班打卡', Sunrise],
  departure: ['下班打卡', Moon],
} as const

const OPTIONS = [
  ['timer', '定时触发', AlarmClock, '到达计划时间时检查并执行。'],
  ['startup', '启动检查', MonitorUp, '应用启动时检查是否满足考勤执行条件。'],
  ['wake', '唤醒检查', Sun, '电脑从睡眠恢复时检查是否满足考勤执行条件。'],
] as const

export function TriggerPanels({
  plan,
  onChange,
  disabled,
}: {
  plan: Plan
  onChange: (plan: Plan) => void
  disabled: boolean
}) {
  return (
    <section className="surface flex flex-col gap-3 p-4">
      <h2 className="section-title">
        <SlidersHorizontal size={16} className="text-muted-foreground" />
        <span className="inline-flex items-center gap-1.5">
          触发规则
          <HelpTip
            label="触发规则说明"
            content={
              <div className="flex flex-col gap-1">
                <p>上班打卡与下班打卡可独立开启或关闭。</p>
                <p>每个任务可同时选择定时、启动和唤醒中的多种触发方式。</p>
                <p>关闭任务后会保留已选触发方式，重新开启后恢复原配置。</p>
                <p>手动打卡不受任务开关影响。</p>
              </div>
            }
          />
        </span>
      </h2>
      <div className="flex flex-col gap-3">
        {SHIFTS.map(shift => (
          <TaskPanel
            key={shift}
            shift={shift}
            plan={plan}
            disabled={disabled}
            onChange={onChange}
          />
        ))}
      </div>
    </section>
  )
}

function TaskPanel({
  shift,
  plan,
  disabled,
  onChange,
}: {
  shift: Shift
  plan: Plan
  disabled: boolean
  onChange: (plan: Plan) => void
}) {
  const [name, Icon] = TASKS[shift]
  const column = plan.triggers[shift]
  const arrival = shift === 'arrival'
  const locked = disabled || !column.enabled

  function update(next: Partial<typeof column>) {
    onChange({
      ...plan,
      triggers: { ...plan.triggers, [shift]: { ...column, ...next } },
    })
  }

  return (
    <div className="rounded-[12px] bg-control p-3 shadow-[inset_0_0.5px_0_var(--edge-highlight)]">
      <div className="grid grid-cols-[28px_minmax(0,1fr)] items-center gap-x-2 gap-y-2">
        <span
          className={cn(
            'grid size-7 place-items-center rounded-lg',
            arrival
              ? 'bg-warning/12 text-warning'
              : 'bg-[rgb(91_106_191_/_12%)] text-[rgb(91_106_191)] dark:bg-[rgb(139_150_220_/_16%)] dark:text-[rgb(168_176_230)]',
          )}
        >
          <Icon size={16} aria-hidden />
        </span>
        <div className="flex min-w-0 items-center justify-between gap-2">
          <span className="text-[14px] leading-5 font-medium">{name}</span>
          <Switch
            aria-label={name}
            checked={column.enabled}
            disabled={disabled}
            onCheckedChange={enabled => update({ enabled })}
          />
        </div>
        <div className="col-start-2 grid grid-cols-3 gap-2">
          {OPTIONS.map(([key, label, OptionIcon, hint]) => (
            <TriggerTile
              key={key}
              label={label}
              hint={hint}
              icon={OptionIcon}
              selected={column[key]}
              disabled={locked}
              onToggle={() => update({ [key]: !column[key] })}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

function TriggerTile({
  label,
  hint,
  icon: Icon,
  selected,
  disabled,
  onToggle,
}: {
  label: string
  hint: string
  icon: typeof AlarmClock
  selected: boolean
  disabled: boolean
  onToggle: () => void
}) {
  const reduced = useReducedMotion()
  return (
    <Tip label={hint}>
      <motion.button
        type="button"
        aria-pressed={selected}
        aria-label={label}
        disabled={disabled}
        whileTap={reduced || disabled ? {} : { scale: 0.98 }}
        onClick={onToggle}
        className={cn(
          'flex h-[34px] min-w-0 items-center gap-1.5 rounded-lg px-2 text-[12px] font-medium transition-[background-color,color,opacity] duration-150',
          selected
            ? 'bg-elevated text-foreground shadow-[inset_0_0.5px_0_var(--edge-highlight)]'
            : 'bg-[var(--glass)] text-muted-foreground',
          !disabled && !selected && 'hover:bg-elevated/80',
          !disabled && selected && 'hover:bg-elevated',
          disabled && 'opacity-55',
        )}
      >
        <Icon
          size={14}
          aria-hidden
          className={cn('shrink-0', selected ? 'text-primary-text' : 'text-muted-foreground')}
        />
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        <span className="grid size-3 shrink-0 place-items-center">
          <motion.span
            initial={false}
            animate={
              selected ? { opacity: 1, scale: 1 } : { opacity: 0, scale: reduced ? 1 : 0.85 }
            }
            transition={{ duration: reduced ? 0 : 0.15 }}
            className="text-primary-text"
          >
            <Check size={12} aria-hidden />
          </motion.span>
        </span>
      </motion.button>
    </Tip>
  )
}
