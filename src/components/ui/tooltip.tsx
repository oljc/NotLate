import * as Tooltip from '@radix-ui/react-tooltip'
import type { ReactElement, ReactNode } from 'react'

export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <Tooltip.Provider delayDuration={400} skipDelayDuration={300} disableHoverableContent>
      {children}
    </Tooltip.Provider>
  )
}

export function Tip({ label, children }: { label: string; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          data-slot="tooltip-content"
          sideOffset={6}
          collisionPadding={8}
          collisionBoundary={document.documentElement}
          className="floating-layer z-[60] origin-(--radix-tooltip-content-transform-origin) rounded-md px-2.5 py-1.5 text-xs"
        >
          {label}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
