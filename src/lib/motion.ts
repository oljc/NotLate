import type { MotionProps, Transition } from 'motion/react'

export const glide = { type: 'spring', duration: 0.28, bounce: 0.08 } satisfies Transition

export function enter(reduced: boolean | null, duration = 0.3): MotionProps {
  return {
    initial: reduced ? false : { opacity: 0, y: 8 },
    animate: { opacity: 1, y: 0 },
    transition: { duration, ease: [0.22, 1, 0.36, 1] },
  }
}
