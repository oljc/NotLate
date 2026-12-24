import { invoke } from '@tauri-apps/api/core'

export type Theme = 'system' | 'light' | 'dark'

export interface DesktopSnapshot {
  version: string
  theme: Theme
  storageWarning: boolean
}

function parseSnapshot(input: unknown): DesktopSnapshot {
  if (
    typeof input !== 'object' ||
    input === null ||
    !('theme' in input) ||
    (input.theme !== 'system' && input.theme !== 'light' && input.theme !== 'dark') ||
    !('version' in input) ||
    typeof input.version !== 'string' ||
    input.version.length === 0 ||
    !('storageWarning' in input) ||
    typeof input.storageWarning !== 'boolean'
  ) {
    throw new Error('无效的桌面状态')
  }
  return { theme: input.theme, version: input.version, storageWarning: input.storageWarning }
}

export function desktopSnapshot(): Promise<DesktopSnapshot> {
  return invoke<unknown>('desktop_snapshot').then(parseSnapshot)
}

export function setTheme(theme: Theme): Promise<DesktopSnapshot> {
  return invoke<unknown>('set_theme', { theme }).then(parseSnapshot)
}

export function openSettings(): Promise<void> {
  return invoke('open_settings')
}

export function hidePanel(): Promise<void> {
  return invoke('hide_panel')
}

export function quitApp(): Promise<void> {
  return invoke('quit_app')
}
