import type { DocumentType } from '../../api/types.ts'
import { DOCUMENT_TYPES } from './labels.ts'

export type Filters = { type: string; status: string; id: string; party: string }
export const NO_FILTERS: Filters = { type: '', status: '', id: '', party: '' }

const PREFIXES = Object.values(DOCUMENT_TYPES).map((t) => t.prefix)

/**
 * A type's letters start the ID, e.g. "BOL-", and replace another type's. An ID of only a type's letters
 * is emptied when the type is cleared. An ID typed by hand is left alone.
 */
export function withType(filters: Filters, type: string): Filters {
  const [, letters = '', rest = ''] = /^([A-Za-z]{3})-?(.*)$/.exec(filters.id) ?? []
  const ours = PREFIXES.includes(letters.toUpperCase())
  const prefix = type ? DOCUMENT_TYPES[type as DocumentType].prefix : ''
  if (filters.id && !ours) return { ...filters, type }
  if (!prefix) return { ...filters, type, id: rest ? filters.id : '' }
  return { ...filters, type, id: `${prefix}-${rest}` }
}
