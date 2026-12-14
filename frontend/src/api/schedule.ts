import type { Api } from './client.ts'
import type { SaveChanges, ScheduleWarehouse, ScheduleWeek } from './types.ts'

/** The warehouses the signed-in manager may schedule. */
export const listScheduleWarehouses = (api: Api) => api.get<ScheduleWarehouse[]>('/schedule/warehouses')

/** One Monday-to-Sunday week at a warehouse. */
export const getScheduleWeek = (api: Api, warehouseId: number, week: string) =>
  api.get<ScheduleWeek>(`/schedule/warehouses/${warehouseId}`, { week })

/** Saves a week's changes, all or nothing, and returns the week as it now is. */
export const saveScheduleWeek = (api: Api, warehouseId: number, week: string, changes: SaveChanges) =>
  api.put<ScheduleWeek>(`/schedule/warehouses/${warehouseId}`, changes, { week })
