import { createContext, useContext } from 'react'
import type { Alerts } from '../api/alerts.ts'

export type AlertsState = {
  /** How many need attention on each page, as last read. */
  alerts: Alerts
  /** Reads them again, for after a save that may have changed them. A failure is ignored: the old state stays. */
  refresh: () => Promise<void>
}

export const AlertsContext = createContext<AlertsState>({ alerts: {}, refresh: async () => {} })

export const useAlerts = () => useContext(AlertsContext)
