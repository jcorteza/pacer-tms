import type { Api, Page, Query } from './client.ts'
import type {
  BillableOrder,
  BillingChanges,
  BillingSettings,
  CarrierInvoiceChanges,
  FinancialCounts,
  FinancialRow,
  IncomingInvoice,
  InvoiceChanges,
  NewAdjustment,
  NewCarrierInvoice,
  NewCommunication,
  OutgoingInvoice,
} from './types.ts'

export const listFinancials = (api: Api, query: Query) => api.get<Page<FinancialRow>>('/financials', query)
export const getFinancialCounts = (api: Api, query: Query) => api.get<FinancialCounts>('/financials/counts', query)
export const listBillableOrders = (api: Api) => api.get<BillableOrder[]>('/financials/billable')

export const getInvoice = (api: Api, id: number) => api.get<OutgoingInvoice>(`/invoices/${id}`)
export const createInvoice = (api: Api, orderId: number) => api.post<OutgoingInvoice>('/invoices', { orderId })
export const updateInvoice = (api: Api, id: number, changes: InvoiceChanges) => api.patch<OutgoingInvoice>(`/invoices/${id}`, changes)
export const addAdjustment = (api: Api, id: number, adjustment: NewAdjustment) =>
  api.post<OutgoingInvoice>(`/invoices/${id}/adjustments`, adjustment)
export const removeAdjustment = (api: Api, id: number, adjustmentId: number) => api.delete(`/invoices/${id}/adjustments/${adjustmentId}`)
export const addCommunication = (api: Api, id: number, communication: NewCommunication) =>
  api.post<OutgoingInvoice>(`/invoices/${id}/communications`, communication)

export const getCarrierInvoice = (api: Api, id: number) => api.get<IncomingInvoice>(`/carrier-invoices/${id}`)
export const createCarrierInvoice = (api: Api, invoice: NewCarrierInvoice) => api.post<IncomingInvoice>('/carrier-invoices', invoice)
export const updateCarrierInvoice = (api: Api, id: number, changes: CarrierInvoiceChanges) =>
  api.patch<IncomingInvoice>(`/carrier-invoices/${id}`, changes)

export const getBillingSettings = (api: Api) => api.get<BillingSettings>('/billing-settings')
export const updateBillingSettings = (api: Api, changes: BillingChanges) => api.patch<BillingSettings>('/billing-settings', changes)
