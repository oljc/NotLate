import type { MotionProps, Transition } from 'motion/react'

export const glide = { type: 'spring', duration: 0.22, bounce: 0.06 } satisfies Transition

export const hoverMs = 140
export const pressMs = 100
export const stateMs = 180
export const overlayMs = 160
export const pageMs = 220

export function enter(reduced: boolean | null, duration = pageMs / 1000): MotionProps {
  return {
    initial: reduced ? false : { opacity: 0, y: 6 },
    animate: { opacity: 1, y: 0 },
    transition: { duration, ease: [0.22, 1, 0.36, 1] },
  }
}
