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
  type LucideIcon,
  Server,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { motion, useReducedMotion } from 'motion/react'
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { verifyLogin } from '@/lib/ipc'
import { cn } from '@/lib/utils'
import type { Preferences } from './model'

interface ServiceProps {
  preferences: Preferences
  preview: boolean
  disabled: boolean
  onChange: (value: Preferences, password?: string) => void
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

function ServiceField({
  label,
  icon: Icon,
  trailing,
  ...input
}: ComponentProps<'input'> & { label: string; icon: LucideIcon; trailing?: ReactNode }) {
  return (
    <label className={input.type === 'url' ? 'col-span-2' : undefined}>
      {label}
      <span className="relative mt-1 block">
        <Icon
          aria-hidden
          size={15}
          className="pointer-events-none absolute top-2.5 left-3 text-muted-foreground"
        />
        <input
          className={cn(
            'field pl-9 enabled:hover:bg-elevated aria-invalid:ring-1 aria-invalid:ring-destructive',
            trailing && 'pr-9',
          )}
          spellCheck={false}
          autoComplete="off"
          {...input}
        />
        {trailing}
      </span>
    </label>
  )
}

export function AttendanceService({
  preferences,
  preview,
  disabled,
  onChange,
  onInvalidChange,
}: ServiceProps) {
  const reduced = useReducedMotion()
  const password = useRef<HTMLInputElement>(null)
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
      onChange({
        ...preferences,
        [field]: valid ? value : preferences[field],
        verified: false,
      })
    }
  }

  function commitPassword() {
    const value = password.current?.value ?? ''
    if (!typed) return
    setTyped(false)
    onChange({ ...preferences, hasPassword: value.length > 0, verified: false }, value)
    if (password.current) password.current.value = ''
  }

  async function verify() {
    if (!canVerify) return
    commitPassword()
    if (!preview) {
      setBlocked('')
      setPhase('checking')
      try {
        const outcome = await verifyLogin()
        setBlocked(outcome.verified ? '' : outcome.message)
        if (outcome.verified) onChange({ ...preferences, verified: true })
      } catch {
        setBlocked('登录验证没有完成，未发送账号密码。')
      } finally {
        setPhase('idle')
      }
      return
    }
    setPhase('checking')
  }

  useEffect(() => {
    if (!preview || phase !== 'checking' || disabled) return
    // 在下一帧提交本地样例结果；修改输入或离开页面时取消，不请求网站。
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
      <p className="mt-1 text-xs leading-5 text-muted-foreground" id="service-note">
        {preview
          ? '仅作本地预览，不联网。请只填测试信息，账号 fail 可模拟失败。'
          : '地址、账号和密码即时保存在本地。验证登录会按企业页面流程认证，不会提交考勤。'}
      </p>
      <fieldset
        disabled={disabled}
        aria-describedby={error ? 'service-note service-error' : 'service-note'}
        className="mt-3 grid grid-cols-2 gap-3 text-[13px]"
        onKeyDown={event => {
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) verify()
        }}
      >
        <ServiceField
          label="网站地址"
          icon={Globe}
          type="url"
          placeholder="https://example.org/"
          aria-invalid={draft.address !== undefined}
          value={draft.address ?? address}
          onChange={event => edit('address', event.currentTarget.value)}
        />
        <ServiceField
          label="账号"
          icon={UserRound}
          placeholder={preview ? '测试账号' : '未配置'}
          aria-invalid={draft.account !== undefined}
          value={draft.account ?? account}
          onChange={event => edit('account', event.currentTarget.value)}
        />
        <ServiceField
          label="密码"
          icon={KeyRound}
          ref={password}
          type={visible ? 'text' : 'password'}
          autoComplete="new-password"
          disabled={disabled}
          placeholder={hasPassword ? '••••••••' : '未配置'}
          trailing={
            <button
              type="button"
              className="absolute top-1.5 right-1.5 icon-button"
              aria-label={visible ? '隐藏密码' : '显示密码'}
              disabled={disabled}
              onClick={() => setVisible(current => !current)}
            >
              {visible ? <EyeOff aria-hidden size={15} /> : <Eye aria-hidden size={15} />}
            </button>
          }
          onChange={event => {
            if (disabled) return
            setTyped(true)
            setPhase('idle')
            onChange({
              ...preferences,
              hasPassword: !!event.currentTarget.value || hasPassword,
              verified: false,
            })
          }}
          onBlur={commitPassword}
        />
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
