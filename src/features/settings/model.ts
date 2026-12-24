export interface Preferences {
  address: string
  account: string
  hasPassword: boolean
  verified: boolean
  autostart: boolean
  notifications: boolean
}

export const defaultPreferences: Preferences = {
  address: 'http://neis.ffcs.cn/',
  account: '',
  hasPassword: false,
  verified: false,
  autostart: false,
  notifications: true,
}
