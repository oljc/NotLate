import { invoke } from '@tauri-apps/api/core'
import type { ExecutionRecord } from '@/features/records/model'
import type { Override, Plan, TimeRule, Times, Triggers } from '@/features/schedule/model'
import type { Preferences } from '@/features/settings/model'

export type Theme = 'system' | 'light' | 'dark'
export type Page = 'schedule' | 'records' | 'settings'

export function isPage(value: unknown): value is Page {
  return value === 'schedule' || value === 'records' || value === 'settings'
}

export interface NextRun {
  date: string
  time: string
  shift: 'arrival' | 'departure'
  label: string
}

export interface DesktopSnapshot {
  page: Page
  version: string
  theme: Theme
  storageWarning: boolean
  configWarning: boolean
  recordsWarning: boolean
  enabled: boolean
  next: NextRun | null
  dayKind: 'work' | 'rest' | 'holiday' | 'makeup' | 'custom'
  calendarCovered: boolean
}

export interface AppSnapshot extends DesktopSnapshot {
  plan: Plan
  preferences: Preferences
  records: ExecutionRecord[]
  calendarYears: number[]
}

function isTheme(value: unknown): value is Theme {
  return value === 'system' || value === 'light' || value === 'dark'
}

function parseNext(value: unknown): NextRun | null {
  if (value === null) return null
  if (
    typeof value !== 'object' ||
    value === null ||
    !('date' in value) ||
    typeof value.date !== 'string' ||
    !('time' in value) ||
    typeof value.time !== 'string' ||
    !('shift' in value) ||
    (value.shift !== 'arrival' && value.shift !== 'departure') ||
    !('label' in value) ||
    typeof value.label !== 'string'
  ) {
    throw new Error('无效的下次计划')
  }
  return {
    date: value.date,
    time: value.time,
    shift: value.shift,
    label: value.label,
  }
}

export function parseSnapshot(input: unknown): DesktopSnapshot {
  if (
    typeof input !== 'object' ||
    input === null ||
    !('page' in input) ||
    !isPage(input.page) ||
    !('theme' in input) ||
    !isTheme(input.theme) ||
    !('version' in input) ||
    typeof input.version !== 'string' ||
    input.version.length === 0 ||
    !('storageWarning' in input) ||
    typeof input.storageWarning !== 'boolean' ||
    !('configWarning' in input) ||
    typeof input.configWarning !== 'boolean' ||
    !('recordsWarning' in input) ||
    typeof input.recordsWarning !== 'boolean' ||
    !('enabled' in input) ||
    typeof input.enabled !== 'boolean' ||
    !('next' in input) ||
    !('dayKind' in input) ||
    (input.dayKind !== 'work' &&
      input.dayKind !== 'rest' &&
      input.dayKind !== 'holiday' &&
      input.dayKind !== 'makeup' &&
      input.dayKind !== 'custom') ||
    !('calendarCovered' in input) ||
    typeof input.calendarCovered !== 'boolean'
  ) {
    throw new Error('无效的桌面状态')
  }
  return {
    page: input.page,
    theme: input.theme,
    version: input.version,
    storageWarning: input.storageWarning,
    configWarning: input.configWarning,
    recordsWarning: input.recordsWarning,
    enabled: input.enabled,
    next: parseNext(input.next),
    dayKind: input.dayKind,
    calendarCovered: input.calendarCovered,
  }
}

function parseTimeRule(value: unknown): TimeRule {
  if (typeof value !== 'object' || value === null || !('mode' in value)) {
    throw new Error('无效的时间规则')
  }
  if (value.mode === 'fixed') {
    if (!('start' in value) || (value.start !== null && typeof value.start !== 'string')) {
      throw new Error('无效的固定时间')
    }
    return { mode: 'fixed', start: value.start }
  }
  if (
    value.mode !== 'range' ||
    !('start' in value) ||
    typeof value.start !== 'string' ||
    !('end' in value) ||
    typeof value.end !== 'string'
  ) {
    throw new Error('无效的弹性时间')
  }
  return { mode: 'range', start: value.start, end: value.end }
}

function parseTimes(value: unknown): Times {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('arrival' in value) ||
    !('departure' in value)
  ) {
    throw new Error('无效的上下班时间')
  }
  return { arrival: parseTimeRule(value.arrival), departure: parseTimeRule(value.departure) }
}

