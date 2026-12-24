import { useEffect, useState } from 'react'

const MINUTE = 60_000

// 原生面板隐藏时不一定改变 WebView 的 visibilityState。
export function usePanelClock() {
  const [clock, setClock] = useState(() => ({
    now: Date.now(),
    visible: !document.hidden && document.hasFocus(),
  }))

  useEffect(() => {
    let focused = document.hasFocus()
    let timer: number | undefined
    function sync() {
      window.clearTimeout(timer)
      const visible = focused && !document.hidden
      const now = Date.now()
      setClock({ now, visible })
      if (visible) timer = window.setTimeout(sync, MINUTE - (now % MINUTE))
    }
    function onFocus() {
      focused = true
      sync()
    }
    function onBlur() {
      focused = false
      sync()
    }
    sync()
    window.addEventListener('focus', onFocus)
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', sync)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('focus', onFocus)
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])

  return clock
}
