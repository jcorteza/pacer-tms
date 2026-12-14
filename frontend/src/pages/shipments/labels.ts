import type { ShipmentStatus } from '../../api/types.ts'
import type { IconName } from '../../components/Icon.tsx'

/** How each status reads and is drawn; the icon and wording carry it as well as the colour. */
export const SHIPMENT_STATUSES: Record<ShipmentStatus, { label: string; icon: IconName; pill: string }> = {
  pending: { label: 'Pending', icon: 'schedule', pill: 'pill-empty' },
  incoming: { label: 'Incoming', icon: 'shipments', pill: 'pill-empty' },
  'in transit': { label: 'In transit', icon: 'shipments', pill: 'pill-info' },
  arrived: { label: 'Arrived', icon: 'checkcircle', pill: 'pill-info' },
  delayed: { label: 'Delayed', icon: 'schedule', pill: 'pill-warning' },
  flagged: { label: 'Flagged', icon: 'alert', pill: 'pill-dark' },
  delivered: { label: 'Delivered', icon: 'checkcircle', pill: 'pill-status' },
}

export const SHIPMENT_STATUS_OPTIONS = Object.entries(SHIPMENT_STATUSES).map(([value, { label }]) => ({ value, label }))

/** The statuses that get a tile of their own, as filters. */
export const TILE_STATUSES = ['delayed', 'flagged'] as const
