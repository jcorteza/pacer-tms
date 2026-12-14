import type { Api, Page, Query } from './client.ts'
import type { NewOrder, OrderChanges, OrderDetails, OrderRow } from './types.ts'

export const listOrders = (api: Api, query: Query) => api.get<Page<OrderRow>>('/orders', query)
export const listOrdersNeedingAttention = (api: Api) => api.get<OrderRow[]>('/orders/attention')
export const getOrder = (api: Api, id: number) => api.get<OrderDetails>(`/orders/${id}`)
export const createOrder = (api: Api, order: NewOrder) => api.post<OrderDetails>('/orders', order)
export const updateOrder = (api: Api, id: number, changes: OrderChanges) => api.patch<OrderDetails>(`/orders/${id}`, changes)
