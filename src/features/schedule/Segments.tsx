import { motion } from 'motion/react'
import { useId } from 'react'
import { cn } from '@/lib/utils'

export function Segments<T extends string>({
  label,
  options,
  value,
  disabled,
  onSelect,
}: {
  label: string
  options: readonly (readonly [T, string])[]
  value: T | null
  disabled: boolean
  onSelect: (value: T) => void
}) {
  const group = useId()
  return (
    <fieldset
      aria-label={label}
      disabled={disabled}
      className="isolate flex rounded-lg bg-control p-0.5 disabled:opacity-60"
    >
      {options.map(([key, text]) => (
        <label
          key={key}
          className={cn(
            'relative flex h-6 flex-1 items-center justify-center rounded-md px-2 text-xs whitespace-nowrap transition-colors has-focus-visible:outline-2 has-focus-visible:outline-primary-text',
            value === key
              ? 'font-medium text-foreground'
              : 'text-muted-foreground has-enabled:hover:text-foreground',
          )}
        >
          <input
            className="sr-only"
            type="radio"
            name={group}
            disabled={disabled}
            value={key}
            checked={value === key}
            onChange={() => onSelect(key)}
          />
          {value === key && (
            <motion.span
              layoutId={group}
              className="absolute inset-0 -z-10 rounded-md bg-elevated shadow-xs"
              transition={{ type: 'spring', duration: 0.24, bounce: 0.1 }}
            />
          )}
          {text}
        </label>
      ))}
    </fieldset>
  )
}
