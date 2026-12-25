export type CalendarView = { month: string; selected: string | null }

export const SHIFTS = ['arrival', 'departure'] as const
export type Shift = (typeof SHIFTS)[number]
export const SHIFT_LABEL = { arrival: '上班', departure: '下班' }

export type TimeRule =
  { mode: 'fixed'; start: string | null } | { mode: 'range'; start: string; end: string }
export type Times = Record<Shift, TimeRule>
export type Triggers = { enabled: boolean; timer: boolean; startup: boolean; wake: boolean }
export type Override = { kind: 'work' | 'rest' } | { kind: 'custom'; times: Times }
export type OfficialDay = { mark: 'holiday' | 'makeup'; name: string }
export type Plan = {
  enabled: boolean
  times: Times
  triggers: Record<Shift, Triggers>
  overrides: Record<string, Override>
  readonly calendar: Readonly<Record<string, OfficialDay>>
}

export type PlanRules = {
  arrivalMin: string
  arrivalMax: string
  arrivalDefault: string
  departureMin: string
  departureDefault: string
  season: 'winter' | 'summer' | null
}

const triggers: Triggers = { enabled: true, timer: true, startup: true, wake: true }

export const defaultRules: PlanRules = {
  arrivalMin: '08:00',
  arrivalMax: '08:29',
  arrivalDefault: '08:25',
  departureMin: '17:30',
  departureDefault: '17:31',
  season: null,
}

export const defaultPlan: Plan = {
  enabled: false,
  times: {
    arrival: { mode: 'fixed', start: defaultRules.arrivalDefault },
    departure: { mode: 'fixed', start: defaultRules.departureDefault },
  },
  triggers: { arrival: { ...triggers }, departure: { ...triggers } },
  overrides: {},
  calendar: {},
}
