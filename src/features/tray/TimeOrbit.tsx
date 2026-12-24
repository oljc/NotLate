import { Check, CircleAlert, CircleHelp, Pause, Zap } from 'lucide-react'
import { motion } from 'motion/react'
import { cn } from '@/lib/utils'

const orbitStyles = {
  waiting: { icon: Zap, color: 'text-primary-text' },
  running: { icon: Zap, color: 'text-primary-text' },
  success: { icon: Check, color: 'text-success' },
  error: { icon: CircleAlert, color: 'text-destructive' },
  unknown: { icon: CircleHelp, color: 'text-muted-foreground' },
  paused: { icon: Pause, color: 'text-muted-foreground' },
}

interface OrbitProps {
  state: keyof typeof orbitStyles
  now: number
  plan: { previous: number; next: number } | null
  animate: boolean
}

export function orbitProgress(now: number, plan: OrbitProps['plan']) {
  if (!plan || !(plan.next > plan.previous)) return null
  const ratio = (now - plan.previous) / (plan.next - plan.previous)
  return Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : null
}

export function TimeOrbit({ state, now, plan, animate }: OrbitProps) {
  const { icon: Icon, color } = orbitStyles[state]
  const running = state === 'running'
  const progress = orbitProgress(now, plan)
  const length = 2 * Math.PI * 17
  const arc = running ? 0.28 : progress

  return (
    <div
      className={cn('relative grid size-10 shrink-0 place-items-center', color)}
      role="progressbar"
      aria-label="计划进度"
      aria-valuenow={running || progress === null ? undefined : Math.round(progress * 100)}
      aria-valuetext={progress === null && !running ? '暂无进度' : undefined}
    >
      <svg
        aria-hidden
        viewBox="0 0 40 40"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        className={cn(
          'absolute inset-0 size-full',
          running && animate && 'motion-safe:animate-spin',
        )}
      >
        <circle cx="20" cy="20" r="17" className="opacity-15" />
        {arc !== null && arc > 0 && (
          <motion.circle
            cx="20"
            cy="20"
            r="17"
            transform="rotate(-90 20 20)"
            strokeLinecap="round"
            strokeDasharray={length}
            initial={false}
            animate={{ strokeDashoffset: length * (1 - arc) }}
            transition={{ duration: animate && !running ? 0.35 : 0 }}
          />
        )}
      </svg>
      <Icon aria-hidden size={16} strokeWidth={2.3} />
    </div>
  )
}
