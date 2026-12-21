import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

type Mode = 'system' | 'light' | 'dark'
const Ctx = createContext<{ mode: Mode; setMode: (m: Mode) => void } | null>(null)
const KEY = 'admin-theme' // a display preference only, not personal data

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem(KEY) as Mode | null) ?? 'system')
  useEffect(() => {
    const root = document.documentElement
    if (mode === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', mode)
    localStorage.setItem(KEY, mode)
  }, [mode])
  return <Ctx.Provider value={{ mode, setMode }}>{children}</Ctx.Provider>
}

export function useTheme() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useTheme must be inside ThemeProvider')
  return c
}
