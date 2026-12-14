import type { IncomingStatus, OutgoingStatus } from '../../api/types.ts'
import type { IconName } from '../../components/Icon.tsx'

type Look = { label: string; icon: IconName; pill: string }

/** How each status reads and is drawn; the icon and wording carry it as well as the colour. */
export const FINANCIAL_STATUSES: Record<OutgoingStatus | IncomingStatus, Look> = {
  unprocessed: { label: 'Unprocessed', icon: 'schedule', pill: 'pill-empty' },
  drafted: { label: 'Drafted', icon: 'schedule', pill: 'pill-empty' },
  finalized: { label: 'Finalized', icon: 'checkcircle', pill: 'pill-info' },
  sent: { label: 'Sent', icon: 'shipments', pill: 'pill-info' },
  validated: { label: 'Validated', icon: 'checkcircle', pill: 'pill-status' },
  blocked: { label: 'Blocked', icon: 'minuscircle', pill: 'pill-warning' },
  flagged: { label: 'Flagged', icon: 'alert', pill: 'pill-dark' },
  disputed: { label: 'Disputed', icon: 'xcircle', pill: 'pill-dark' },
  'partial payment received': { label: 'Partial payment received', icon: 'pluscircle', pill: 'pill-warning' },
  paid: { label: 'Paid', icon: 'checkcircle', pill: 'pill-status' },
}

const optionsOf = (statuses: readonly (OutgoingStatus | IncomingStatus)[]) =>
  statuses.map((value) => ({ value, label: FINANCIAL_STATUSES[value].label }))

export const OUTGOING_OPTIONS = optionsOf(['drafted', 'finalized', 'sent', 'blocked', 'flagged', 'partial payment received', 'disputed', 'paid'])
export const INCOMING_OPTIONS = optionsOf(['unprocessed', 'blocked', 'flagged', 'validated', 'disputed', 'paid'])

/** The tiles, each a filter. Overdue isn't a status, so it has its own look. */
export const TILES = [
  { key: 'blocked', label: 'Blocked', icon: 'minuscircle', pill: 'pill-warning' },
  { key: 'flagged', label: 'Flagged', icon: 'alert', pill: 'pill-dark' },
  { key: 'disputed', label: 'Disputed', icon: 'xcircle', pill: 'pill-dark' },
  { key: 'overdue', label: 'Overdue', icon: 'schedule', pill: 'pill-warning' },
] as const satisfies readonly { key: string; label: string; icon: IconName; pill: string }[]

export const DIRECTIONS = [
  { value: '', label: 'All' },
  { value: 'incoming', label: 'Incoming (carrier)' },
  { value: 'outgoing', label: 'Outgoing (client)' },
]

export const CHANNELS = ['Email', 'Phone', 'In person'].map((channel) => ({ value: channel, label: channel }))