function parseTriggers(value: unknown): Triggers {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('enabled' in value) ||
    typeof value.enabled !== 'boolean' ||
    !('timer' in value) ||
    typeof value.timer !== 'boolean' ||
    !('startup' in value) ||
    typeof value.startup !== 'boolean' ||
    !('wake' in value) ||
    typeof value.wake !== 'boolean'
  ) {
    throw new Error('无效的触发规则')
  }
  return {
    enabled: value.enabled,
    timer: value.timer,
    startup: value.startup,
    wake: value.wake,
  }
}

function parseOverride(value: unknown): Override {
  if (typeof value !== 'object' || value === null || !('kind' in value)) {
    throw new Error('无效的单日规则')
  }
  if (value.kind === 'work' || value.kind === 'rest') return { kind: value.kind }
  if (value.kind === 'custom' && 'times' in value) {
    return { kind: 'custom', times: parseTimes(value.times) }
  }
  throw new Error('无效的单日规则')
}

function parsePlan(value: unknown): Plan {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('enabled' in value) ||
    typeof value.enabled !== 'boolean' ||
    !('times' in value) ||
    !('triggers' in value) ||
    typeof value.triggers !== 'object' ||
    value.triggers === null ||
    !('arrival' in value.triggers) ||
    !('departure' in value.triggers) ||
    !('overrides' in value) ||
    typeof value.overrides !== 'object' ||
    value.overrides === null ||
    !('calendar' in value) ||
    typeof value.calendar !== 'object' ||
    value.calendar === null
  ) {
    throw new Error('无效的考勤计划')
  }
  const overrides: Record<string, Override> = {}
  for (const [date, item] of Object.entries(value.overrides)) overrides[date] = parseOverride(item)
  const calendar: Record<string, 'holiday' | 'makeup'> = {}
  for (const [date, mark] of Object.entries(value.calendar)) {
    if (mark !== 'holiday' && mark !== 'makeup') throw new Error('无效的节假日标记')
    calendar[date] = mark
  }
  return {
    enabled: value.enabled,
    times: parseTimes(value.times),
    triggers: {
      arrival: parseTriggers(value.triggers.arrival),
      departure: parseTriggers(value.triggers.departure),
    },
    overrides,
    calendar,
  }
}

function parsePreferences(value: unknown): Preferences {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('address' in value) ||
    typeof value.address !== 'string' ||
    !('account' in value) ||
    typeof value.account !== 'string' ||
    !('hasPassword' in value) ||
    typeof value.hasPassword !== 'boolean' ||
    'password' in value ||
    !('verified' in value) ||
    typeof value.verified !== 'boolean' ||
    !('autostart' in value) ||
    typeof value.autostart !== 'boolean' ||
    !('notifications' in value) ||
    typeof value.notifications !== 'boolean'
  ) {
    throw new Error('无效的偏好设置')
  }
  return {
    address: value.address,
    account: value.account,
    hasPassword: value.hasPassword,
    verified: value.verified,
    autostart: value.autostart,
    notifications: value.notifications,
  }
}

function parseRecord(value: unknown): ExecutionRecord {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('id' in value) ||
    typeof value.id !== 'string' ||
    !('date' in value) ||
    typeof value.date !== 'string' ||
    !('executedAt' in value) ||
    typeof value.executedAt !== 'string' ||
    !('shift' in value) ||
    (value.shift !== 'arrival' && value.shift !== 'departure') ||
    !('trigger' in value) ||
    (value.trigger !== 'manual' &&
      value.trigger !== 'timer' &&
      value.trigger !== 'startup' &&
      value.trigger !== 'wake') ||
    !('result' in value) ||
    (value.result !== 'running' &&
      value.result !== 'success' &&
      value.result !== 'skipped' &&
      value.result !== 'failed' &&
      value.result !== 'missed' &&
      value.result !== 'unknown') ||
    !('reason' in value) ||
    (value.reason !== null && typeof value.reason !== 'string')
  ) {
    throw new Error('无效的执行记录')
  }
  return {
    id: value.id,
    date: value.date,
    executedAt: value.executedAt,
    shift: value.shift,
    trigger: value.trigger,
    result: value.result,
    reason: value.reason,
  }
}

export function parseAppSnapshot(input: unknown): AppSnapshot {
  const desktop = parseSnapshot(input)
  if (
    typeof input !== 'object' ||
    input === null ||
    !('plan' in input) ||
    !('preferences' in input) ||
    !('records' in input) ||
    !Array.isArray(input.records) ||
    !('calendarYears' in input) ||
    !Array.isArray(input.calendarYears) ||
    !input.calendarYears.every(year => typeof year === 'number')
  ) {
    throw new Error('无效的应用状态')
  }
  return {
    ...desktop,
    plan: parsePlan(input.plan),
    preferences: parsePreferences(input.preferences),
    records: input.records.map(parseRecord),
    calendarYears: input.calendarYears,
  }
}

