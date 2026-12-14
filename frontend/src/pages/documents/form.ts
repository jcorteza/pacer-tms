/** The document form's values and how they map to what the API takes. */
import type { Carrier, Client, DocumentChanges, DocumentRow, DocumentStatus, DocumentType } from '../../api/types.ts'
import { DOCUMENT_TYPES } from './labels.ts'

export const MAX_FILE_BYTES = 20 * 1024 * 1024
export const FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg']

export type Values = {
  type: DocumentType | ''
  status: DocumentStatus
  /** One per kind of company, so switching type and back doesn't lose a choice. */
  carrierId: string
  clientId: string
  notes: string
  file: File | null
}

export const valuesOf = (document?: DocumentRow): Values => ({
  type: document?.type ?? '',
  status: document?.status ?? 'requested',
  carrierId: document?.carrierId ? String(document.carrierId) : '',
  clientId: document?.clientId ?? '',
  notes: document?.notes ?? '',
  file: null,
})

export const ownerOf = (type: Values['type']) => (type ? DOCUMENT_TYPES[type].owner : null)

export type Errors = Partial<Record<'type' | 'company' | 'file', string>>

export function validate(values: Values): Errors {
  const errors: Errors = {}
  const owner = ownerOf(values.type)
  if (!owner) errors.type = 'Type is required.'
  else if (!(owner === 'carrier' ? values.carrierId : values.clientId)) {
    errors.company = `${owner === 'carrier' ? 'Carrier' : 'Client'} is required.`
  }
  if (values.file && !FILE_TYPES.includes(values.file.type)) errors.file = 'Choose a PDF, PNG or JPG file.'
  else if (values.file && values.file.size > MAX_FILE_BYTES) errors.file = 'The file must be 20 MB or smaller.'
  return errors
}

/** Only what differs, for a PATCH, or everything chosen for a new document. */
export function changesTo(values: Values, initial: Values): DocumentChanges & { type?: DocumentType; status?: DocumentStatus } {
  const owner = ownerOf(values.type)
  const changes: DocumentChanges = {}
  if (values.type !== initial.type) changes.type = values.type as DocumentType
  if (values.status !== initial.status) changes.status = values.status
  if (owner === 'carrier' && values.carrierId !== initial.carrierId) changes.carrierId = Number(values.carrierId)
  if (owner === 'client' && values.clientId !== initial.clientId) changes.clientId = values.clientId
  if (values.notes.trim() !== initial.notes.trim()) changes.notes = values.notes.trim() || null
  if (values.file) changes.file = { name: values.file.name, type: values.file.type }
  return changes
}

export const optionsOf = (companies: (Carrier | Client)[]) => companies.map((c) => ({ value: String(c.id), label: c.name }))
