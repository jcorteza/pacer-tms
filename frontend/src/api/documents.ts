import type { Api, Page, Query } from './client.ts'
import type { DocumentChanges, DocumentCounts, DocumentRow, DocumentStatus, DocumentType } from './types.ts'

export const listDocuments = (api: Api, query: Query) => api.get<Page<DocumentRow>>('/documents', query)
export const getDocumentCounts = (api: Api, query: Query) => api.get<DocumentCounts>('/documents/counts', query)
export const createDocument = (api: Api, document: DocumentChanges & { type: DocumentType; status: DocumentStatus }) =>
  api.post<DocumentRow>('/documents', document)
export const updateDocument = (api: Api, id: number, changes: DocumentChanges) => api.patch<DocumentRow>(`/documents/${id}`, changes)
