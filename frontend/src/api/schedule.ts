import type { Api } from './client.ts'
import type { ScheduleWarehouse, ScheduleWeek } from './types.ts'

/** The warehouses the signed-in manager may schedule. */
export const listScheduleWarehouses = (api: Api) => api.get<ScheduleWarehouse[]>('/schedule/warehouses')

/** One Monday-to-Sunday week at a warehouse. */
export const getScheduleWeek = (api: Api, warehouseId: number, week: string) =>
  api.get<ScheduleWeek>(`/schedule/warehouses/${warehouseId}`, { week })
