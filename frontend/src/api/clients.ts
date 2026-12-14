import type { Api } from './client.ts'
import type { Client, ClientActivity, NewClient } from './types.ts'

export const listClients = (api: Api) => api.fetchAll<Client>('/clients')
export const createClient = (api: Api, client: NewClient) => api.post<Client>('/clients', client)
export const updateClient = (api: Api, id: string, changes: Partial<NewClient>) => api.patch<Client>(`/clients/${id}`, changes)
export const getClientActivity = (api: Api, id: string) => api.get<ClientActivity>(`/clients/${id}/activity`)
