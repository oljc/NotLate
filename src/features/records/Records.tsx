import {
  AlarmClock,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleMinus,
  CircleX,
  Clock,
  ClockAlert,
  History,
  ListFilter,
  Moon,
  MousePointer2,
  Power,
  Sparkles,
  Sunrise,
} from 'lucide-react'
import { LayoutGroup, motion, useReducedMotion } from 'motion/react'
import { EmptyState } from '@/components/EmptyState'
import { glide } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { activity, dayHeading, type ExecutionRecord, type Filter, type Result } from './model'

const filters = [
  ['all', '全部', ListFilter, 'text-muted-foreground'],
  ['success', '成功', CircleCheck, 'text-success'],
  ['skipped', '跳过', CircleMinus, 'text-muted-foreground'],
  ['exception', '异常', CircleAlert, 'text-destructive'],
] as const

const triggers = {
  manual: ['手动操作', MousePointer2],
  timer: ['定时触发', Clock],
  startup: ['启动检查', Power],
  wake: ['唤醒检查', AlarmClock],
} as const

const results: Record<Result, readonly [typeof CircleCheck, string, string]> = {
  success: [CircleCheck, '成功', 'text-success'],
  skipped: [CircleMinus, '跳过', 'text-muted-foreground'],
  running: [CircleDashed, '执行中', 'text-primary-text'],
  missed: [ClockAlert, '已错过', 'text-warning'],
  failed: [CircleX, '失败', 'text-destructive'],
  unknown: [CircleHelp, '待核验', 'text-muted-foreground'],
}

function reasonClass(result: Result): string {
  if (result === 'failed') return 'text-destructive/80'
  if (result === 'missed') return 'text-warning/85'
  return 'text-muted-foreground'
}

function Row({ item }: { item: ExecutionRecord }) {
  const [Status, label, color] = results[item.result]
  const arrival = item.shift === 'arrival'
  const Shift = arrival ? Sunrise : Moon
  const [trigger, Trigger] = triggers[item.trigger]
  return (
    <div className="flex items-start gap-2.5">
      <span
        className={cn(
          'grid size-8 shrink-0 place-items-center rounded-lg',
          arrival
            ? 'bg-warning/12 text-warning'
            : 'bg-[rgb(91_106_191_/_12%)] text-[rgb(91_106_191)] dark:bg-[rgb(139_150_220_/_16%)] dark:text-[rgb(168_176_230)]',
        )}
      >
        <Shift size={18} aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] leading-[18px] font-medium">
          {arrival ? '上班打卡' : '下班打卡'}
        </p>
        <p className="mt-0.5 flex items-center gap-1 text-[12px] leading-4 text-muted-foreground">
          <Trigger size={12} aria-hidden />
          {trigger}
        </p>
        {item.reason && (
          <p className={cn('mt-0.5 text-[12px] leading-4 break-words', reasonClass(item.result))}>
            {item.reason}
          </p>
        )}
      </div>
      <div className="shrink-0 text-right">
        <time
          dateTime={item.executedAt}
          className="block text-[14px] leading-[18px] font-medium tabular-nums"
        >
          {item.executedAt.slice(11, 19)}
        </time>
        <span
          className={cn('mt-0.5 flex items-center justify-end gap-1 text-[12px] leading-4', color)}
        >
          <Status size={12} aria-hidden />
          {label}
        </span>
      </div>
    </div>
  )
}

interface RecordsProps {
  records: readonly ExecutionRecord[]
  filter: Filter
  onFilter: (filter: Filter) => void
  cleared: boolean
}

export default function Records({ records, filter, onFilter, cleared }: RecordsProps) {
  const { counts, days } = activity(records, filter)
  const reduced = useReducedMotion()
  const now = new Date()
  return (
    <LayoutGroup>
      <div className="flex min-w-0 flex-col gap-4">
        <fieldset
          aria-label="按执行结果筛选"
          className="grid h-[42px] min-w-0 grid-cols-4 gap-0 rounded-[12px] bg-control p-1"
        >
          {filters.map(([key, label, Icon, color]) => (
            <button
              type="button"
              key={key}
              aria-pressed={filter === key}
              onClick={() => onFilter(key)}
              className={cn(
                'relative isolate flex h-[34px] items-center justify-center gap-1.5 rounded-lg px-1.5 transition-colors duration-150',
                'hover:bg-foreground/5 active:bg-foreground/8',
                'focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary-text',
                filter === key ? 'font-medium text-foreground' : 'text-muted-foreground',
              )}
            >
              {filter === key && (
                <motion.span
                  layoutId="record-filter"
                  transition={reduced ? { duration: 0 } : glide}
                  className="absolute inset-0 -z-10 rounded-lg bg-elevated shadow-xs"
                />
              )}
              <Icon size={14} className={color} aria-hidden />
              <span className="text-[13px] leading-none">{label}</span>
              <span className="text-[12px] leading-none tabular-nums">{counts[key]}</span>
            </button>
          ))}
        </fieldset>
        {days.length > 0 ? (
          <div className="flex flex-col gap-4">
            {days.map(([date, items]) => {
              const heading = dayHeading(date, now)
              return (
                <motion.section
                  key={date}
                  layout={!reduced}
                  initial={false}
                  transition={{ duration: reduced ? 0 : 0.18 }}
                >
                  <h2 className="mb-2 flex items-baseline justify-between gap-3 px-0.5">
                    <span className="flex min-w-0 items-baseline gap-2">
                      <span className="text-[13px] font-medium text-foreground">
                        {heading.primary}
                      </span>
                      <span className="truncate text-[12px] text-muted-foreground">
                        {heading.secondary}
                      </span>
                    </span>
                    <span className="shrink-0 text-[12px] text-muted-foreground tabular-nums">
                      {items.length}
                    </span>
                  </h2>
                  <ul className="surface m-0 list-none rounded-[12px] p-3">
                    {items.map((item, index) => (
                      <motion.li
                        key={item.id}
                        layout={!reduced}
                        initial={false}
                        className="list-none"
                      >
                        <Row item={item} />
                        {index < items.length - 1 && (
                          <div
                            aria-hidden
                            className="mt-3 mb-3 ml-[42px] h-px bg-foreground/8 dark:bg-foreground/12"
                          />
                        )}
                      </motion.li>
                    ))}
                  </ul>
                </motion.section>
              )
            })}
          </div>
        ) : (
          <div className="flex min-h-[280px] items-center justify-center">
            <RecordEmpty filtered={records.length > 0} cleared={cleared} />
          </div>
        )}
      </div>
    </LayoutGroup>
  )
}

function RecordEmpty({ filtered, cleared }: { filtered: boolean; cleared: boolean }) {
  if (filtered)
    return (
      <EmptyState
        icon={ListFilter}
        title="没有匹配的记录"
        description="选择其他统计项查看执行记录。"
      />
    )
  if (cleared)
    return (
      <EmptyState
        icon={Sparkles}
        title="本地记录已清空"
        description="清空本地记录不会影响企业考勤记录。"
      />
    )
  return (
    <EmptyState
      icon={History}
      title="暂无执行记录"
      description="这里仅显示 NotLate 最近 30 天的执行记录。"
    />
  )
}
