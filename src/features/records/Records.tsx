import {
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleMinus,
  CircleX,
  ClockAlert,
  History,
  ListFilter,
  Moon,
  Sparkles,
  Sun,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { EmptyState } from '@/components/EmptyState'
import { enter, glide } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { activity, dayLabel, type ExecutionRecord, type Filter } from './model'

const filters = [
  ['all', '全部', 'text-primary-text'],
  ['success', '成功', 'text-success'],
  ['skipped', '跳过', 'text-muted-foreground'],
  ['exception', '异常', 'text-destructive'],
] as const
const triggers = { manual: '手动操作', timer: '定时触发', startup: '应用启动', wake: '系统唤醒' }
const results = {
  success: [CircleCheck, '成功', 'text-success'],
  skipped: [CircleMinus, '跳过', 'text-muted-foreground'],
  running: [CircleDashed, '执行中', 'text-primary-text'],
  missed: [ClockAlert, '已错过', 'text-warning'],
  failed: [CircleX, '失败', 'text-destructive'],
  unknown: [CircleHelp, '待核验', 'text-muted-foreground'],
} as const

function Row({ item }: { item: ExecutionRecord }) {
  const [Status, label, color] = results[item.result]
  const arrival = item.shift === 'arrival'
  const Shift = arrival ? Sun : Moon
  return (
    <li className="grid min-h-[52px] grid-cols-[auto_1fr_auto_auto] items-center gap-x-3 rounded-lg px-2 py-2 transition-colors hover:bg-foreground/4">
      <span className="grid size-8 place-items-center rounded-lg bg-control">
        <Shift size={16} aria-hidden />
      </span>
      <div className="flex flex-wrap items-center gap-x-3">
        <span className="font-medium">{arrival ? '上班' : '下班'}</span>
        <span className="text-xs text-muted-foreground">{triggers[item.trigger]}</span>
      </div>
      <time dateTime={item.executedAt} className="tabular-nums">
        {item.executedAt.slice(11, 19)}
      </time>
      <span
        className={cn('flex w-[72px] items-center justify-end gap-1.5 text-xs font-medium', color)}
      >
        <Status size={14} aria-hidden />
        {label}
      </span>
      {item.reason && (
        <p className="col-span-3 col-start-2 pb-1 text-xs leading-5 text-muted-foreground">
          {item.reason}
        </p>
      )}
    </li>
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
    <div className="stack">
      <fieldset aria-label="按执行结果筛选" className="surface grid grid-cols-4 gap-1 p-2">
        {filters.map(([key, label, color]) => (
          <motion.button
            type="button"
            key={key}
            aria-pressed={filter === key}
            onClick={() => onFilter(key)}
            whileTap={reduced ? {} : { scale: 0.97 }}
            className="relative isolate flex flex-col items-center gap-0.5 rounded-lg py-2 transition-colors hover:bg-foreground/4"
          >
            {filter === key && (
              <motion.span
                layoutId="record-filter"
                transition={glide}
                className="absolute inset-0 -z-10 rounded-lg bg-primary/9"
              />
            )}
            <span className={cn('text-[28px] leading-9 font-semibold tabular-nums', color)}>
              {counts[key]}
            </span>
            <span className="text-xs">{label}</span>
          </motion.button>
        ))}
      </fieldset>
      {days.length > 0 ? (
        <motion.div {...enter(reduced, 0.25)} key={filter} className="stack">
          {days.map(([date, items]) => (
            <section key={date}>
              <h2 className="sticky top-0 z-10 mb-1 bg-[var(--canvas)] px-1 py-1.5 text-xs font-medium text-muted-foreground">
                {dayLabel(date, now)}
              </h2>
              <ul className="surface p-3">
                {items.map(item => (
                  <Row item={item} key={item.id} />
                ))}
              </ul>
            </section>
          ))}
        </motion.div>
      ) : (
        <RecordEmpty filtered={records.length > 0} cleared={cleared} />
      )}
    </div>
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
