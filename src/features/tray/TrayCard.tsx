import {
  Check,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  Clock3,
  LoaderCircle,
  TriangleAlert,
} from 'lucide-react'
import { motion } from 'motion/react'
import { cn } from '@/lib/utils'

const states = {
  unset: { text: '未设置', icon: CircleDashed, color: 'text-muted-foreground' },
  early: { text: '未到时间', icon: Clock3, color: 'text-muted-foreground' },
  pending: { text: '待打卡', icon: CircleDashed, color: 'text-muted-foreground' },
  missed: { text: '已错过', icon: CircleHelp, color: 'text-muted-foreground' },
  loading: { text: '待同步', icon: CircleDashed, color: 'text-muted-foreground' },
  running: { text: '执行中', icon: LoaderCircle, color: 'text-primary-text' },
  verifying: { text: '核验中', icon: LoaderCircle, color: 'text-primary-text' },
  success: { text: '打卡成功', icon: CircleCheck, color: 'text-success' },
  completed: { text: '已完成', icon: CircleCheck, color: 'text-success' },
  failed: { text: '网络异常', icon: TriangleAlert, color: 'text-destructive' },
  unknown: { text: '结果待核验', icon: CircleHelp, color: 'text-muted-foreground' },
}

export type CardStatus = keyof typeof states

interface CardProps {
  name: string
  status: CardStatus
  time?: string | undefined
  selected: boolean
  disabled: boolean
  animate: boolean
  onSelect: () => void
}

export function TrayCard({ name, status, time, selected, disabled, animate, onSelect }: CardProps) {
  const { text, icon: Icon, color } = states[status]
  const interactive = animate && !disabled
  const success = status === 'success' || status === 'completed'
  const range = !!time?.includes('–')

  return (
    <motion.button
      type="button"
      disabled={disabled}
      aria-label={[name, time, text].filter(Boolean).join(' ')}
      aria-pressed={selected}
      onClick={onSelect}
      whileHover={interactive ? { y: -2 } : {}}
      whileTap={interactive ? { scale: 0.97 } : {}}
      transition={{ type: 'spring', duration: 0.22, bounce: 0.12 }}
      className={cn(
        'surface flex min-h-[92px] flex-col items-start justify-between px-3 py-2.5 text-left',
        selected
          ? 'bg-primary-text/10 enabled:hover:bg-primary-text/15'
          : 'enabled:hover:bg-control',
      )}
    >
      <span
        className={cn(
          'flex w-full items-center justify-between font-medium leading-5',
          selected && 'text-primary-text',
        )}
      >
        {name}
        {selected && (
          <motion.span
            initial={interactive ? { scale: 0.7, opacity: 0 } : false}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.16 }}
            className="grid size-4 place-items-center rounded-full bg-primary text-primary-foreground"
          >
            <Check aria-hidden size={11} strokeWidth={3} />
          </motion.span>
        )}
      </span>
      {status === 'loading' ? (
        <span aria-hidden className="h-6 w-20 rounded-md bg-foreground/8" />
      ) : (
        <span
          aria-hidden={!time}
          className={cn(
            'font-semibold tracking-tight tabular-nums',
            range ? 'text-[18px] leading-8' : 'text-[28px] leading-8',
            !time && 'text-muted-foreground/70',
          )}
        >
          {time ?? (status === 'unset' ? '未设置' : '--:--')}
        </span>
      )}
      <motion.span
        key={status}
        initial={animate ? { opacity: 0, y: 2 } : false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: success ? 0.4 : 0.16 }}
        className={cn('flex items-center gap-1 text-xs leading-4', color)}
      >
        <Icon
          aria-hidden
          size={13}
          className={cn(animate && Icon === LoaderCircle && 'motion-safe:animate-spin')}
        />
        {text}
      </motion.span>
    </motion.button>
  )
}
