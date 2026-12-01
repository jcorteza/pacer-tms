import type { Api } from './client.ts'
import type { Reportee } from './types.ts'

/** The signed-in manager's direct reports. */
export const listTeam = (api: Api) => api.fetchAll<Reportee>('/team')
