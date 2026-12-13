/** The carrier form's values and how they map to what the API takes. */
import type { Carrier, CarrierChanges, CarrierMode, RateUnit, ServiceLevel } from '../../api/types.ts'
import { type Errors, isAmount, isEmail } from '../../components/form.ts'
import type { Option } from '../../components/fields.tsx'

export const MODES: CarrierMode[] = [
  'Road FTL',
  'Road LTL',
  'Reefer',
  'Drayage',
  'Rail intermodal',
  'Ocean FCL',
  'Ocean LCL',
  'Air',
]
export const SERVICE_LEVELS: ServiceLevel[] = [
  'Standard',
  'Expedited',
  'Same-day',
  'Threshold',
  'White glove',
  'Deferred',
  'Express',
  'Express direct',
]
export const MODE_OPTIONS: Option[] = MODES.map((mode) => ({ value: mode, label: mode }))
export const RATE_UNIT_OPTIONS: Option[] = ['mile', 'container', 'kg', 'cwt', 'move'].map((unit) => ({ value: unit, label: unit }))

export type Values = {
  preferred: boolean
  contactName: string
  contactEmail: string
  contactPhone: string
  accountingContactName: string
  accountingContactEmail: string
  accountingContactPhone: string
  modes: CarrierMode[]
  serviceLevels: ServiceLevel[]
  routes: string[]
  rate: string
  rateUnit: string
  minimumCharge: string
  notes: string
}

export const valuesOf = (carrier: Carrier): Values => ({
  preferred: carrier.preferred,
  contactName: carrier.contactName,
  contactEmail: carrier.contactEmail,
  contactPhone: carrier.contactPhone,
  accountingContactName: carrier.accountingContactName ?? '',
  accountingContactEmail: carrier.accountingContactEmail ?? '',
  accountingContactPhone: carrier.accountingContactPhone ?? '',
  modes: carrier.modes,
  serviceLevels: carrier.serviceLevels,
  routes: carrier.routes,
  rate: carrier.rate ?? '',
  rateUnit: carrier.rateUnit ?? '',
  minimumCharge: carrier.minimumCharge ?? '',
  notes: carrier.notes ?? '',
})

const REQUIRED = { contactName: 'Contact name', contactEmail: 'Email', contactPhone: 'Phone' } as const

/** One message per field; routes are checked by their place in the list. */
export type CarrierErrors = Errors<Values> & { blankRoutes?: number[] }

export function validate(values: Values): CarrierErrors {
  const errors: CarrierErrors = {}
  for (const [key, label] of Object.entries(REQUIRED) as [keyof typeof REQUIRED, string][]) {
    if (!values[key].trim()) errors[key] = `${label} is required.`
  }
  if (!errors.contactEmail && !isEmail(values.contactEmail)) errors.contactEmail = 'Enter a valid email address.'
  const accounting = [values.accountingContactName, values.accountingContactEmail, values.accountingContactPhone].map((text) => text.trim())
  if (accounting.some(Boolean) && !accounting.every(Boolean)) {
    errors.accountingContactName = 'Enter all three accounting contact fields, or leave them all empty.'
  } else if (accounting[1] && !isEmail(accounting[1])) {
    errors.accountingContactEmail = 'Enter a valid email address.'
  }
  for (const key of ['rate', 'minimumCharge'] as const) {
    if (values[key].trim() && !isAmount(values[key])) errors[key] = 'Enter an amount, such as 12.50.'
  }
  if (values.rate.trim() && !values.rateUnit) errors.rateUnit = 'Choose what the rate is per.'
  const blank = values.routes.flatMap((route, i) => (route.trim() ? [] : [i]))
  if (blank.length > 0) errors.blankRoutes = blank
  return errors
}

function toChanges(values: Values): Required<Omit<CarrierChanges, 'name' | 'scac' | 'fmcsaNumber' | 'fmcsaType'>> {
  return {
    preferred: values.preferred,
    contactName: values.contactName.trim(),
    contactEmail: values.contactEmail.trim(),
    contactPhone: values.contactPhone.trim(),
    accountingContactName: values.accountingContactName.trim() || null,
    accountingContactEmail: values.accountingContactEmail.trim() || null,
    accountingContactPhone: values.accountingContactPhone.trim() || null,
    modes: values.modes,
    serviceLevels: values.serviceLevels,
    routes: values.routes.map((route) => route.trim()),
    rate: values.rate.trim() || null,
    rateUnit: (values.rateUnit || null) as RateUnit | null,
    minimumCharge: values.minimumCharge.trim() || null,
    notes: values.notes.trim() || null,
  }
}

/** The accounting contact is saved as a whole: all three fields move together. */
const ACCOUNTING = ['accountingContactName', 'accountingContactEmail', 'accountingContactPhone'] as const

/** Only what differs, for a PATCH. */
export function changesTo(values: Values, initial: Values): CarrierChanges {
  const next = toChanges(values)
  const before = toChanges(initial)
  const changed = Object.fromEntries(
    Object.entries(next).filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof typeof before])),
  )
  const contactChanged = ACCOUNTING.some((key) => key in changed)
  return contactChanged ? { ...changed, ...Object.fromEntries(ACCOUNTING.map((key) => [key, next[key]])) } : changed
}
