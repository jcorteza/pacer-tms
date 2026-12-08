import type { OrderStatus, ShippingAddress } from '../../api/types.ts'
import type { IconName } from '../../components/Icon.tsx'

/** How each status reads and is drawn; the icon and wording carry it as well as the colour. */
export const ORDER_STATUSES: Record<OrderStatus, { label: string; icon: IconName; pill: string }> = {
  open: { label: 'Open', icon: 'schedule', pill: 'pill-empty' },
  'in progress': { label: 'In progress', icon: 'shipments', pill: 'pill-info' },
  fulfilled: { label: 'Fulfilled', icon: 'checkcircle', pill: 'pill-status' },
  closed: { label: 'Closed', icon: 'minuscircle', pill: 'pill-info' },
  flagged: { label: 'Flagged', icon: 'alert', pill: 'pill-dark' },
}

export const ORDER_STATUS_OPTIONS = Object.entries(ORDER_STATUSES).map(([value, { label }]) => ({ value, label }))

export const FILTERS = [
  { value: '', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'flagged', label: 'Flagged' },
  { value: 'no plan', label: 'No plan' },
]

type Place = Pick<ShippingAddress, 'nickname' | 'address' | 'city' | 'state'>

/** "Store 14 · 1180 Alder St, Portland, OR", or without the nickname when there is none. */
export const destinationLabel = ({ nickname, address, city, state }: Place) =>
  `${nickname ? `${nickname} · ` : ''}${address}, ${city}, ${state}`

/** "in transit" as "In transit" */
export const sentenceCase = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
