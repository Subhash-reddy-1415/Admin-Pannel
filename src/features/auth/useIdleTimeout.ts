import { useEffect, useRef, useState } from 'react'

const WARN_MS = 13 * 60_000 // warning at 13 minutes idle
const IDLE_MS = 15 * 60_000 // sign out at 15 minutes idle
const MAX_SESSION_MS = 8 * 60 * 60_000 // hard limit: 8 hours
const EVENTS = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'] as const

export function useIdleTimeout(signedInAt: number | null, onExpire: () => void) {
  const last = useRef(Date.now())
  const [warning, setWarning] = useState(false)
  const warningRef = useRef(false)
  warningRef.current = warning

  useEffect(() => {
    if (signedInAt === null) return
    last.current = Date.now()
    const bump = () => { if (!warningRef.current) last.current = Date.now() } // once warned, only "Stay signed in" resets
    EVENTS.forEach((e) => window.addEventListener(e, bump, { passive: true }))
    const tick = setInterval(() => {
      const idle = Date.now() - last.current
      if (idle >= IDLE_MS || Date.now() - signedInAt >= MAX_SESSION_MS) { setWarning(false); onExpire() }
      else setWarning(idle >= WARN_MS)
    }, 1000)
    return () => { EVENTS.forEach((e) => window.removeEventListener(e, bump)); clearInterval(tick) }
  }, [signedInAt, onExpire])

  return { warning, stay: () => { last.current = Date.now(); setWarning(false) } }
}
