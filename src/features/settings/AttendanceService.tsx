import {
  Check,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  LoaderCircle,
  Server,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { InputGroup } from '@/components/InputGroup'
import { Button } from '@/components/ui/button'
import { revealPassword, verifyLogin } from '@/lib/ipc'
import { cn } from '@/lib/utils'
import type { Preferences } from './model'

interface ServiceProps {
  preferences: Preferences
  preview: boolean
  disabled: boolean
  onChange: (value: Preferences, password?: string) => void | Promise<void>
  onInvalidChange: (invalid: boolean) => void
}

function validAddress(address: string) {
  if (!/^https?:\/\/[^/\s\\?#][^\s\\?#]*$/i.test(address)) return false
  try {
    const url = new URL(address)
    return !(url.username || url.password || url.search || url.hash)
  } catch {
    return false
  }
}

const STATES = {
  idle: [CircleDashed, '未验证', 'text-muted-foreground'],
  checking: [LoaderCircle, '预览验证中', 'text-primary-text'],
  verified: [CircleCheck, '预览验证通过', 'text-success'],
  failed: [CircleAlert, '预览验证失败', 'text-destructive'],
} as const

export function AttendanceService({
  preferences,
  preview,
  disabled,
  onChange,
  onInvalidChange,
}: ServiceProps) {
  const reduced = useReducedMotion()
  const password = useRef<HTMLInputElement>(null)
  const pendingSave = useRef<Promise<void> | null>(null)
  const [draft, setDraft] = useState<Partial<Pick<Preferences, 'address' | 'account'>>>({})
  const [phase, setPhase] = useState<'idle' | 'checking' | 'success' | 'failed'>('idle')
  const [visible, setVisible] = useState(false)
  const [typed, setTyped] = useState(false)
  const [blocked, setBlocked] = useState('')
  const { address, account, verified, hasPassword } = preferences
  const invalid = draft.address !== undefined || draft.account !== undefined
  const canVerify =
    !disabled && !invalid && !!account && (hasPassword || typed) && phase !== 'checking'
  const settled = verified ? 'verified' : 'idle'
  const status = phase === 'idle' || phase === 'success' ? settled : phase
  const [StatusIcon, statusLabel, statusColor] = STATES[status]
  let statusText = '未验证'
  if (preview) statusText = statusLabel
  else if (phase === 'checking') statusText = '验证中'
  else if (verified) statusText = '已验证'

  function edit(field: 'account' | 'address', value: string) {
    if (disabled) return
    const valid = field === 'address' ? validAddress(value) : /^\S+$/.test(value)
    const next = { ...draft, [field]: value }
    if (valid) delete next[field]
    setDraft(next)
    onInvalidChange(next.address !== undefined || next.account !== undefined)
    setPhase('idle')
    if (valid || verified) {
      trackSave(
        onChange({
          ...preferences,
          [field]: valid ? value : preferences[field],
          verified: false,
        }),
      )
    }
  }

  function trackSave(result: void | Promise<void>) {
    if (!result) return
    const current = Promise.resolve(result).finally(() => {
      if (pendingSave.current === current) pendingSave.current = null
    })
    pendingSave.current = current
    return current
  }

  function commitPassword() {
    const value = password.current?.value ?? ''
    if (!typed) return pendingSave.current ?? undefined
    setTyped(false)
    const saved = trackSave(
      onChange({ ...preferences, hasPassword: value.length > 0, verified: false }, value),
    )
    if (password.current && !visible) password.current.value = ''
    return saved
  }

  async function toggleVisible() {
    if (disabled) return
    const input = password.current
    if (!visible && input && !input.value && hasPassword && !preview) {
      try {
        input.value = await revealPassword()
      } catch {
        setBlocked('无法读取已保存的密码。')
        return
      }
    }
    setVisible(current => !current)
    input?.focus({ preventScroll: true })
  }

  async function verify() {
    if (!canVerify) return
    const saved = commitPassword()
    if (!preview) {
      setBlocked('')
      setPhase('checking')
      try {
        await saved
        const outcome = await verifyLogin()
        setBlocked(outcome.verified ? '' : outcome.message)
      } catch {
        setBlocked('登录验证没有完成。')
      } finally {
        setPhase('idle')
      }
      return
    }
    setPhase('checking')
  }

  useEffect(() => {
    if (!preview || phase !== 'checking' || disabled) return
    const frame = requestAnimationFrame(() => {
      const passed = account.toLowerCase() !== 'fail'
      onChange({ ...preferences, verified: passed })
      if (!passed) setPhase('failed')
      else setPhase(reduced ? 'idle' : 'success')
    })
    return () => cancelAnimationFrame(frame)
  }, [preview, phase, disabled, account, preferences, onChange, reduced])

  let error = ''
  if (draft.address !== undefined) {
    error = '请输入完整的 HTTP 或 HTTPS 地址，不含账号、密码、查询参数或片段。'
  } else if (draft.account !== undefined) {
    error = preview ? '请输入不含空格的测试账号。' : '请输入不含空格的账号。'
  } else if (blocked) {
    error = blocked
  } else if (phase === 'failed') {
    error = '测试账号 fail 模拟登录失败。请更换测试账号后重新验证。'
  }

  return (
    <section className="surface p-4">
      <h2 className="section-title">
        <Server aria-hidden size={16} />
        考勤服务
      </h2>
      {preview && (
        <p className="mt-1 text-xs leading-5 text-muted-foreground" id="service-note">
          仅作本地预览，不联网。请只填测试信息，账号 fail 可模拟失败。
        </p>
      )}
      <fieldset
        disabled={disabled}
        aria-describedby={
          error ? 'service-note service-error' : preview ? 'service-note' : undefined
        }
        className="mt-3 grid grid-cols-2 gap-3 text-[13px]"
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) verify()
        }}
      >
        <label className="col-span-2 grid gap-1" htmlFor="service-address">
          网站地址
          <InputGroup
            id="service-address"
            icon={Globe}
            type="url"
            placeholder="https://example.org/"
            invalid={draft.address !== undefined}
            value={draft.address ?? address}
            onChange={event => edit('address', event.currentTarget.value)}
          />
        </label>
        <label className="grid gap-1" htmlFor="service-account">
          账号
          <InputGroup
            id="service-account"
            icon={UserRound}
            placeholder={preview ? '测试账号' : '未配置'}
            invalid={draft.account !== undefined}
            value={draft.account ?? account}
            onChange={event => edit('account', event.currentTarget.value)}
          />
        </label>
        <label className="grid gap-1" htmlFor="service-password">
          密码
          <InputGroup
            id="service-password"
            icon={KeyRound}
            ref={password}
            type={visible ? 'text' : 'password'}
            autoComplete="new-password"
            disabled={disabled}
            placeholder={hasPassword ? '••••••••' : '未配置'}
            trailing={
              <button
                type="button"
                className="icon-button size-7"
                aria-label={visible ? '隐藏密码' : '显示密码'}
                disabled={disabled}
                onMouseDown={event => event.preventDefault()}
                onClick={() => void toggleVisible()}
              >
                {visible ? <EyeOff aria-hidden size={15} /> : <Eye aria-hidden size={15} />}
              </button>
            }
            onChange={event => {
              if (disabled) return
              setTyped(true)
              setPhase('idle')
              trackSave(
                onChange({
                  ...preferences,
                  hasPassword: !!event.currentTarget.value || hasPassword,
                  verified: false,
                }),
              )
            }}
            onBlur={commitPassword}
          />
        </label>
      </fieldset>
      <div className="mt-4 flex items-center justify-between gap-3">
        <div role="status" className={cn('flex items-center gap-1.5 text-xs', statusColor)}>
          <StatusIcon
            aria-hidden
            size={15}
            className={phase === 'checking' ? 'motion-safe:animate-spin' : ''}
          />
          {statusText}
        </div>
        <Button
          className={cn(
            'min-w-28',
            phase === 'success' && 'bg-success/15 text-success enabled:hover:bg-success/20',
          )}
          disabled={!canVerify}
          aria-busy={phase === 'checking'}
          onClick={verify}
        >
          {phase === 'success' && (
            <motion.span
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: [0.85, 1.06, 1], opacity: 1 }}
              transition={{ duration: 0.42 }}
              onAnimationComplete={() =>
                setPhase(current => (current === 'success' ? 'idle' : current))
              }
              className="inline-flex items-center gap-1"
            >
              <Check aria-hidden />
              预览通过
            </motion.span>
          )}
          {phase === 'checking' && (
            <>
              <LoaderCircle aria-hidden className="motion-safe:animate-spin" />
              验证中
            </>
          )}
          {(phase === 'idle' || phase === 'failed') && (
            <>
              <ShieldCheck aria-hidden />
              {verified ? '重新验证' : '验证登录'}
            </>
          )}
        </Button>
      </div>
      {error && (
        <motion.p
          id="service-error"
          role="alert"
          initial={reduced ? false : { opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="mt-2 text-xs leading-5 text-destructive"
        >
          {error}
        </motion.p>
      )}
    </section>
  )
}
