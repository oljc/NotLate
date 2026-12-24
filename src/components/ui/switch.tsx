import * as SwitchPrimitive from '@radix-ui/react-switch'
import { motion } from 'motion/react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-foreground/20 p-0.5 transition-colors duration-200 disabled:opacity-45 data-[state=checked]:justify-end data-[state=checked]:bg-primary',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb asChild>
        <motion.span
          layout="position"
          transition={{ type: 'spring', duration: 0.23, bounce: 0.12 }}
          className="pointer-events-none block size-4 rounded-full bg-white shadow-sm"
        />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  )
}
