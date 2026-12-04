import type { IconName } from '../../components/Icon.tsx'
import type { Status } from '../schedule/availability.ts'

export type StatusGroup = 'working' | 'break' | 'off' | 'unavailable'

export const STATUS_GROUPS: { value: StatusGroup; label: string }[] = [
  { value: 'working', label: 'Working' },
  { value: 'break', label: 'Break or lunch' },
  { value: 'off', label: 'Off' },
  { value: 'unavailable', label: 'Unavailable' },
]

/** How each status is filtered and drawn. */
export const STATUS_STYLES: Record<Status, { group: StatusGroup; icon: IconName; pill: string }> = {
  on_shift: { group: 'working', icon: 'checkcircle', pill: 'pill-status' },
  training: { group: 'working', icon: 'book', pill: 'pill-training' },
  lunch: { group: 'break', icon: 'lunch', pill: 'pill-info' },
  break: { group: 'break', icon: 'cup', pill: 'pill-info' },
  off: { group: 'off', icon: 'minuscircle', pill: 'pill-empty' },
  leave: { group: 'unavailable', icon: 'calendar', pill: 'pill-away' },
  vacation: { group: 'unavailable', icon: 'sun', pill: 'pill-away' },
  sick: { group: 'unavailable', icon: 'pluscircle', pill: 'pill-warning' },
}
