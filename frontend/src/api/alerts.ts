import type { Api } from './client.ts'

/** How many records need attention on each page the user may open; a page they may not open is left out. */
export type Alerts = { financials?: number; shipments?: number; orders?: number }

export const getAlerts = (api: Api) => api.get<Alerts>('/alerts')
