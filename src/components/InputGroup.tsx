import type { LucideIcon } from 'lucide-react'
import type { ComponentProps, ReactNode, Ref } from 'react'
import { cn } from '@/lib/utils'

export function InputGroup({
  icon: Icon,
  trailing,
  invalid,
  className,
  ref,
  ...input
}: ComponentProps<'input'> & {
  icon?: LucideIcon
  trailing?: ReactNode
  invalid?: boolean
  ref?: Ref<HTMLInputElement>
}) {
  return (
    <span
      className={cn(
        'field-group',
        invalid && 'field-group-invalid',
        input.disabled && 'opacity-55',
        className,
      )}
    >
      {Icon && <Icon aria-hidden size={15} className="field-group-icon" />}
      <input
        ref={ref}
        className="field-group-input"
        spellCheck={false}
        autoComplete="off"
        {...input}
      />
      {trailing}
    </span>
  )
}
