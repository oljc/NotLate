import type { LucideIcon } from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { enter } from '@/lib/motion'

export function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon
  title: string
  description: string
}) {
  const reduced = useReducedMotion()
  return (
    <motion.div {...enter(reduced)} className="flex flex-col items-center px-4 py-14 text-center">
      <div aria-hidden className="relative mb-4 grid size-16 place-items-center text-primary-text">
        <svg aria-hidden="true" className="absolute inset-0" viewBox="0 0 64 64" fill="none">
          <circle cx="32" cy="32" r="29" fill="currentColor" opacity=".05" />
          <path
            d="M40 6a27 27 0 1 0 18 19"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            opacity=".32"
          />
          <circle cx="52" cy="14" r="4" fill="currentColor" />
        </svg>
        <Icon size={23} strokeWidth={1.7} />
      </div>
      <h2 className="text-sm font-semibold">{title}</h2>
      <p className="mt-1.5 max-w-xs text-muted-foreground">{description}</p>
    </motion.div>
  )
}
