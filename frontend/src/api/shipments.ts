import type { Api, Page, Query } from './client.ts'
import type { PlannedShipment, RouteStop, ShipmentChanges, ShipmentCounts, ShipmentDetails, ShipmentRow, UnplannedOrder } from './types.ts'

export const listShipments = (api: Api, query: Query) => api.get<Page<ShipmentRow>>('/shipments', query)
export const getShipmentCounts = (api: Api, query: Query) => api.get<ShipmentCounts>('/shipments/counts', query)
export const listUnplannedOrders = (api: Api) => api.get<UnplannedOrder[]>('/shipments/unplanned')
export const getShipment = (api: Api, id: number) => api.get<ShipmentDetails>(`/shipments/${id}`)
export const planShipments = (api: Api, orderId: number, shipments: PlannedShipment[]) => api.post<ShipmentRow[]>('/shipments/plan', { orderId, shipments })
export const updateShipment = (api: Api, id: number, changes: ShipmentChanges) => api.patch<ShipmentDetails>(`/shipments/${id}`, changes)
export const setShipmentStops = (api: Api, id: number, stops: RouteStop[]) => api.put<ShipmentDetails>(`/shipments/${id}/stops`, { stops })
