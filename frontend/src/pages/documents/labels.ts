import type { DocumentStatus, DocumentType } from '../../api/types.ts'
import type { IconName } from '../../components/Icon.tsx'

/** Each type of document: how it reads, which kind of company owns it, and the letters its ID starts with. */
export const DOCUMENT_TYPES: Record<DocumentType, { label: string; owner: 'carrier' | 'client'; prefix: string }> = {
  'bill of lading': { label: 'Bill of lading', owner: 'carrier', prefix: 'BOL' },
  'proof of delivery': { label: 'Proof of delivery', owner: 'carrier', prefix: 'POD' },
  'carrier insurance': { label: 'Carrier insurance', owner: 'carrier', prefix: 'INS' },
  'shipping label': { label: 'Shipping label', owner: 'client', prefix: 'LBL' },
  'packing list': { label: 'Packing list', owner: 'client', prefix: 'PKL' },
  'custom paperwork': { label: 'Custom paperwork', owner: 'client', prefix: 'CPW' },
}

export const TYPE_OPTIONS = Object.entries(DOCUMENT_TYPES).map(([value, { label }]) => ({ value, label }))

/** How each status reads and is drawn; the icon and wording carry it as well as the colour. */
export const DOCUMENT_STATUSES: Record<DocumentStatus, { label: string; icon: IconName; pill: string }> = {
  requested: { label: 'Requested', icon: 'schedule', pill: 'pill-empty' },
  'on file': { label: 'On file', icon: 'checkcircle', pill: 'pill-status' },
  flagged: { label: 'Flagged', icon: 'alert', pill: 'pill-dark' },
  blocked: { label: 'Blocked', icon: 'minuscircle', pill: 'pill-warning' },
}

export const STATUS_OPTIONS = Object.entries(DOCUMENT_STATUSES).map(([value, { label }]) => ({ value, label }))
