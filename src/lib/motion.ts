import type { MotionProps } from 'motion/react'

export function enter(reduced: boolean | null, duration = 0.3): MotionProps {
  return {
    initial: reduced ? false : { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration, ease: [0.22, 1, 0.36, 1] },
  }
}
