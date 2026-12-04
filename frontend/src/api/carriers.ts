import type { Api } from './client.ts'
import type { Carrier, CarrierChanges } from './types.ts'

export const listCarriers = (api: Api) => api.fetchAll<Carrier>('/carriers')
export const updateCarrier = (api: Api, id: number, changes: CarrierChanges) => api.patch<Carrier>(`/carriers/${id}`, changes)
