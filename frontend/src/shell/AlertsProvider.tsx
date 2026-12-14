import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react'
import { type Alerts, getAlerts } from '../api/alerts.ts'
import { useAuth } from '../auth/useAuth.ts'
import { AlertsContext } from './useAlerts.ts'

/** How often the counts are read while the tab is in view; a save on the pages that have them reads them sooner. */
const REFRESH_MS = 5 * 60_000

/** Keeps how many records need attention on each page, for the nav to show. Inside the signed-in frame, so it never asks before sign-in. */
export function AlertsProvider({ children }: { children: ReactNode }) {
  const { api } = useAuth()
  const [alerts, setAlerts] = useState<Alerts>({})

  /** Reads the counts; `alive` says whether whoever asked is still there to hear. A failure leaves the dots as they were. */
  const load = useCallback(
    (alive: () => boolean) =>
      getAlerts(api).then(
        (next) => {
          if (alive()) setAlerts(next)
        },
        () => {
          // A missed refresh is not worth telling anyone about.
        },
      ),
    [api],
  )
  const refresh = useCallback(() => load(() => true), [load])

  useEffect(() => {
    let current = true
    const visible = () => document.visibilityState === 'visible'
    const ask = () => {
      if (visible()) void load(() => current)
    }
    void load(() => current)
    const timer = setInterval(ask, REFRESH_MS)
    window.addEventListener('focus', ask)
    document.addEventListener('visibilitychange', ask)
    return () => {
      current = false
      clearInterval(timer)
      window.removeEventListener('focus', ask)
      document.removeEventListener('visibilitychange', ask)
    }
  }, [load])

  const value = useMemo(() => ({ alerts, refresh }), [alerts, refresh])
  return <AlertsContext.Provider value={value}>{children}</AlertsContext.Provider>
}
