/** The Add order form's values, and what it asks for before sending them. */
import type { Item, NewOrder, ShippingAddress } from '../../api/types.ts'
import { fromInputValue } from '../../components/format.ts'

export type Line = { itemId: string; quantity: string }

export type Values = { clientId: string; clientReference: string; addressId: string; requestedAt: string; lines: Line[] }
export const EMPTY: Values = { clientId: '', clientReference: '', addressId: '', requestedAt: '', lines: [] }

export type Errors = {
  clientId?: string
  addressId?: string
  requestedAt?: string
  /** Set when there are no lines at all. */
  lines?: string
  /** By line: its item and its quantity. */
  line?: Record<number, { itemId?: string; quantity?: string }>
}

export const hasErrors = ({ line, ...rest }: Errors) => Object.values(rest).some(Boolean) || Object.keys(line ?? {}).length > 0

export function validate(values: Values): Errors {
  const errors: Errors = {}
  if (!values.clientId) errors.clientId = 'Client is required.'
  if (!values.addressId) errors.addressId = 'Ship to is required.'
  if (!values.requestedAt) errors.requestedAt = 'Requested delivery is required.'
  if (values.lines.length === 0) errors.lines = 'Add at least one item.'

  const line: NonNullable<Errors['line']> = {}
  values.lines.forEach((entry, index) => {
    const found: { itemId?: string; quantity?: string } = {}
    if (!entry.itemId) found.itemId = 'Select an item.'
    else if (values.lines.findIndex((other) => other.itemId === entry.itemId) !== index) found.itemId = 'This item is already on the order.'
    if (!/^[1-9]\d*$/.test(entry.quantity.trim())) found.quantity = 'Enter a quantity of 1 or more.'
    if (found.itemId || found.quantity) line[index] = found
  })
  if (Object.keys(line).length > 0) errors.line = line
  return errors
}

export function toNewOrder(values: Values): NewOrder {
  const reference = values.clientReference.trim()
  return {
    clientId: values.clientId,
    deliveryAddressId: values.addressId,
    requestedDeliveryAt: fromInputValue(values.requestedAt),
    ...(reference && { clientReference: reference }),
    items: values.lines.map((line) => ({ itemId: Number(line.itemId), quantity: Number(line.quantity) })),
  }
}

/** What a line weighs: the item's weight times the quantity, as a number of pounds, or null while either is missing. */
export function lineWeight(line: Line, items: Item[]) {
  const item = items.find((candidate) => String(candidate.id) === line.itemId)
  const quantity = Number(line.quantity)
  return item && Number.isInteger(quantity) && quantity > 0 ? Number((quantity * Number(item.weightLbs)).toFixed(2)) : null
}

export const addressesOf = (clientId: string, addresses: ShippingAddress[]) => addresses.filter((address) => address.clientId === clientId)
export const itemsOf = (clientId: string, items: Item[]) => items.filter((item) => item.clientId === clientId)
