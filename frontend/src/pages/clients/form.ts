/** The client form's values, one per field, and how they map to what the API takes. */
import type { Client, NewClient } from '../../api/types.ts'
import { changedFields, requiredErrors, type Errors } from '../../components/form.ts'

export const LABELS = {
  name: 'Client name',
  address: 'Address',
  city: 'City',
  state: 'State',
  zip: 'ZIP code',
  contactName: 'Contact person',
  contactEmail: 'Contact email',
  contactPhone: 'Contact phone',
  billingName: 'Accounting contact',
  billingEmail: 'Accounting email',
  billingPhone: 'Accounting phone',
  notes: 'Notes',
}

export type Values = Record<keyof typeof LABELS, string>

const BILLING_FIELDS: (keyof Values)[] = ['billingName', 'billingEmail', 'billingPhone']

/** The accounting contact is optional, but once any of it is filled in, all of it must be. */
const hasBilling = (values: Values) => BILLING_FIELDS.some((key) => values[key].trim())

export const isRequired = (key: keyof Values) => key !== 'notes' && !BILLING_FIELDS.includes(key)

/** The labels of the fields that must be filled in, given what has been. */
const requiredLabels = (values: Values): Partial<Values> =>
  Object.fromEntries(
    Object.entries(LABELS).filter(([key]) => {
      const field = key as keyof Values
      return isRequired(field) || (hasBilling(values) && BILLING_FIELDS.includes(field))
    }),
  )

export const valuesOf = (client?: Client): Values => ({
  name: client?.name ?? '',
  address: client?.address ?? '',
  city: client?.city ?? '',
  state: client?.state ?? '',
  zip: client?.zip ?? '',
  contactName: client?.shippingContact.name ?? '',
  contactEmail: client?.shippingContact.email ?? '',
  contactPhone: client?.shippingContact.phone ?? '',
  billingName: client?.billingContact?.name ?? '',
  billingEmail: client?.billingContact?.email ?? '',
  billingPhone: client?.billingContact?.phone ?? '',
  notes: client?.notes ?? '',
})

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validate(values: Values): Errors<Values> {
  const errors: Errors<Values> = requiredErrors(values, requiredLabels(values))
  if (!errors.zip && !/^\d{5}$/.test(values.zip.trim())) errors.zip = 'Enter a 5-digit ZIP code.'
  for (const key of ['contactEmail', 'billingEmail'] as const) {
    if (!errors[key] && values[key].trim() && !EMAIL.test(values[key].trim())) errors[key] = 'Enter a valid email address.'
  }
  return errors
}

export function toClient(values: Values): NewClient {
  const text = (key: keyof Values) => values[key].trim()
  return {
    name: text('name'),
    address: text('address'),
    city: text('city'),
    state: text('state'),
    zip: text('zip'),
    shippingContact: { name: text('contactName'), email: text('contactEmail'), phone: text('contactPhone') },
    billingContact: hasBilling(values) ? { name: text('billingName'), email: text('billingEmail'), phone: text('billingPhone') } : null,
    notes: text('notes') || null,
  }
}

/** Which part of a client a form field belongs to. A contact is one value to the API, so any change sends all of it. */
function partOf(field: string): keyof NewClient {
  if (field.startsWith('contact')) return 'shippingContact'
  if (field.startsWith('billing')) return 'billingContact'
  return field as keyof NewClient
}

/** Only what differs, for a PATCH. */
export function changesTo(values: Values, initial: Values): Partial<NewClient> {
  const client = toClient(values)
  const parts = new Set(Object.keys(changedFields(values, initial)).map(partOf))
  return Object.fromEntries([...parts].map((part) => [part, client[part]]))
}
