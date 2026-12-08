import type { Api } from './client.ts'
import type { ShippingAddress } from './types.ts'

export const listShippingAddresses = (api: Api) => api.fetchAll<ShippingAddress>('/shipping-addresses')
export const createShippingAddress = (api: Api, address: Omit<ShippingAddress, 'id'>) =>
  api.post<ShippingAddress>('/shipping-addresses', address)