export function desktopSnapshot(): Promise<DesktopSnapshot> {
  return invoke<unknown>('desktop_snapshot').then(parseSnapshot)
}

export function appSnapshot(): Promise<AppSnapshot> {
  return invoke<unknown>('app_snapshot').then(parseAppSnapshot)
}

export function setTheme(theme: Theme): Promise<DesktopSnapshot> {
  return invoke<unknown>('set_theme', { theme }).then(parseSnapshot)
}

export function savePlan(plan: Plan): Promise<AppSnapshot> {
  return invoke<unknown>('save_plan', {
    plan: {
      enabled: plan.enabled,
      times: plan.times,
      triggers: plan.triggers,
      overrides: plan.overrides,
    },
  }).then(parseAppSnapshot)
}

export type ServicePage = 'casLogin' | 'portal' | 'unknown'
export type ServiceCode =
  | 'PAGE_OBSERVED'
  | 'PAGE_UNAVAILABLE'
  | 'TRANSPORT_UNCONFIRMED'
  | 'AUTH_OK'
  | 'AUTH_FAILED'
  | 'AUTH_NEEDS_MANUAL'

export interface ServiceOutcome {
  verified: boolean
  submitted: boolean
  webviewCreated: boolean
  code: ServiceCode
  message: string
  page: ServicePage | null
}

function isServiceCode(value: unknown): value is ServiceCode {
  return (
    value === 'PAGE_OBSERVED' ||
    value === 'PAGE_UNAVAILABLE' ||
    value === 'TRANSPORT_UNCONFIRMED' ||
    value === 'AUTH_OK' ||
    value === 'AUTH_FAILED' ||
    value === 'AUTH_NEEDS_MANUAL'
  )
}

function isServicePage(value: unknown): value is ServicePage | null {
  return value === null || value === 'casLogin' || value === 'portal' || value === 'unknown'
}

function parseOutcome(input: unknown): ServiceOutcome {
  if (
    typeof input !== 'object' ||
    input === null ||
    !('verified' in input) ||
    typeof input.verified !== 'boolean' ||
    !('submitted' in input) ||
    input.submitted !== false ||
    !('webviewCreated' in input) ||
    typeof input.webviewCreated !== 'boolean' ||
    !('code' in input) ||
    !isServiceCode(input.code) ||
    !('message' in input) ||
    typeof input.message !== 'string' ||
    input.message.length === 0 ||
    input.message.length > 160 ||
    !('page' in input) ||
    !isServicePage(input.page)
  ) {
    throw new Error('无效的企业服务结果')
  }
  return {
    verified: input.verified,
    submitted: false,
    webviewCreated: input.webviewCreated,
    code: input.code,
    message: input.message,
    page: input.page,
  }
}

export function verifyLogin(): Promise<ServiceOutcome> {
  return invoke<unknown>('verify_login').then(parseOutcome)
}

export function refreshAttendance(): Promise<ServiceOutcome> {
  return invoke<unknown>('refresh_attendance').then(parseOutcome)
}

export function attemptAttendance(shift: 'arrival' | 'departure'): Promise<ServiceOutcome> {
  return invoke<unknown>('attempt_attendance', { shift }).then(parseOutcome)
}

export function savePreferences(preferences: Preferences, password?: string): Promise<AppSnapshot> {
  return invoke<unknown>('save_preferences', {
    preferences: {
      address: preferences.address,
      account: preferences.account,
      autostart: preferences.autostart,
      notifications: preferences.notifications,
      ...(password === undefined ? {} : { password }),
    },
  }).then(parseAppSnapshot)
}

export function clearRecords(): Promise<AppSnapshot> {
  return invoke<unknown>('clear_records').then(parseAppSnapshot)
}

export function resetSettings(): Promise<AppSnapshot> {
  return invoke<unknown>('reset_settings').then(parseAppSnapshot)
}

export function openPage(page: Page): Promise<void> {
  return invoke('open_page', { page })
}

export function openDestination(target: 'repository' | 'releases' | 'logs'): Promise<void> {
  return invoke('open_destination', { target })
}

export function closeMain(): Promise<void> {
  return invoke('close_main')
}

export function previewTrayStatus(
  status: 'normal' | 'paused' | 'running' | 'error',
): Promise<void> {
  return invoke('preview_tray_status', { status })
}

export function hidePanel(): Promise<void> {
  return invoke('hide_panel')
}

export function quitApp(): Promise<void> {
  return invoke('quit_app')
}
